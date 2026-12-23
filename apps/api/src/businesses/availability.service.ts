import { Injectable } from '@nestjs/common';
import type { Availability, AvailabilityQuery } from '@gahunda/contract';
import { dayBounds, freeSlots } from '@gahunda/kit';
import { overdue } from '../bookings/holds.js';
import { Clock } from '../common/clock.js';
import { notFound } from '../common/problem.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /** The free starts of one day, and who is free at each. */
  async of(slug: string, { service: serviceId, day, resource }: AvailabilityQuery): Promise<Availability> {
    const service = await this.prisma.service.findFirst({
      where: { id: serviceId, business: { slug } },
      include: { business: { include: { hours: true } }, resources: { where: resource ? { resourceId: resource } : {}, select: { resourceId: true } } },
    });
    if (!service) throw notFound('service');
    const { business } = service;
    const { startsAt, endsAt } = dayBounds(day, business.timeZone);
    const ids = service.resources.map((r) => r.resourceId);
    const now = this.clock.now();
    const free = new Map<number, string[]>();
    for (const id of ids) {
      const busy = await this.prisma.forTenant(business.id, (tx) =>
        tx.booking.findMany({ where: { resourceId: id, status: { not: 'CANCELLED' }, NOT: overdue(now), startsAt: { lt: endsAt }, endsAt: { gt: startsAt } }, select: { startsAt: true, endsAt: true } }),
      );
      const slots = freeSlots({
        day,
        timeZone: business.timeZone,
        hours: business.hours,
        minutes: service.minutes,
        every: business.slotMinutes,
        noticeMinutes: business.noticeMinutes,
        busy,
        now,
      });
      for (const s of slots) free.set(s.getTime(), [...(free.get(s.getTime()) ?? []), id]);
    }
    const slots = [...free].sort(([a], [b]) => a - b).map(([time, resourceIds]) => ({ startsAt: new Date(time).toISOString(), resourceIds }));
    return { day, timeZone: business.timeZone, slots };
  }
}
