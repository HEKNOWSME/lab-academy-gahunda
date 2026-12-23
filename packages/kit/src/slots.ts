import { Temporal } from 'temporal-polyfill';

export interface OpenHours {
  /** ISO weekday: 1 is Monday. */
  weekday: number;
  /** Wall-clock times in the business's zone, like "08:00". */
  opens: string;
  closes: string;
}

/** Half-open: a booking that ends at 10:00 leaves 10:00 free. */
export interface Span {
  startsAt: Date;
  endsAt: Date;
}

const instant = (d: Date) => d.getTime();
export const overlaps = (a: Span, b: Span): boolean => instant(a.startsAt) < instant(b.endsAt) && instant(b.startsAt) < instant(a.endsAt);

/** The first and last instant of a calendar day in a zone. A day is 23 or 25 hours long when clocks change. */
export function dayBounds(day: string, timeZone: string): Span {
  const date = Temporal.PlainDate.from(day);
  const at = (d: Temporal.PlainDate) => new Date(d.toZonedDateTime(timeZone).epochMilliseconds);
  return { startsAt: at(date), endsAt: at(date.add({ days: 1 })) };
}

export const dayOf = (moment: Date, timeZone: string): string =>
  Temporal.Instant.fromEpochMilliseconds(moment.getTime()).toZonedDateTimeISO(timeZone).toPlainDate().toString();

export interface SlotRequest {
  /** The calendar day, like "2027-01-05". */
  day: string;
  timeZone: string;
  hours: readonly OpenHours[];
  /** How long the service takes. */
  minutes: number;
  /** A new start every so many minutes. */
  every?: number;
  /** What is already booked. */
  busy?: readonly Span[];
  now: Date;
  /** The shortest notice the business accepts. */
  noticeMinutes?: number;
}

/**
 * The starts a customer can still choose. Opening hours are wall-clock times ("we open at 8"); what comes out
 * are instants, which mean the same moment for a customer in Kigali and one in Brussels.
 */
export function freeSlots({ day, timeZone, hours, minutes, every = 30, busy = [], now, noticeMinutes = 0 }: SlotRequest): Date[] {
  const date = Temporal.PlainDate.from(day);
  const earliest = now.getTime() + noticeMinutes * 60_000;
  const slots: Date[] = [];
  for (const h of hours) {
    if (h.weekday !== date.dayOfWeek) continue;
    const at = (time: string) => date.toZonedDateTime({ timeZone, plainTime: Temporal.PlainTime.from(time) }).epochMilliseconds;
    const closes = at(h.closes);
    // Steps are elapsed time, so a clock change inside the day never makes a slot shorter than the service.
    for (let start = at(h.opens); start + minutes * 60_000 <= closes; start += every * 60_000) {
      const span = { startsAt: new Date(start), endsAt: new Date(start + minutes * 60_000) };
      if (start >= earliest && !busy.some((b) => overlaps(b, span))) slots.push(span.startsAt);
    }
  }
  return slots.sort((a, b) => a.getTime() - b.getTime());
}
