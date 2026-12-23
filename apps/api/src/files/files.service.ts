import { Injectable } from '@nestjs/common';
import type { BookingFile, FileLink, NewFile, Upload } from '@gahunda/contract';
import type { Tenant } from '../auth/access.js';
import { notFound } from '../common/problem.js';
import type { Booking } from '../generated/prisma/client.js';

/** Lab 19 builds this. The routes, the page of the booking and the storage behind StorageDisk are ready and wait for it. */
@Injectable()
export class FilesService {
  /** A place for one file, and an address the browser can send it to. */
  async start(_booking: Booking, _file: NewFile): Promise<Upload> {
    throw notFound('file');
  }

  /** The browser says it is done. */
  async finish(_booking: Booking, _id: string): Promise<BookingFile> {
    throw notFound('file');
  }

  async remove(_booking: Booking, _id: string): Promise<void> {
    throw notFound('file');
  }

  /** For staff: a link that opens this one file for a while. */
  async link(_tenant: Tenant, _bookingId: string, _id: string): Promise<FileLink> {
    throw notFound('file');
  }
}
