import { Body, Controller, Delete, Get, Headers, HttpCode, Options, Param, Post, Put, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NewFileSchema, SlugSchema, type BookingFile, type FileLink, type NewFile, type Upload } from '@gahunda/contract';
import type { NodeResponse } from '@nestjs/platform-node';
import { receiveSignedUpload, serveSignedUrl, StorageDisk } from '@nestjs/storage';
import { z } from 'zod';
import { Can, CurrentTenant, Public, type AppRequest, type Tenant } from '../auth/access.js';
import { ReferenceSchema } from '../bookings/bookings.controller.js';
import { BookingsService } from '../bookings/bookings.service.js';
import type { Env } from '../config/env.js';
import { RateLimit } from '../limits/rate-limit.guard.js';
import { FilesService } from './files.service.js';

/** For the customer, with the token of their booking. */
@Public()
@Controller('businesses/:business/bookings/:reference/files')
export class BookingFilesController {
  constructor(
    private readonly files: FilesService,
    private readonly bookings: BookingsService,
  ) {}

  @RateLimit({ name: 'files', times: 20, seconds: 600 })
  @Post()
  async start(@Param('business', { schema: SlugSchema }) slug: string, @Param('reference', { schema: ReferenceSchema }) reference: string, @Body({ schema: NewFileSchema }) body: NewFile, @Headers('x-manage-token') token = ''): Promise<Upload> {
    return this.files.start(await this.bookings.owned(slug, reference, token), body);
  }

  @Post(':id/done')
  @HttpCode(200)
  async finish(@Param('business', { schema: SlugSchema }) slug: string, @Param('reference', { schema: ReferenceSchema }) reference: string, @Param('id', { schema: z.uuid() }) id: string, @Headers('x-manage-token') token = ''): Promise<BookingFile> {
    return this.files.finish(await this.bookings.owned(slug, reference, token), id);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('business', { schema: SlugSchema }) slug: string, @Param('reference', { schema: ReferenceSchema }) reference: string, @Param('id', { schema: z.uuid() }) id: string, @Headers('x-manage-token') token = ''): Promise<void> {
    await this.files.remove(await this.bookings.owned(slug, reference, token), id);
  }
}

@Controller('staff/:business/bookings/:booking/files')
export class StaffFilesController {
  constructor(private readonly files: FilesService) {}

  @Can('bookings:read')
  @Get(':id')
  link(@CurrentTenant() tenant: Tenant, @Param('booking', { schema: z.uuid() }) booking: string, @Param('id', { schema: z.uuid() }) id: string): Promise<FileLink> {
    return this.files.link(tenant, booking, id);
  }
}

/** Plays the part of the bucket on your computer: the signature in the address is the permission. With a real bucket it answers 404. */
@Public()
@Controller('files')
export class LocalStorageController {
  constructor(
    private readonly disk: StorageDisk,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get()
  download(@Req() req: AppRequest, @Res({ passthrough: true }) res: NodeResponse) {
    return serveSignedUrl(this.disk, { req, res });
  }

  /** The browser asks first whether a page of the web app may send files here. A bucket has the same rule in its CORS settings. */
  @Options()
  @HttpCode(204)
  mayUpload(@Res({ passthrough: true }) res: NodeResponse): void {
    this.allowWebApp(res);
    res.setHeader('access-control-allow-methods', 'PUT');
    res.setHeader('access-control-allow-headers', 'content-type');
  }

  @Put()
  async upload(@Req() req: AppRequest, @Res({ passthrough: true }) res: NodeResponse): Promise<void> {
    this.allowWebApp(res);
    await receiveSignedUpload(this.disk, { req, res });
  }

  private allowWebApp(res: NodeResponse): void {
    res.setHeader('access-control-allow-origin', this.config.get('WEB_ORIGIN', { infer: true }));
  }
}
