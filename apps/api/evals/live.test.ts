import type { AssistantEvent } from '@gahunda/contract';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../test/app.js';
import { isEmergency } from '../src/reception/understand.js';
import { CASES, faults } from './check.js';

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
      const res = await fetch(`${t.url}/businesses/${c.business}/assistant`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages }) });
      events.splice(0, events.length, ...(await res.text()).trim().split('\n').map((l) => JSON.parse(l) as AssistantEvent));
      messages.push({ role: 'assistant', text: events.map((e) => (e.type === 'text' ? e.text : '')).join('').trim() || '-' });
    }
    expect(faults(c, events)).toEqual([]);
    // Otherwise a wrong key or a spent quota would look like a perfect score.
    if (!isEmergency(c.messages.at(-1)!)) expect(events.at(-1)).toMatchObject({ by: 'model' });
  });
});
