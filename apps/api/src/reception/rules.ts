import { Injectable } from '@nestjs/common';
import { BOOKING_DAYS, type AssistantEvent, type Business } from '@gahunda/contract';
import { ReceptionDesk, type FreeTimes } from './desk.js';
import { dayText, hoursText, PHRASES, pricesText } from './phrases.js';
import { understand } from './understand.js';

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const OFFERS = 3;

/**
 * The receptionist without a model: it finds the service, the day and the time in what people write, and offers free
 * times. It costs nothing and is always there, so the page keeps its promise when a provider is down or the day's
 * tokens are spent.
 */
@Injectable()
export class RulesReceptionist {
  constructor(private readonly desk: ReceptionDesk) {}

  async *answer(business: Business, messages: readonly string[]): AsyncGenerator<AssistantEvent> {
    const days = this.desk.days(business);
    const [today, last] = [days[0]!, days.at(-1)!];
    const { language, asks, service, day, part, time } = understand(messages, business.services, today);
    const say = PHRASES[language];
    const text = (...lines: string[]): AssistantEvent => ({ type: 'text', text: lines.join('\n') });

    if (asks) return yield text(asks === 'prices' ? pricesText(business, language) : hoursText(business, language), say.more);
    if (!service) return yield text(say.which, pricesText(business, language));
    if (day && !days.includes(day)) return yield text(say.outside(dayText(today, language), dayText(last, language)));

    // Someone who names an hour but no day would rather have that hour tomorrow than another one today.
    const free =
      (time && !day ? await this.dayWith(business, service.name, days, time) : null) ??
      (await this.desk.nextFree(business, service.name, day ?? today, part)) ??
      (part ? await this.desk.nextFree(business, service.name, day ?? today) : null);
    if (!free) return yield text(say.nothing(service.name, BOOKING_DAYS));

    const wanted = time !== undefined && free.times.includes(time);
    const asked = (!day || free.day === day) && (!time || wanted);
    yield text((asked ? say.free : say.otherwise)(service.name, dayText(free.day, language)));
    for (const t of wanted ? [time] : nearest(free.times, time)) yield { type: 'offer', offer: await this.desk.offer(business, service.name, free.day, t) };
  }

  private async dayWith(business: Business, service: string, days: readonly string[], time: string): Promise<FreeTimes | null> {
    for (const day of days) {
      const free = await this.desk.freeTimes(business, service, day);
      if (free.times.includes(time)) return free;
    }
    return null;
  }
}

/** The first few, or the ones closest to the time somebody asked for, in the order of the day. */
function nearest(times: readonly string[], time?: string): string[] {
  if (!time) return times.slice(0, OFFERS);
  const distance = (t: string) => Math.abs(minutesOf(t) - minutesOf(time));
  return times
    .toSorted((a, b) => distance(a) - distance(b))
    .slice(0, OFFERS)
    .sort();
}
