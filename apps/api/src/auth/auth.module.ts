import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { SessionsService } from './sessions.service.js';

@Module({ controllers: [AuthController], providers: [SessionsService], exports: [SessionsService] })
export class AuthModule {}
