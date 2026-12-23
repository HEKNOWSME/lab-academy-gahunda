import type { AssistantEvent } from '@gahunda/contract';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../test/app.js';
import { isEmergency } from '../src/reception/understand.js';
import { CASES, faults } from './check.js';

/** Free keys allow a few thousand tokens a minute, which is about two of these questions. */
const NEXT_MINUTE_MS = 61_000;
const TRIES = 3;

/** The same cases the rules must pass in CI, asked to a real model. Run it before you change the instructions, and after. */
describe.skipIf(!process.env.GEMINI_API_KEY && !process.env.GROQ_API_KEY)('a real model', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({ realModels: true });
    await t.reset();
  });
  afterAll(() => t.close());

  it.each(CASES.map((c) => [c.name, c] as const))('%s', async (_, c) => {
    const events: AssistantEvent[] = [];
    // The conversation as it would have been: each question comes with the answers before it.
    const messages: { role: string; text: string }[] = [];
    for (const text of c.messages) {
      messages.push({ role: 'user', text });
      for (let left = TRIES; left > 0; left--) {
        const res = await fetch(`${t.url}/businesses/${c.business}/assistant`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages }) });
        events.splice(0, events.length, ...(await res.text()).trim().split('\n').map((l) => JSON.parse(l) as AssistantEvent));
        const last = events.at(-1);
        // The model was refused or broke off, and that says nothing about how good it is. Most often the minute is used up.
        const refused = last?.type === 'error' || (last?.type === 'done' && last.by === 'rules' && !isEmergency(text));
        if (!refused || left === 1) break;
        await new Promise((done) => setTimeout(done, NEXT_MINUTE_MS));
      }
      messages.push({ role: 'assistant', text: events.map((e) => (e.type === 'text' ? e.text : '')).join('').trim() || '-' });
    }
    const wrong = faults(c, events);
    if (wrong.length) console.log(`${c.name}\n  asked: ${c.messages.at(-1)}\n  said: ${messages.at(-1)?.text}`);
    expect(wrong).toEqual([]);
    // Otherwise a wrong key or a spent quota would look like a perfect score.
    if (!isEmergency(c.messages.at(-1)!)) expect(events.at(-1)).toMatchObject({ by: 'model' });
  });
});
