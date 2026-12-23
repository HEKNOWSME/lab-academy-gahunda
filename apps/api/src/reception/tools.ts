import { Injectable } from '@nestjs/common';
import { DaySchema, OfferSchema } from '@gahunda/contract';
import { z } from 'zod';
import { Public } from '../auth/access.js';
import { PARTS, type FreeTimes } from './desk.js';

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

/** Lab 28 gives it what the model may call. */
@Public()
@Injectable()
export class ReceptionTools {}
