import { z } from 'zod';
import { CURRENCIES, MoneySchema } from './money.js';

export const SlugSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lower-case words joined by dashes').max(60);
/** A calendar day without a time: what "Tuesday the 5th" means depends on the business's time zone. */
export const DaySchema = z.iso.date();
/** How far ahead the booking page goes, today included. */
export const BOOKING_DAYS = 14;

export const ServiceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  minutes: z.int().positive(),
  price: MoneySchema,
  deposit: MoneySchema.nullable(),
});
export type Service = z.infer<typeof ServiceSchema>;

export const BusinessSchema = z.object({
  slug: SlugSchema,
  name: z.string(),
  about: z.string(),
  timeZone: z.string(),
  currency: z.enum(CURRENCIES),
  /** Has a waiting room with numbers. */
  queue: z.boolean(),
  /** Whether deposits can be paid here. With 'practice' no money moves. */
  payments: z.enum(['off', 'practice']),
  /** Whether a booking can have files here. */
  files: z.boolean(),
  /** Has an automatic receptionist on its page. */
  assistant: z.boolean(),
  /** ISO weekday (1 is Monday), and wall-clock times in the business's zone. */
  hours: z.array(z.object({ weekday: z.int().min(1).max(7), opens: z.string(), closes: z.string() })),
  services: z.array(ServiceSchema),
  resources: z.array(z.object({ id: z.uuid(), name: z.string(), serviceIds: z.array(z.uuid()) })),
});
export type Business = z.infer<typeof BusinessSchema>;

export const BusinessSummarySchema = BusinessSchema.pick({ slug: true, name: true, about: true });
export type BusinessSummary = z.infer<typeof BusinessSummarySchema>;

export const AvailabilityQuerySchema = z.object({
  service: z.uuid(),
  day: DaySchema,
  /** Left out: anyone (or any pitch) that offers the service. */
  resource: z.uuid().optional(),
});
export type AvailabilityQuery = z.infer<typeof AvailabilityQuerySchema>;

export const AvailabilitySchema = z.object({
  day: DaySchema,
  timeZone: z.string(),
  slots: z.array(z.object({ startsAt: z.iso.datetime(), resourceIds: z.array(z.uuid()) })),
});
export type Availability = z.infer<typeof AvailabilitySchema>;
