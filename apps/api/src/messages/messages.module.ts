import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobsModule } from '../jobs/jobs.module.js';
import { createMailer, Mailer } from './mailer.js';
import { MessagesService } from './messages.service.js';

@Module({ imports: [JobsModule], providers: [MessagesService, { provide: Mailer, useFactory: createMailer, inject: [ConfigService] }], exports: [MessagesService] })
export class MessagesModule {}
