import { Module } from '@nestjs/common';
import { LiveUpdates } from './live-updates.js';
import { BoardController, StaffQueueController } from './queue.controller.js';
import { QueueService } from './queue.service.js';

@Module({ controllers: [BoardController, StaffQueueController], providers: [QueueService, LiveUpdates], exports: [QueueService] })
export class QueueModule {}
