import { Body, Controller, Get, Headers, HttpCode, Param, Post } from '@nestjs/common';
import { CreateBookingSchema, IdempotencyKeySchema, SlugSchema, StartPaymentSchema, type Booking, type BookingCreated, type CreateBooking, type StartPayment } from '@gahunda/contract';
import { z } from 'zod';
import { Public } from '../auth/access.js';
import { validationProblem } from '../common/problem.js';
import { RateLimit } from '../limits/rate-limit.guard.js';
import { BookingsService } from './bookings.service.js';

export const ReferenceSchema = z.string().toUpperCase().pipe(z.string().regex(/^[2-9A-Z]{6}$/, 'Six letters and digits, like K7M2QX'));

/** For customers: no account, one secret link per booking. */
@Public()
@Controller('businesses/:business/bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  /** A phone network can put a whole street behind one address: this stops a script, not a family. */
  @RateLimit({ name: 'book', times: 60, seconds: 600 })
  @Post()
  book(
    @Param('business', { schema: SlugSchema }) slug: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body({ schema: CreateBookingSchema }) body: CreateBooking,
  ): Promise<BookingCreated> {
    const parsed = IdempotencyKeySchema.safeParse(key ?? '');
    if (!parsed.success) throw validationProblem([{ message: parsed.error.issues[0]!.message, path: ['Idempotency-Key'] }]);
    return this.bookings.book(slug, body, parsed.data);
  }

  /** The token travels in a header: addresses end up in logs and browser histories. */
  @Get(':reference')
  read(@Param('business', { schema: SlugSchema }) slug: string, @Param('reference', { schema: ReferenceSchema }) reference: string, @Headers('x-manage-token') token = ''): Promise<Booking> {
    return this.bookings.read(slug, reference, token);
  }

  @RateLimit({ name: 'pay', times: 20, seconds: 600 })
  @Post(':reference/payment')
  @HttpCode(202)
  pay(
    @Param('business', { schema: SlugSchema }) slug: string,
    @Param('reference', { schema: ReferenceSchema }) reference: string,
    @Body({ schema: StartPaymentSchema }) { phone }: StartPayment,
    @Headers('x-manage-token') token = '',
  ): Promise<Booking> {
    return this.bookings.pay(slug, reference, token, phone);
  }

  @Post(':reference/cancel')
  @HttpCode(200)
  cancel(@Param('business', { schema: SlugSchema }) slug: string, @Param('reference', { schema: ReferenceSchema }) reference: string, @Headers('x-manage-token') token = ''): Promise<Booking> {
    return this.bookings.cancel(slug, reference, token);
  }
}
