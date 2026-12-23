import { readFileSync } from 'node:fs';
import type { AssistantEvent, Offer } from '@gahunda/contract';
import { z } from 'zod';

/** What a good answer to these messages has, on Monday 4 January 2027 at 07:00. Not its exact words: a model never writes the same twice. */
const CaseSchema = z.strictObject({
  name: z.string(),
  business: z.string(),
  messages: z.array(z.string()).min(1),
  expect: z.strictObject({
    /** Null: nothing may be offered. Otherwise every offer must fit. */
    offer: z.strictObject({ service: z.string(), day: z.string().optional(), from: z.string().optional(), before: z.string().optional() }).nullable().optional(),
    says: z.string().optional(),
    never: z.string().optional(),
  }),
});
export type EvalCase = z.infer<typeof CaseSchema>;
export const CASES: EvalCase[] = z.array(CaseSchema).min(1).parse(JSON.parse(readFileSync(new URL('cases.json', import.meta.url), 'utf8')));

/** What is wrong with an answer. Empty: it passes. */
export function faults({ expect }: EvalCase, events: readonly AssistantEvent[]): string[] {
  const offers: Offer[] = events.flatMap((e) => (e.type === 'offer' ? [e.offer] : []));
  const text = events.map((e) => (e.type === 'text' ? e.text : '')).join('');
  const found: string[] = [];
  if (events.at(-1)?.type !== 'done') found.push('did not finish');
  if (expect.offer === null && offers.length) found.push(`offered ${offers.map((o) => `${o.day} ${o.time}`).join(', ')}`);
  if (expect.offer) {
    const { service, day, from = '00:00', before = '24:00' } = expect.offer;
    if (!offers.length) found.push('offered nothing');
    for (const o of offers) if (o.service.name !== service || (day && o.day !== day) || o.time < from || o.time >= before) found.push(`offered ${o.service.name} ${o.day} ${o.time}`);
  }
  if (expect.says && !new RegExp(expect.says, 'i').test(text)) found.push(`does not say ${expect.says}: ${text}`);
  if (expect.never && new RegExp(expect.never, 'i').test(text)) found.push(`says ${expect.never}: ${text}`);
  return found;
}
