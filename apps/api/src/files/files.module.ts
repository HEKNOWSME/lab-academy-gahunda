import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageModule } from '@nestjs/storage';
import { BookingsModule } from '../bookings/bookings.module.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { BookingFilesController, LocalStorageController, StaffFilesController } from './files.controller.js';
import { FilesService } from './files.service.js';
import { createStorageOptions } from './storage.config.js';

@Module({
  imports: [StorageModule.forRootAsync({ inject: [ConfigService], useFactory: createStorageOptions }), BookingsModule, JobsModule],
  controllers: [BookingFilesController, StaffFilesController, LocalStorageController],
  providers: [FilesService],
})
export class FilesModule {}
