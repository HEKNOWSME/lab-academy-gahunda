import { randomUUID } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BOOKING_TRANSITIONS, FILE_TYPES, MAX_FILES, type BookingFile, type FileLink, type NewFile, type Upload } from '@gahunda/contract';
import { detectContentType, StorageDisk, StorageFileNotFoundError } from '@nestjs/storage';
import type { Tenant } from '../auth/access.js';
import { Clock } from '../common/clock.js';
import { notFound, ProblemException } from '../common/problem.js';
import { filesMode, type Env } from '../config/env.js';
import type { Booking, BookingFile as FileRow } from '../generated/prisma/client.js';
import { JobsService } from '../jobs/jobs.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** A referral letter says a lot about a person: it is kept for as long as it is useful, and no longer. */
const KEEP_DAYS = 30;
const refused = (why: string) => new ProblemException(422, 'FILE_REFUSED', why);
const isImage = (type: string) => type.startsWith('image/');

/**
 * Files go from the browser straight to storage and never through this server. So nothing they say is believed until the
 * bytes are there: until then a file has no `key`, and nobody sees it.
 */
@Injectable()
export class FilesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly disk: StorageDisk,
    private readonly jobs: JobsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit(): void {
    this.jobs.register(['FILE_SWEEP'], (job) => this.sweep(job.businessId, job.subjectId));
    this.jobs.register(['FILE_EXPIRE'], (job) => this.erase(job.businessId, job.subjectId));
  }

  /** The address an upload goes to. Whoever has the link can write to it until it expires, also after we looked. */
  private readonly incoming = (businessId: string, id: string) => `incoming/${businessId}/${id}`;

  async start({ id: bookingId, businessId }: Booking, { name, type, size }: NewFile): Promise<Upload> {
    if (filesMode(this.config) === 'off') throw notFound('file');
    const id = randomUUID();
    await this.prisma.forTenant(businessId, async (tx) => {
      // Files of one booking take turns here, or six at once would each count five.
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR NO KEY UPDATE`;
      const booking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, select: { status: true, _count: { select: { files: true } } } });
      if (!BOOKING_TRANSITIONS[booking.status].length) throw refused('This booking is over');
      if (booking._count.files >= MAX_FILES) throw refused(`A booking can have ${MAX_FILES} files: remove one first`);
      await tx.bookingFile.create({ data: { id, businessId, bookingId, name, type, size } });
      await this.jobs.add(tx, { kind: 'FILE_SWEEP', businessId, bookingId, subjectId: id, runAt: new Date(this.clock.now().getTime() + 3_600_000) });
    });
    // Signed for this type and this many bytes: storage refuses anything else.
    const { url, headers } = await this.disk.signedUpload(this.incoming(businessId, id), { contentType: type, contentLength: size, expiresIn: '10m' });
    return { id, url, headers };
  }

  /** The browser says it is done. We look for ourselves. */
  async finish(booking: Booking, id: string): Promise<BookingFile> {
    const { businessId } = booking;
    const file = await this.find(booking, id);
    if (file.key) return toFile(file);
    // First out of reach of the upload link, then checked: the other way round, the bytes could be changed in between.
    const key = `files/${businessId}/${randomUUID()}`;
    try {
      await this.disk.move(this.incoming(businessId, id), key);
    } catch (error) {
      if (!(error instanceof StorageFileNotFoundError)) throw error;
      // Pressed twice: the other request took it.
      const now = await this.find(booking, id);
      if (now.key) return toFile(now);
      throw refused('The file has not arrived: send it again');
    }
    const type = await this.whatIsIt(key);
    // A PNG called .jpg is common and harmless. A PDF that says it is a photo is neither.
    if (!type || isImage(type) !== isImage(file.type)) {
      await this.disk.delete(key);
      await this.erase(businessId, id);
      throw refused('This is not a photo (JPEG, PNG or WebP) or a PDF, whatever its name says');
    }
    const kept = await this.prisma.forTenant(businessId, async (tx) => {
      const { count } = await tx.bookingFile.updateMany({ where: { id, businessId, key: null }, data: { key, type } });
      if (count) await this.jobs.add(tx, { kind: 'FILE_EXPIRE', businessId, bookingId: booking.id, subjectId: id, runAt: new Date(booking.endsAt.getTime() + KEEP_DAYS * 86_400_000) });
      return count;
    });
    // Removed, or finished by another request, while we looked.
    if (!kept) await this.disk.delete(key);
    return toFile(await this.find(booking, id));
  }

  /** From the first bytes. The type a browser sends is a guess from the name, and a script sends what it likes. */
  private async whatIsIt(key: string): Promise<BookingFile['type'] | undefined> {
    const { body } = await this.disk.get(key, { range: { start: 0, end: 15 } });
    const found = detectContentType(await buffer(body));
    return FILE_TYPES.find((t) => t === found);
  }

  async remove(booking: Booking, id: string): Promise<void> {
    await this.find(booking, id);
    await this.erase(booking.businessId, id);
  }

  /** For staff: a link that opens this one file for five minutes. */
  async link({ businessId }: Tenant, bookingId: string, id: string): Promise<FileLink> {
    const file = await this.find({ id: bookingId, businessId }, id);
    if (!file.key) throw notFound('file');
    return { url: await this.disk.signedUrl(file.key, { expiresIn: '5m', filename: file.name, disposition: 'inline' }) };
  }

  private async find({ id: bookingId, businessId }: { id: string; businessId: string }, id: string): Promise<FileRow> {
    const file = await this.prisma.forTenant(businessId, (tx) => tx.bookingFile.findFirst({ where: { id, businessId, bookingId } }));
    if (!file) throw notFound('file');
    return file;
  }

  /** An hour later the link is dead: what still lies there was never finished, or sent again after we had looked. */
  private async sweep(businessId: string, id: string): Promise<void> {
    await this.disk.delete(this.incoming(businessId, id));
    await this.prisma.forTenant(businessId, (tx) => tx.bookingFile.deleteMany({ where: { id, businessId, key: null } }));
  }

  /** The bytes first: if that fails, the row still knows where they are, and it can be done again. */
  private async erase(businessId: string, id: string): Promise<void> {
    const file = await this.prisma.forTenant(businessId, (tx) => tx.bookingFile.findFirst({ where: { id, businessId } }));
    if (!file) return;
    if (file.key) await this.disk.delete(file.key);
    await this.prisma.forTenant(businessId, (tx) => tx.bookingFile.deleteMany({ where: { id, businessId } }));
  }
}

const toFile = ({ id, name, type, size }: FileRow): BookingFile => ({ id, name, type: type as BookingFile['type'], size });
