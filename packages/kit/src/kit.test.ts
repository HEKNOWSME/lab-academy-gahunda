import { describe, expect, it, vi } from 'vitest';
import { add, dayBounds, dayOf, decodeCursor, encodeCursor, formatMoney, freeSlots, mapLimit, money, percentOf, retry, sleep, split, withTimeout } from './index.js';

const hours = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, opens: '08:00', closes: '12:00' }));
const long = new Date('2020-01-01T00:00:00Z');
const iso = (slots: Date[]) => slots.map((s) => s.toISOString());

describe('money', { tags: ['lab1'] }, () => {
  it('counts in whole units and refuses floats and mixed currencies', () => {
    expect(add(money(1999, 'USD'), money(1, 'USD'))).toEqual({ amount: 2000, currency: 'USD' });
    expect(() => money(19.99, 'USD')).toThrow(RangeError);
    expect(() => add(money(1, 'USD'), money(1, 'RWF'))).toThrow(TypeError);
  });
  it('splits without losing a franc', () => {
    expect(split(money(10_000, 'RWF'), 3).map((m) => m.amount)).toEqual([3334, 3333, 3333]);
    expect(split(money(-100, 'RWF'), 3).map((m) => m.amount)).toEqual([-34, -33, -33]);
    expect(percentOf(money(12_500, 'RWF'), 30).amount).toBe(3750);
  });
  it('rounds a percentage to the nearest whole unit, and a half up', () => {
    expect([10, 14, 15, 16, 25].map((amount) => percentOf(money(amount, 'RWF'), 10).amount)).toEqual([1, 1, 2, 2, 3]);
    expect(percentOf(money(1999, 'USD'), 15).amount).toBe(300);
  });
  it('shows cents only where they exist', () => {
    expect(formatMoney(money(1999, 'USD'), 'en-US')).toBe('$19.99');
    expect(formatMoney(money(12_500, 'RWF'), 'en-US')).toMatch(/^RWF\s12,500$/);
  });
});

describe('slots', { tags: ['lab2'] }, () => {
  it('turns opening hours in Kigali into instants', () => {
    expect(iso(freeSlots({ day: '2027-01-05', timeZone: 'Africa/Kigali', hours, minutes: 60, every: 60, now: long }))).toEqual([
      '2027-01-05T06:00:00.000Z',
      '2027-01-05T07:00:00.000Z',
      '2027-01-05T08:00:00.000Z',
      '2027-01-05T09:00:00.000Z',
    ]);
  });
  it('leaves out what overlaps a booking, but not what touches it', () => {
    const busy = [{ startsAt: new Date('2027-01-05T07:00:00Z'), endsAt: new Date('2027-01-05T08:00:00Z') }];
    expect(iso(freeSlots({ day: '2027-01-05', timeZone: 'Africa/Kigali', hours, minutes: 60, every: 30, busy, now: long }))).toEqual([
      '2027-01-05T06:00:00.000Z',
      '2027-01-05T08:00:00.000Z',
      '2027-01-05T08:30:00.000Z',
      '2027-01-05T09:00:00.000Z',
    ]);
  });
  it('respects the notice a business needs', () => {
    const slots = freeSlots({ day: '2027-01-05', timeZone: 'Africa/Kigali', hours, minutes: 60, every: 60, now: new Date('2027-01-05T06:30:00Z'), noticeMinutes: 60 });
    expect(iso(slots)).toEqual(['2027-01-05T08:00:00.000Z', '2027-01-05T09:00:00.000Z']);
  });
  it('opens at 8 in Brussels before and after the clocks change', () => {
    const first = (day: string) => iso(freeSlots({ day, timeZone: 'Europe/Brussels', hours, minutes: 60, now: long }))[0];
    expect(first('2027-03-27')).toBe('2027-03-27T07:00:00.000Z');
    expect(first('2027-03-28')).toBe('2027-03-28T06:00:00.000Z');
  });
  it('never offers a slot shorter than the service on the night the clocks jump', () => {
    const night = [{ weekday: 7, opens: '01:00', closes: '04:00' }];
    // 02:00 to 03:00 does not exist that night: the bar is open two hours, not three.
    expect(freeSlots({ day: '2027-03-28', timeZone: 'Europe/Brussels', hours: night, minutes: 60, every: 60, now: long })).toHaveLength(2);
    expect(freeSlots({ day: '2027-03-21', timeZone: 'Europe/Brussels', hours: night, minutes: 60, every: 60, now: long })).toHaveLength(3);
  });
  it('knows a day can have 23 hours, and which day a moment falls on', () => {
    const { startsAt, endsAt } = dayBounds('2027-03-28', 'Europe/Brussels');
    expect((endsAt.getTime() - startsAt.getTime()) / 3_600_000).toBe(23);
    expect(dayOf(new Date('2027-01-05T22:30:00Z'), 'Africa/Kigali')).toBe('2027-01-06');
  });
});

describe('async', { tags: ['lab3'] }, () => {
  it('retries what is worth it, then gives up with the last error', async () => {
    const work = vi.fn(async (n: number) => {
      if (n < 3) throw new Error(`try ${n}`);
      return 'done';
    });
    expect(await retry(work, { baseMs: 1 })).toBe('done');
    await expect(retry(async (n) => Promise.reject(new Error(`try ${n}`)), { attempts: 2, baseMs: 1 })).rejects.toThrow('try 2');
    const card = vi.fn(async () => Promise.reject(new Error('card refused')));
    await expect(retry(card, { when: () => false })).rejects.toThrow('card refused');
    expect(card).toHaveBeenCalledOnce();
  });
  it('tells late work to stop', async () => {
    let told = false;
    await expect(
      withTimeout(10, async (signal) => {
        signal.addEventListener('abort', () => (told = true));
        await sleep(1_000, signal);
      }),
    ).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(told).toBe(true);
  });
  it('runs a few at a time, in order', async () => {
    let running = 0;
    let most = 0;
    const out = await mapLimit([5, 1, 3, 2, 4], 2, async (ms) => {
      most = Math.max(most, ++running);
      await sleep(ms);
      running--;
      return ms * 10;
    });
    expect(out).toEqual([50, 10, 30, 20, 40]);
    expect(most).toBe(2);
  });
  it('starts nothing new after a failure', async () => {
    const started: number[] = [];
    await expect(
      mapLimit([1, 2, 3, 4], 1, async (n) => {
        started.push(n);
        if (n === 2) throw new Error('no');
      }),
    ).rejects.toThrow('no');
    expect(started).toEqual([1, 2]);
  });
});

describe('cursor', { tags: ['lab13'] }, () => {
  it('survives a round trip and refuses anything else', () => {
    const row = { at: new Date('2027-01-05T06:00:00.123Z'), id: '01938f5e-0000-7000-8000-000000000001' };
    expect(decodeCursor(encodeCursor(row))).toEqual(row);
    for (const bad of ['', '%%%', btoa('not|a cursor'), btoa(`${row.at.toISOString()}|${row.id}|x`)]) expect(decodeCursor(bad)).toBeNull();
  });
});
