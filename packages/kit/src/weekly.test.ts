import { describe, expect, it } from 'vitest';
import { weekly } from './weekly.js';

const tuesdays = { from: '2027-01-05', time: '19:00', timeZone: 'Africa/Kigali', times: 3 };
const iso = (dates: Date[]) => dates.map((d) => d.toISOString());

describe('the same hour every week', () => {
  it('is a week apart, and starts on the first day', () => {
    expect(iso(weekly(tuesdays))).toEqual(['2027-01-05T17:00:00.000Z', '2027-01-12T17:00:00.000Z', '2027-01-19T17:00:00.000Z']);
  });
  it('stays 19:00 on the clock of the business when the clocks change', () => {
    expect(iso(weekly({ ...tuesdays, from: '2027-03-23', timeZone: 'Europe/Brussels', times: 2 }))).toEqual(['2027-03-23T18:00:00.000Z', '2027-03-30T17:00:00.000Z']);
  });
  it('skips closed days, and still gives every match', () => {
    expect(iso(weekly({ ...tuesdays, closed: ['2027-01-12', '2027-01-13'] }))).toEqual(['2027-01-05T17:00:00.000Z', '2027-01-19T17:00:00.000Z', '2027-01-26T17:00:00.000Z']);
  });
  it('refuses a number of weeks that makes no sense', () => {
    for (const times of [0, -1, 1.5, 53, Number.NaN]) expect(() => weekly({ ...tuesdays, times })).toThrow(RangeError);
    expect(weekly({ ...tuesdays, times: 1 })).toHaveLength(1);
    expect(weekly({ ...tuesdays, times: 52 })).toHaveLength(52);
  });
});
