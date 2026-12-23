import { Injectable } from '@nestjs/common';
import { AgentFunction, type AgentFunctionContext } from '@nestjs/ai';
import { DaySchema, OfferSchema, type Business } from '@gahunda/contract';
import { z } from 'zod';
import { Public, type AppRequest } from '../auth/access.js';
import { BusinessesService } from '../businesses/businesses.service.js';
import { PARTS, ReceptionDesk, type FreeTimes } from './desk.js';

export const FreeTimesInput = z.object({
  service: z.string().max(80).describe('The exact name of the service'),
  day: DaySchema.describe('The day, like 2027-01-05'),
  part: z.enum(PARTS).optional().describe('Only this part of the day. Leave it out for the whole day'),
});
export const OfferInput = z.object({
  service: z.string().max(80).describe('The exact name of the service'),
  day: DaySchema.describe('The day, like 2027-01-05'),
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .describe('A free time of that day on the 24-hour clock, like 14:30'),
});
export const FreeTimesOutput = z.object({ service: z.string(), day: DaySchema, times: z.array(z.string()) }) satisfies z.ZodType<FreeTimes>;
export const OfferOutput = z.object({ offer: OfferSchema });

/**
 * What our own receptionist may call. The business comes from the address of the request and is not an argument: what the
 * model cannot fill in, a visitor cannot talk it into.
 */
@Public()
@Injectable()
export class ReceptionTools {
  constructor(
    private readonly desk: ReceptionDesk,
    private readonly businesses: BusinessesService,
  ) {}

  @AgentFunction({ name: 'free-times', description: 'The times that are still free for a service on one day', inputSchema: FreeTimesInput })
  async freeTimes({ service, day, part }: z.infer<typeof FreeTimesInput>, context: AgentFunctionContext): Promise<FreeTimes> {
    return this.desk.freeTimes(await this.business(context), service, day, part);
  }

  @AgentFunction({
    name: 'offer-time',
    description: 'Shows the customer a button for one free time. It opens the booking form with this time chosen. It does not book',
    inputSchema: OfferInput,
  })
  async offerTime({ service, day, time }: z.infer<typeof OfferInput>, context: AgentFunctionContext): Promise<z.infer<typeof OfferOutput>> {
    return { offer: await this.desk.offer(await this.business(context), service, day, time) };
  }

  private business({ request }: AgentFunctionContext): Promise<Business> {
    return this.businesses.read(String((request as AppRequest).params.business));
  }
}
