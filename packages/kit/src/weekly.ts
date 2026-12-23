import { Temporal } from 'temporal-polyfill';

export interface WeeklyRequest {
  /** The first day, like "2027-01-05". Every other one falls on the same weekday. */
  from: string;
  /** Wall-clock time in the business's zone, like "19:00". */
  time: string;
  timeZone: string;
  /** How many times they play. */
  times: number;
  /** Days without a match, like public holidays. They are skipped, and the team still gets all its matches. */
  closed?: readonly string[];
}

/** The same hour every week, on the clock of the business: 19:00 stays 19:00 when the clocks change. */
export function weekly({ from, time, timeZone, times, closed = [] }: WeeklyRequest): Date[] {
  if (!Number.isInteger(times) || times < 1 || times > 52) throw new RangeError('Between 1 and 52 weeks');
  const plainTime = Temporal.PlainTime.from(time);
  const dates: Date[] = [];
  // A year of closed days in a row would never end.
  for (let week = 0; dates.length < times && week < 104; week++) {
    const day = Temporal.PlainDate.from(from).add({ weeks: week });
    if (!closed.includes(day.toString())) dates.push(new Date(day.toZonedDateTime({ timeZone, plainTime }).epochMilliseconds));
  }
  return dates;
}
