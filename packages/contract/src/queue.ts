import { z } from 'zod';
import { DaySchema } from './business.js';

export const TICKET_STATUSES = ['WAITING', 'CALLED', 'DONE', 'LEFT'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

/** The screen in the waiting room. Everybody there can read it, so it has numbers and never names. */
export const BoardSchema = z.object({
  day: DaySchema,
  /** The newest call first. */
  called: z.array(z.object({ number: z.int(), place: z.string() })),
  waiting: z.array(z.int()),
});
export type Board = z.infer<typeof BoardSchema>;

export const TicketSchema = z.object({
  id: z.uuid(),
  number: z.int(),
  status: z.enum(TICKET_STATUSES),
  name: z.string(),
  serviceName: z.string(),
  /** Known from the start for a booking; for a walk-in, once somebody calls them. */
  place: z.string().nullable(),
  bookedFor: z.iso.datetime().nullable(),
});
export type Ticket = z.infer<typeof TicketSchema>;

export const WalkInSchema = z.object({ name: z.string().trim().min(1, 'Their name').max(80), serviceId: z.uuid() });
export type WalkIn = z.infer<typeof WalkInSchema>;
export const CallNextSchema = z.object({ resourceId: z.uuid() });
export type CallNext = z.infer<typeof CallNextSchema>;
export const CloseTicketSchema = z.object({ status: z.enum(['DONE', 'LEFT']) });
export type CloseTicket = z.infer<typeof CloseTicketSchema>;
