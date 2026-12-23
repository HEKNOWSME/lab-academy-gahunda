import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobsModule } from '../jobs/jobs.module.js';
import { MessagesModule } from '../messages/messages.module.js';
import { createProvider } from './payments.config.js';
import { PaymentsService } from './payments.service.js';
import { PaymentProvider } from './provider.js';
import { WebhooksController } from './webhooks.controller.js';

@Module({ imports: [JobsModule, MessagesModule], controllers: [WebhooksController], providers: [PaymentsService, { provide: PaymentProvider, useFactory: createProvider, inject: [ConfigService] }], exports: [PaymentsService] })
export class PaymentsModule {}
