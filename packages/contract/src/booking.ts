import { z } from 'zod';
import { DaySchema } from './business.js';
import { BookingFileSchema } from './files.js';
import { MoneySchema } from './money.js';
import { PageQuerySchema } from './page.js';

export const BOOKING_STATUSES = ['PENDING', 'CONFIRMED', 'ARRIVED', 'DONE', 'NO_SHOW', 'CANCELLED'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Prototype: every status may become every other. Lab 4 writes down what is allowed. */
export const BOOKING_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  PENDING: BOOKING_STATUSES,
  CONFIRMED: BOOKING_STATUSES,
  ARRIVED: BOOKING_STATUSES,
  DONE: BOOKING_STATUSES,
  NO_SHOW: BOOKING_STATUSES,
  CANCELLED: BOOKING_STATUSES,
};
export const canBecome = (from: BookingStatus, to: BookingStatus): boolean => BOOKING_TRANSITIONS[from].includes(to);

/** Prototype: any text is a phone number. */
export const PhoneSchema = z.string();
export const OptionalEmailSchema = z.string().optional();

/** The fields without defaults: `.partial()` in zod 4 keeps defaults, and a PATCH would then overwrite. */
const customer = {
  customerName: z.string(),
  customerPhone: PhoneSchema,
  /** For the confirmation and a reminder. */
  customerEmail: OptionalEmailSchema,
};

export const CreateBookingSchema = z.object({
  ...customer,
  serviceId: z.uuid(),
  /** Left out: any resource that is free. */
  resourceId: z.uuid().optional(),
  startsAt: z.string(),
  note: z.string().trim().max(500).default(''),
});
export type CreateBooking = z.infer<typeof CreateBookingSchema>;

export const IdempotencyKeySchema = z.string().regex(/^[\w-]{8,100}$/, 'Send an Idempotency-Key of 8 to 100 letters, digits, - or _');

export const PAYMENT_STATUSES = ['STARTED', 'PAID', 'FAILED', 'REFUNDING', 'REFUNDED'] as const;
/** A customer who cancels at least this long before gets the deposit back. */
export const REFUND_HOURS = 24;
export const StartPaymentSchema = z.object({ phone: PhoneSchema });
export type StartPayment = z.infer<typeof StartPaymentSchema>;

/** What the customer sees, with the reference they can say on the phone. */
export const BookingSchema = z.object({
  reference: z.string(),
  status: z.enum(BOOKING_STATUSES),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  serviceName: z.string(),
  resourceName: z.string(),
  price: MoneySchema,
  deposit: MoneySchema.nullable(),
  /** While PENDING: when the time goes back to everybody unless the deposit arrives. */
  expiresAt: z.iso.datetime().nullable(),
  /** The newest try to pay the deposit here. */
  payment: z.enum(PAYMENT_STATUSES).nullable(),
  /** What the customer sent along: a referral letter, a photo of the braids they like. */
  files: z.array(BookingFileSchema),
});
export type Booking = z.infer<typeof BookingSchema>;

/** The answer to a new booking. The token opens it later without an account. */
export const BookingCreatedSchema = BookingSchema.extend({ manageToken: z.string() });
export type BookingCreated = z.infer<typeof BookingCreatedSchema>;

/** What staff see: who is coming. */
export const StaffBookingSchema = BookingSchema.extend({
  id: z.uuid(),
  resourceId: z.uuid(),
  customerName: z.string(),
  customerPhone: z.string(),
  note: z.string(),
});
export type StaffBooking = z.infer<typeof StaffBookingSchema>;

export const StaffBookingsQuerySchema = PageQuerySchema.extend({ day: DaySchema.optional(), resource: z.uuid().optional() });
export type StaffBookingsQuery = z.infer<typeof StaffBookingsQuerySchema>;

export const UpdateBookingSchema = z.object({ status: z.enum(BOOKING_STATUSES) });
export type UpdateBooking = z.infer<typeof UpdateBookingSchema>;
