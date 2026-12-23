import { Injectable } from '@nestjs/common';
import { BOOKING_DAYS, type Business, type Offer, type Service } from '@gahunda/contract';
import { dayOf } from '@gahunda/kit';
import { AvailabilityService } from '../businesses/availability.service.js';
import { Clock } from '../common/clock.js';
import { ProblemException } from '../common/problem.js';

export const PARTS = ['morning', 'afternoon', 'evening'] as const;
export type Part = (typeof PARTS)[number];

const partOf = (time: string): Part => (time < '12:00' ? 'morning' : time < '17:00' ? 'afternoon' : 'evening');
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export interface FreeTimes {
  service: string;
  day: string;
  times: string[];
}

/**
 * What a receptionist can do here, whoever asks: a model, the rules or somebody else's agent. It looks and it offers.
 * It cannot book, so nothing a visitor writes to the model can change a booking.
 */
@Injectable()
export class ReceptionDesk {
  constructor(
    private readonly free: AvailabilityService,
    private readonly clock: Clock,
  ) {}

  /** The days the booking page shows. */
  days(business: Business): string[] {
    const today = dayOf(this.clock.now(), business.timeZone);
    return Array.from({ length: BOOKING_DAYS }, (_, i) => addDays(today, i));
  }

  /** The free times of one day, on the clock of the business. */
  async freeTimes(business: Business, name: string, day: string, part?: Part): Promise<FreeTimes> {
    const service = this.service(business, name);
    const days = this.days(business);
    if (!days.includes(day)) throw refused(`${day} cannot be booked: choose a day from ${days[0]} to ${days.at(-1)}`);
    const { slots } = await this.free.of(business.slug, { service: service.id, day });
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: business.timeZone, hour: '2-digit', minute: '2-digit' });
    const times = slots.map((s) => clock.format(new Date(s.startsAt)));
    return { service: service.name, day, times: part ? times.filter((t) => partOf(t) === part) : times };
  }

  /** The first day with something free, looking from `day` on. */
  async nextFree(business: Business, name: string, day: string, part?: Part): Promise<FreeTimes | null> {
    for (const d of this.days(business).filter((d) => d >= day)) {
      const free = await this.freeTimes(business, name, d, part);
      if (free.times.length) return free;
    }
    return null;
  }

  /** Checked again at this moment: the model may have read the list a minute ago, or made the time up. */
  async offer(business: Business, name: string, day: string, time: string): Promise<Offer> {
    const { times } = await this.freeTimes(business, name, day);
    if (!times.includes(time)) throw refused(times.length ? `${time} is not free on ${day}. Free: ${times.join(', ')}` : `Nothing is free on ${day}`);
    const { id, name: exact } = this.service(business, name);
    return { service: { id, name: exact }, day, time };
  }

  private service(business: Business, name: string): Service {
    const service = business.services.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());
    // Written for the model: it says what to try next.
    if (!service) throw new ProblemException(404, 'NOT_FOUND', `There is no service "${name}". Services: ${business.services.map((s) => s.name).join(', ')}`);
    return service;
  }
}

const refused = (why: string) => new ProblemException(422, 'SLOT_UNAVAILABLE', why);
