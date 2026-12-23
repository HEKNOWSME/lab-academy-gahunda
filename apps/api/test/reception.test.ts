/** @module-tag lab28 */
import type { AssistantEvent } from '@gahunda/contract';
import { AiTools } from '@nestjs/ai';
import { callTool, providerError, type FakeAnswer } from '@nestjs/ai/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CASES, faults } from '../evals/check.js';
import { ANSWER_TOKENS } from '../src/reception/reception.config.js';
import { createTestApp, MONDAY, type TestApp } from './app.js';
import { PROXY_SECRET } from './database.js';

let t: TestApp;
beforeAll(async () => void (t = await createTestApp()));
afterAll(() => t.close());
beforeEach(async () => {
  t.at(MONDAY);
  await t.reset();
  for (const m of Object.values(t.models)) m.calls.length = 0;
});

type Message = string | { role: 'assistant'; text: string };
async function ask(messages: Message | Message[], { business = 'ineza-clinic', signal, visitor = crypto.randomUUID() }: { business?: string; signal?: AbortSignal; visitor?: string } = {}) {
  const res = await fetch(`${t.url}/businesses/${business}/assistant`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-visitor-ip': visitor, 'x-proxy-secret': PROXY_SECRET },
    body: JSON.stringify({ messages: [messages].flat().map((m) => (typeof m === 'string' ? { role: 'user', text: m } : m)) }),
    signal,
  });
  return res;
}
async function answer(...args: Parameters<typeof ask>) {
  const res = await ask(...args);
  expect(res.status).toBe(200);
  const events = (await res.text()).trim().split('\n').map((l) => JSON.parse(l) as AssistantEvent);
  return {
    events,
    text: events.map((e) => (e.type === 'text' ? e.text : '')).join(''),
    offers: events.flatMap((e) => (e.type === 'offer' ? [`${e.offer.service.name} ${e.offer.day} ${e.offer.time}`] : [])),
    done: events.find((e) => e.type === 'done'),
  };
}
const spent = async () => (await t.prisma.assistantDay.findFirst())?.tokens ?? 0;
const USED = { inputTokens: 900, outputTokens: 100 };
const offerTime = (time: string, day = '2027-01-05'): FakeAnswer => ({ toolCalls: [{ name: 'offer-time', input: { service: 'Vaccination', day, time } }], usage: USED });

describe('with a model', () => {
  it('lets it look and offer, and turns the offer into a button', async () => {
    t.models.main.reply(
      { toolCalls: [{ name: 'free-times', input: { service: 'vaccination', day: '2027-01-05', part: 'morning' } }], usage: USED },
      (call) => {
        expect(call.toolResults[0]?.output).toEqual({ service: 'Vaccination', day: '2027-01-05', times: ['08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30'] });
        return offerTime('08:30');
      },
      { text: 'Tomorrow at 08:30 is free.', usage: USED },
    );
    const { text, offers, done } = await answer('A vaccination tomorrow morning');
    expect({ text, offers }).toEqual({ text: 'Tomorrow at 08:30 is free.', offers: ['Vaccination 2027-01-05 08:30'] });
    expect(done).toMatchObject({ by: 'model' });
    // It offered. Nothing is booked.
    expect(await t.prisma.booking.count()).toBe(0);
    expect(await spent()).toBe(3_000);
    expect(await t.prisma.assistantAnswer.findMany()).toEqual([expect.objectContaining({ by: 'MODEL', tokens: 3_000, helpful: null, question: null })]);
  });

  it('tells it the day, the prices and the hours, because it knows none of them', async () => {
    t.models.main.reply('Hello.');
    await answer('Hello');
    const { instructions } = t.models.main.lastCall!;
    expect(instructions).toContain('It is 07:00 on Monday 4 January (2027-01-04)');
    expect(instructions).toContain('Tuesday 5 January = 2027-01-05');
    expect(instructions).toMatch(/Vaccination: RF.2,000, 15 min/);
    expect(instructions).toContain('Monday – Friday: 08:00–12:00, 13:00–17:00\nSaturday: 08:00–12:00\nSunday: closed');
  });

  it('refuses a time that is not free, and says which ones are', async () => {
    t.models.main.reply(offerTime('12:15'), (call) => {
      expect(call.toolResults[0]?.output).toMatch(/^12:15 is not free on 2027-01-05. Free: 08:00, 08:30/);
      return 'That time is not free.';
    });
    expect((await answer('A vaccination tomorrow at 12:15')).offers).toEqual([]);
  });

  it('sends no phone number and no email to the provider', async () => {
    t.models.main.reply('Hello.');
    await answer(['I am on 0788 123 456', { role: 'assistant', text: 'Is 0788 123 456 yours?' }, 'Yes, or grace@example.com']);
    const sent = JSON.stringify(t.models.main.lastCall!.options.prompt);
    expect(sent).toContain('[number]');
    expect(sent).not.toMatch(/0788|grace@/);
  });

  it('asks the second model when the first one fails', async () => {
    t.models.main.reply(providerError(503));
    t.models.backup.reply('Hello from the second.');
    const { text, done } = await answer('Hello');
    expect({ text, by: done?.by }).toEqual({ text: 'Hello from the second.', by: 'model' });
  });

  it('lets the rules answer when both fail, and spends nothing', async () => {
    t.models.main.reply(providerError(429));
    t.models.backup.reply(providerError(500));
    const { offers, done } = await answer('A vaccination tomorrow at 9');
    expect({ offers, by: done?.by }).toEqual({ offers: ['Vaccination 2027-01-05 09:00'], by: 'rules' });
    expect(await spent()).toBe(0);
  });

  it('lets the rules answer when the model only calls tools and never speaks', async () => {
    t.models.main.reply(...Array.from({ length: 5 }, () => ({ toolCalls: [{ name: 'free-times', input: { service: 'Vaccination', day: '2027-01-05' } }] })));
    const { text, done } = await answer('A vaccination tomorrow');
    expect(done).toMatchObject({ by: 'rules' });
    expect(text).toContain('these times are free');
    expect(t.models.main.calls).toHaveLength(5);
  });

  it('says so when the answer breaks off halfway', async () => {
    t.models.main.reply({ text: 'We have a free time on Tuesday morning at eight', streamError: new Error('socket hang up') });
    const { events } = await answer('A vaccination tomorrow');
    expect(events.at(-1)).toEqual({ type: 'error', message: 'The answer stopped halfway. Please ask again.' });
  });

  it('stops the model when the visitor leaves, and keeps what it had reserved', async () => {
    t.models.main.reply({ text: 'one two three four five six seven eight nine ten', chunkDelay: 100 });
    const gone = new AbortController();
    const res = await ask('Hello', { signal: gone.signal });
    const reader = res.body!.getReader();
    await reader.read();
    gone.abort();
    await reader.read().catch(() => undefined);
    await expect.poll(() => t.models.main.lastCall!.options.abortSignal?.aborted).toBe(true);
    // Nobody can say what it used, and nothing was answered.
    expect(await spent()).toBe(ANSWER_TOKENS);
    expect(await t.prisma.assistantAnswer.count()).toBe(0);
  });

  it('stops it too while it is still thinking', async () => {
    t.models.main.reply({ text: 'At last', delay: 5_000 });
    const gone = new AbortController();
    const asked = ask('Hello', { signal: gone.signal }).catch(() => undefined);
    await expect.poll(() => t.models.main.calls.length).toBe(1);
    gone.abort();
    await asked;
    // Long before it would have said anything.
    await expect.poll(() => t.models.main.lastCall!.options.abortSignal?.aborted, { timeout: 1_500 }).toBe(true);
  });

  it('stops one answer that eats too much', async () => {
    t.models.main.reply({ toolCalls: [{ name: 'free-times', input: { service: 'Vaccination', day: '2027-01-05' } }], usage: { inputTokens: ANSWER_TOKENS, outputTokens: 1 } });
    expect((await answer('A vaccination tomorrow')).done).toMatchObject({ by: 'rules' });
    expect(t.models.main.calls).toHaveLength(1);
    expect(await spent()).toBe(ANSWER_TOKENS + 1);
  });
});

describe('the budget of the day', () => {
  it('hands over to the rules when it is spent, and back to the model the next day', async () => {
    await t.prisma.assistantDay.create({ data: { day: new Date('2027-01-04'), tokens: 20_000 - ANSWER_TOKENS + 1 } });
    expect((await answer('A vaccination tomorrow')).done).toMatchObject({ by: 'rules' });
    expect(t.models.main.calls).toHaveLength(0);
    t.at('2027-01-05T05:00:00Z');
    t.models.main.reply('Hello.');
    expect((await answer('Hello')).done).toMatchObject({ by: 'model' });
  });

  it('holds when many ask at once', async () => {
    // 20,000 tokens are enough for two answers of at most 8,000.
    let running = 0;
    const slow: FakeAnswer = async () => {
      running++;
      while (done.filter((d) => d === 'rules').length < 4) await new Promise((r) => setTimeout(r, 10));
      return { text: 'Hello.', usage: USED };
    };
    t.models.main.reply(slow, slow);
    const done: (string | undefined)[] = [];
    await Promise.all(Array.from({ length: 6 }, async () => done.push((await answer('A vaccination tomorrow')).done?.by)));
    expect(running).toBe(2);
    expect(done.filter((d) => d === 'model')).toHaveLength(2);
    expect(await spent()).toBe(2_000);
  });
});

describe('without a model', () => {
  const spend = () => t.prisma.assistantDay.create({ data: { day: new Date('2027-01-04'), tokens: 20_000 } });

  it.each(CASES.map((c) => [c.name, c] as const))('%s', async (_, c) => {
    await spend();
    const { events } = await answer(c.messages, { business: c.business });
    expect(faults(c, events)).toEqual([]);
  });

  it('leaves out a time that somebody booked', async () => {
    await spend();
    const clinic = await t.business('ineza-clinic');
    const { id } = clinic.services.find((s) => s.name === 'Consultation')!;
    await t.call('POST', '/businesses/ineza-clinic/bookings', { body: { serviceId: id, startsAt: '2027-01-05T07:00:00Z', customerName: 'claudios-test', customerPhone: '0788123456' }, headers: { 'idempotency-key': crypto.randomUUID() } });
    const { text, offers } = await answer('A consultation tomorrow at 9');
    expect(text).toContain('That time is not free');
    expect(offers).toEqual(['Consultation 2027-01-05 08:00', 'Consultation 2027-01-05 08:30', 'Consultation 2027-01-05 09:30']);
  });

  it('answers in the language of the question', async () => {
    await spend();
    expect((await answer('Je voudrais un vaccin demain')).text).toBe('Vaccination, mardi 5 janvier : ces heures sont libres. Choisissez-en une pour terminer la réservation.');
    expect((await answer('Ndashaka inkingo ejo')).text).toMatch(/^Vaccination, kuwa kabiri tariki ya 5 Mutarama: aya masaha arahari/);
  });

  it('says how far ahead the page goes', async () => {
    await spend();
    const { text, offers } = await answer('A vaccination on 5 March');
    expect(text).toBe('You can book from Monday 4 January to Sunday 17 January. Which day suits you?');
    expect(offers).toEqual([]);
  });
});

it('gives the number in an emergency before any model is asked', async () => {
  const { text, done } = await answer('Mon père ne respire plus, il lui faut un rendez-vous');
  expect(text).toContain('912');
  expect(done).toMatchObject({ by: 'rules' });
  expect(t.models.main.calls).toHaveLength(0);
});

describe('what it refuses', () => {
  it('a business without a receptionist, or none at all', async () => {
    expect((await ask('Hello', { business: 'remera-five' })).status).toBe(404);
    expect((await ask('Hello', { business: 'nobody' })).status).toBe(404);
  });

  it('questions that are empty, too long, too many, or not questions', async () => {
    const bad: Message[][] = [[' '], ['x'.repeat(501)], Array.from({ length: 13 }, () => 'Hello'), [{ role: 'assistant', text: 'Hello' }]];
    expect(await Promise.all(bad.map(async (m) => (await ask(m)).status))).toEqual([400, 400, 400, 400]);
  });

  it('a visitor who asks without end', async () => {
    const statuses = [];
    for (let i = 0; i < 21; i++) {
      const res = await ask('How much is a consultation?', { visitor: 'the same one' });
      await res.text();
      statuses.push(res.status);
    }
    expect(statuses).toEqual([...Array(20).fill(200), 429]);
  });
});

describe('"was this helpful?"', () => {
  const asked = async () => (await answer('My mother has chest pain')).done?.answerId as string;
  const rate = (id: string, body: unknown, business = 'ineza-clinic') => t.call('POST', `/businesses/${business}/assistant/answers/${id}/rating`, { body });

  it('keeps the question only when it did not help, without the phone number', async () => {
    const [good, bad] = [await asked(), await asked()];
    expect((await rate(good, { helpful: true, question: 'secret' })).status).toBe(204);
    expect((await rate(bad, { helpful: false, question: 'Call 0788 123 456 on Sunday' })).status).toBe(204);
    expect(await t.prisma.assistantAnswer.findMany({ orderBy: { id: 'asc' }, select: { helpful: true, question: true } })).toEqual([
      { helpful: true, question: null },
      { helpful: false, question: 'Call [number] on Sunday' },
    ]);
  });

  it('counts once, and only at its own business', async () => {
    const id = await asked();
    expect((await rate(id, { helpful: true }, 'studio-nyota')).status).toBe(404);
    expect((await rate(id, { helpful: true })).status).toBe(204);
    expect((await rate(id, { helpful: false, question: 'x' })).status).toBe(404);
  });

  it('forgets the questions after 90 days', async () => {
    await rate(await asked(), { helpful: false, question: 'old' });
    t.at(MONDAY.getTime() + 91 * 86_400_000);
    await rate(await asked(), { helpful: false, question: 'new' });
    expect(await t.prisma.assistantAnswer.findMany({ orderBy: { createdAt: 'asc' }, select: { question: true, helpful: true } })).toEqual([
      { question: null, helpful: false },
      { question: 'new', helpful: false },
    ]);
  });
});

describe('its tools', () => {
  const caller = { request: { params: { business: 'ineza-clinic' } } };

  it('answer only with a business from the address', async () => {
    const input = { service: 'Cut', day: '2027-01-05', business: 'studio-nyota' };
    await expect(callTool(t.app, 'free-times', input, { caller })).rejects.toThrow('There is no service "Cut". Services: Consultation, Vaccination');
  });

  it('offer no day the page does not show', async () => {
    for (const day of ['2027-01-03', '2027-01-18']) await expect(callTool(t.app, 'offer-time', { service: 'Vaccination', day, time: '09:00' }, { caller })).rejects.toThrow('choose a day from 2027-01-04 to 2027-01-17');
  });

  it('tell the model nothing about our own failures', async () => {
    await expect(callTool(t.app, 'free-times', { service: 'Vaccination', day: '2027-01-05' }, { caller: {} })).rejects.toThrow(/^Internal server error$/);
  });

  it('are the only ones it has', () => expect(Object.keys(t.app.get(AiTools, { strict: false }).select(['free-times', 'offer-time']))).toEqual(['free-times', 'offer-time']));
});
