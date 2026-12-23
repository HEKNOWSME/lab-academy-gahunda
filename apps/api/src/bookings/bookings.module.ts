import { Module } from '@nestjs/common';
import { MessagesModule } from '../messages/messages.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { QueueModule } from '../queue/queue.module.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';
import { StaffBookingsController } from './staff-bookings.controller.js';
import { StaffBookingsService } from './staff-bookings.service.js';

@Module({ imports: [QueueModule, MessagesModule, PaymentsModule], controllers: [BookingsController, StaffBookingsController], providers: [BookingsService, StaffBookingsService], exports: [BookingsService] })
export class BookingsModule {}
