import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Business, BusinessSummary } from '@gahunda/contract';
import { notFound } from '../common/problem.js';
import { filesMode, paymentsMode, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class BusinessesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  list(): Promise<BusinessSummary[]> {
    return this.prisma.business.findMany({ select: { slug: true, name: true, about: true }, orderBy: { name: 'asc' } });
  }

  async read(slug: string): Promise<Business> {
    const b = await this.prisma.business.findUnique({
      where: { slug },
      include: {
        hours: { orderBy: [{ weekday: 'asc' }, { opens: 'asc' }] },
        services: { orderBy: { name: 'asc' } },
        resources: { orderBy: { name: 'asc' }, include: { services: { select: { serviceId: true } } } },
      },
    });
    if (!b) throw notFound('business');
    const money = (amount: number) => ({ amount, currency: b.currency });
    // Field by field: what the public sees is a decision, not whatever the table holds.
    return {
      slug: b.slug,
      name: b.name,
      about: b.about,
      timeZone: b.timeZone,
      currency: b.currency,
      queue: b.queue,
      payments: paymentsMode(this.config),
      files: filesMode(this.config) !== 'off',
      assistant: false, // Lab 28: b.assistant
      hours: b.hours.map(({ weekday, opens, closes }) => ({ weekday, opens, closes })),
      services: b.services.map((s) => ({ id: s.id, name: s.name, minutes: s.minutes, price: money(s.priceAmount), deposit: s.depositAmount === null ? null : money(s.depositAmount) })),
      resources: b.resources.map((r) => ({ id: r.id, name: r.name, serviceIds: r.services.map((s) => s.serviceId) })),
    };
  }
}
