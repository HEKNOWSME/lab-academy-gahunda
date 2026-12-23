import { dayOf } from '@gahunda/kit';
import { io } from 'next/cache';

/** Times are shown in the business's zone, wherever the reader is: you arrive on their clock. */
export const timeIn = (timeZone: string, iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export const dateIn = (timeZone: string, iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));

/** A calendar day ("2027-01-05") has no zone: read it as UTC and print it as UTC. */
const utc = (day: string) => new Date(`${day}T00:00:00Z`);
export const dayLabel = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(utc(day));
export const addDays = (day: string, n: number) => new Date(utc(day).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(utc(v).getTime());
/** 45 → "45 min", 90 → "1 h 30 min", 240 → "4 h". */
export const duration = (minutes: number) => [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');
export const zoneName = (timeZone: string) => timeZone.split('/').pop()!.replaceAll('_', ' ');

/** The clock is read when someone asks, never while Next builds a page ahead of time: that page would keep its "today". */
export async function todayIn(timeZone: string): Promise<string> {
  await io();
  return dayOf(new Date(), timeZone);
}
