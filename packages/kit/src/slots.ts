export interface OpenHours {
  /** ISO weekday: 1 is Monday. */
  weekday: number;
  /** Wall-clock times in the business's zone, like "08:00". */
  opens: string;
  closes: string;
}

export interface Span {
  startsAt: Date;
  endsAt: Date;
}

const HOUR = 3_600_000;
/** Prototype: every business is in Kigali, two hours ahead of UTC. Lab 2 asks the time zone. */
const kigali = (day: string, time: string) => new Date(`${day}T${time}:00+02:00`);

export const overlaps = (a: Span, b: Span): boolean => a.startsAt.getTime() === b.startsAt.getTime();

export function dayBounds(day: string, _timeZone: string): Span {
  const startsAt = kigali(day, '00:00');
  return { startsAt, endsAt: new Date(startsAt.getTime() + 24 * HOUR) };
}

export const dayOf = (moment: Date, _timeZone: string): string => new Date(moment.getTime() + 2 * HOUR).toISOString().slice(0, 10);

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

/** The starts a customer can still choose. */
export function freeSlots({ day, hours, minutes, every = 30, busy = [], now }: SlotRequest): Date[] {
  const slots: Date[] = [];
  for (const h of hours) {
    if (h.weekday !== new Date(day).getUTCDay()) continue;
    const closes = kigali(day, h.closes).getTime();
    for (let start = kigali(day, h.opens).getTime(); start < closes; start += every * 60_000) {
      const span = { startsAt: new Date(start), endsAt: new Date(start + minutes * 60_000) };
      if (start >= now.getTime() && !busy.some((b) => overlaps(b, span))) slots.push(span.startsAt);
    }
  }
  return slots;
}
