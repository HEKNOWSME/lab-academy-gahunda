import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiModule } from '@nestjs/ai';
import { McpModule } from '@nestjs/mcp';
import { Public } from '../auth/access.js';
import { BusinessesModule } from '../businesses/businesses.module.js';
import type { Env } from '../config/env.js';
import { RateLimit } from '../limits/rate-limit.guard.js';
import { TokenBudget } from './budget.js';
import { ReceptionDesk } from './desk.js';
import { GahundaMcpTools } from './mcp-tools.js';
import { aiOptions } from './reception.config.js';
import { ReceptionController } from './reception.controller.js';
import { ReceptionService } from './reception.service.js';
import { RulesReceptionist } from './rules.js';
import { ReceptionTools } from './tools.js';

@Module({
  imports: [
    BusinessesModule,
    AiModule.forRootAsync({ inject: [ConfigService], useFactory: (config: ConfigService<Env, true>) => aiOptions(config) }),
    // At /mcp. Read-only and public, so there is no sign-in, but an agent in a loop must not keep the database busy.
    McpModule.forRootAsync({
      decorators: [Public(), RateLimit({ name: 'mcp', times: 120, seconds: 60 })],
      useFactory: () => ({
        name: 'gahunda',
        version: '1.0.0',
        title: 'Gahunda bookings',
        instructions: 'Find a business, its services and a free time. Nothing here books: give the link of offer-time to the person, who confirms on the page.',
      }),
    }),
  ],
  controllers: [ReceptionController],
  providers: [ReceptionService, ReceptionDesk, RulesReceptionist, TokenBudget, ReceptionTools, GahundaMcpTools],
})
export class ReceptionModule {}
