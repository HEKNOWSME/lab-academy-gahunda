import { Module } from '@nestjs/common';
import { AvailabilityService } from './availability.service.js';
import { BusinessesController } from './businesses.controller.js';
import { BusinessesService } from './businesses.service.js';

@Module({ controllers: [BusinessesController], providers: [BusinessesService, AvailabilityService], exports: [BusinessesService, AvailabilityService] })
export class BusinessesModule {}
