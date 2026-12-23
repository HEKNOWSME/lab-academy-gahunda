import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Tool } from '@nestjs/mcp';
import { BusinessSchema, BusinessSummarySchema, DaySchema, offerPath, ServiceSchema, SlugSchema } from '@gahunda/contract';
import { z } from 'zod';
import { Public } from '../auth/access.js';
import { BusinessesService } from '../businesses/businesses.service.js';
import type { Env } from '../config/env.js';
import { ReceptionDesk, type FreeTimes } from './desk.js';
import { FreeTimesInput, FreeTimesOutput, OfferInput } from './tools.js';

const readOnly = { readOnlyHint: true, openWorldHint: false };
const business = SlugSchema.describe('The slug of the business, from list-businesses');

const ListOutput = z.object({ businesses: z.array(BusinessSummarySchema) });
const BusinessOutput = BusinessSchema.pick({ name: true, about: true, timeZone: true, hours: true }).extend({ services: z.array(ServiceSchema.omit({ id: true })), days: z.array(DaySchema) });
const LinkOutput = z.object({ service: z.string(), day: DaySchema, time: z.string(), link: z.url() });

/**
 * The same desk for other people's assistants (Claude, ChatGPT, an editor). Everything here is on the public pages
 * already, so it needs no sign-in: the agent prepares, and a person opens the link and books.
 */
@Public()
@Injectable()
export class GahundaMcpTools {
  constructor(
    private readonly desk: ReceptionDesk,
    private readonly businesses: BusinessesService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Tool({ name: 'list-businesses', description: 'The businesses that take bookings on Gahunda', outputSchema: ListOutput, annotations: readOnly })
  async list(): Promise<z.infer<typeof ListOutput>> {
    return { businesses: await this.businesses.list() };
  }

  @Tool({ name: 'get-business', description: 'The services with their prices, the opening hours and the days that can be booked', inputSchema: z.object({ business }), outputSchema: BusinessOutput, annotations: readOnly })
  async read(input: { business: string }): Promise<z.infer<typeof BusinessOutput>> {
    const business = await this.businesses.read(input.business);
    const { name, about, timeZone, hours, services } = business;
    return { name, about, timeZone, hours, services: services.map(({ name, minutes, price, deposit }) => ({ name, minutes, price, deposit })), days: this.desk.days(business) };
  }

  @Tool({ name: 'free-times', description: 'The times that are still free for a service on one day, on the clock of the business', inputSchema: FreeTimesInput.extend({ business }), outputSchema: FreeTimesOutput, annotations: readOnly })
  async freeTimes({ business, service, day, part }: z.infer<typeof FreeTimesInput> & { business: string }): Promise<FreeTimes> {
    return this.desk.freeTimes(await this.businesses.read(business), service, day, part);
  }

  @Tool({
    name: 'offer-time',
    description: 'A link to the booking form with one free time chosen. It does not book: give the link to the person, who fills in their name and phone number and confirms',
    inputSchema: OfferInput.extend({ business }),
    outputSchema: LinkOutput,
    annotations: readOnly,
  })
  async offerTime({ business, service, day, time }: z.infer<typeof OfferInput> & { business: string }): Promise<z.infer<typeof LinkOutput>> {
    const offer = await this.desk.offer(await this.businesses.read(business), service, day, time);
    return { service: offer.service.name, day, time, link: this.config.get('WEB_ORIGIN', { infer: true }) + offerPath(business, offer) };
  }
}
