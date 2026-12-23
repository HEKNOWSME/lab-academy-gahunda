import { Body, Controller, Get, HttpCode, Param, Patch, Post, Sse, type MessageEvent } from '@nestjs/common';
import { CallNextSchema, CloseTicketSchema, SlugSchema, WalkInSchema, type Board, type CallNext, type CloseTicket, type Ticket, type WalkIn } from '@gahunda/contract';
import type { Observable } from 'rxjs';
import { z } from 'zod';
import { Can, CurrentTenant, Public, type Tenant } from '../auth/access.js';
import { RateLimit } from '../limits/rate-limit.guard.js';
import { QueueService } from './queue.service.js';

/** The screen in the waiting room, and the same on a visitor's phone. */
@Public()
@Controller('businesses/:business/queue')
export class BoardController {
  constructor(private readonly queue: QueueService) {}

  @Get()
  read(@Param('business', { schema: SlugSchema }) slug: string): Promise<Board> {
    return this.queue.board(slug);
  }

  /** Each open stream costs the server a connection, so opening them has a limit. */
  @RateLimit({ name: 'live', times: 60, seconds: 600 })
  @Sse('live')
  live(@Param('business', { schema: SlugSchema }) slug: string): Promise<Observable<MessageEvent>> {
    return this.queue.watch(slug);
  }
}

@Controller('staff/:business/queue')
export class StaffQueueController {
  constructor(private readonly queue: QueueService) {}

  @Can('bookings:read')
  @Get()
  list(@CurrentTenant() tenant: Tenant): Promise<Ticket[]> {
    return this.queue.list(tenant);
  }

  @Can('bookings:update')
  @Post()
  walkIn(@CurrentTenant() tenant: Tenant, @Body({ schema: WalkInSchema }) body: WalkIn): Promise<Ticket> {
    return this.queue.walkIn(tenant, body);
  }

  @Can('bookings:update')
  @Post('call')
  @HttpCode(200)
  call(@CurrentTenant() tenant: Tenant, @Body({ schema: CallNextSchema }) { resourceId }: CallNext): Promise<Ticket> {
    return this.queue.callNext(tenant, resourceId);
  }

  @Can('bookings:update')
  @Patch(':id')
  close(@CurrentTenant() tenant: Tenant, @Param('id', { schema: z.uuid() }) id: string, @Body({ schema: CloseTicketSchema }) body: CloseTicket): Promise<Ticket> {
    return this.queue.close(tenant, id, body);
  }
}
