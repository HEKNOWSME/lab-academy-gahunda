import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { StaffBookingsQuerySchema, UpdateBookingSchema, type Page, type StaffBooking, type StaffBookingsQuery, type UpdateBooking } from '@gahunda/contract';
import { z } from 'zod';
import { Can, CurrentTenant, type Tenant } from '../auth/access.js';
import { StaffBookingsService } from './staff-bookings.service.js';

@Controller('staff/:business/bookings')
export class StaffBookingsController {
  constructor(private readonly bookings: StaffBookingsService) {}

  @Can('bookings:read')
  @Get()
  list(@CurrentTenant() tenant: Tenant, @Query({ schema: StaffBookingsQuerySchema }) query: StaffBookingsQuery): Promise<Page<StaffBooking>> {
    return this.bookings.list(tenant, query);
  }

  @Can('bookings:update')
  @Patch(':id')
  update(@CurrentTenant() tenant: Tenant, @Param('id', { schema: z.uuid() }) id: string, @Body({ schema: UpdateBookingSchema }) body: UpdateBooking): Promise<StaffBooking> {
    return this.bookings.setStatus(tenant, id, body.status);
  }
}
