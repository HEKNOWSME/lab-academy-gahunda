import { randomUUID } from 'node:crypto';
import type { Booking, Business, Upload } from '@gahunda/contract';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { JobsService } from '../src/jobs/jobs.service.js';
import { createTestApp, MONDAY, type TestApp } from './app.js';

let t: TestApp;
let jobs: JobsService;
let clinic: Business;
beforeAll(async () => {
  t = await createTestApp();
  jobs = t.app.get(JobsService);
});
afterAll(() => t.close());
beforeEach(async () => {
  t.at(MONDAY);
  await t.reset();
  clinic = await t.business('ineza-clinic');
});

const PDF = Buffer.from('%PDF-1.7\nA referral letter for Aline\n%%EOF\n');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const HTML = Buffer.from('<script>alert(1)</script>');
type Mine = { reference: string; manageToken: string };

async function book(hour = 10): Promise<Mine> {
  const res = await t.call('POST', '/businesses/ineza-clinic/bookings', {
    headers: { 'idempotency-key': randomUUID() },
    body: { customerName: 'Aline', customerPhone: '+250788123456', serviceId: clinic.services[0]!.id, startsAt: `2027-01-07T${hour}:00:00+02:00` },
  });
  expect(res.status).toBe(201);
  return res.body;
}
const on = <T = any>(b: Mine, method: string, path = '', body?: object) => t.call<T>(method, `/businesses/ineza-clinic/bookings/${b.reference}${path}`, { headers: { 'x-manage-token': b.manageToken }, body });
const start = (b: Mine, bytes: Buffer, over: object = {}) => on<Upload>(b, 'POST', '/files', { name: 'letter.pdf', type: 'application/pdf', size: bytes.length, ...over });
/** What the browser does: straight to storage, without any of our cookies or tokens. */
const send = (upload: Upload, bytes: Buffer, headers: Record<string, string> = {}) => fetch(upload.url.replace('http://files.test', t.url), { method: 'PUT', body: new Uint8Array(bytes), headers: { ...upload.headers, ...headers } });
const finish = (b: Mine, id: string) => on(b, 'POST', `/files/${id}/done`);
const files = async (b: Mine) => (await on<Booking>(b, 'GET')).body.files;
async function add(b: Mine, bytes = PDF, over: object = {}) {
  const { body } = await start(b, bytes, over);
  expect((await send(body, bytes)).status).toBe(200);
  return { upload: body, done: await finish(b, body.id) };
}
const bookingId = async (b: Mine) => (await t.prisma.booking.findFirstOrThrow({ where: { reference: b.reference } })).id;

describe('sending a file', { tags: ['lab19'] }, () => {
  it('goes straight to storage, and shows only after we looked at it', async () => {
    const booking = await book();
    const { status, body } = await start(booking, PDF);
    expect(status).toBe(201);
    await send(body, PDF);
    expect(await files(booking)).toEqual([]);
    const done = await finish(booking, body.id);
    expect(done).toMatchObject({ status: 200, body: { id: body.id, name: 'letter.pdf', type: 'application/pdf', size: PDF.length } });
    expect(await files(booking)).toEqual([done.body]);
    // Out of reach of the link it came through.
    expect(t.disk.keys()).toEqual([expect.stringMatching(/^files\//)]);
  });

  it('refuses what is not a photo or a PDF, whatever it is called, and keeps nothing of it', async () => {
    const booking = await book();
    for (const [bytes, over] of [
      [HTML, { name: 'scan.png', type: 'image/png' }],
      [PDF, { name: 'photo.jpg', type: 'image/jpeg' }],
    ] as const) {
      const { done } = await add(booking, bytes, over);
      expect(done).toMatchObject({ status: 422, body: { code: 'FILE_REFUSED' } });
    }
    expect(await files(booking)).toEqual([]);
    expect(t.disk.keys()).toEqual([]);
    expect(await t.prisma.bookingFile.count()).toBe(0);
  });

  it('takes a PNG that is called .jpg, and remembers what it really is', async () => {
    const { done } = await add(await book(), PNG, { name: 'braids.jpg', type: 'image/jpeg' });
    expect(done.body).toMatchObject({ name: 'braids.jpg', type: 'image/png' });
  });

  it('names the mistake before anything is sent', async () => {
    const booking = await book();
    const message = async (over: object) => (await start(booking, PDF, over)).body as unknown as { errors: { path: string; message: string }[] };
    expect((await message({ size: 10 * 1024 * 1024 + 1 })).errors).toEqual([{ path: 'size', message: 'Choose a file of at most 10 MB' }]);
    expect((await message({ type: 'image/svg+xml' })).errors).toEqual([{ path: 'type', message: 'Choose a photo (JPEG, PNG or WebP) or a PDF' }]);
    expect((await message({ name: ' / ' })).errors).toEqual([{ path: 'name', message: 'The file needs a name' }]);
    // The character that shows "exe.gpj" as "jpg.exe", and a way out of the folder.
    const { done } = await add(booking, PDF, { name: '../../let\u202eter.pdf' });
    expect(done.body.name).toBe('....letter.pdf');
  });

  it('holds storage to what was announced: the type, the size, ten minutes', async () => {
    const booking = await book();
    const { body } = await start(booking, PDF);
    expect((await send(body, Buffer.concat([PDF, PDF]))).status).toBe(403);
    expect((await send(body, PDF, { 'content-type': 'text/html' })).status).toBe(403);
    expect((await send({ ...body, url: body.url.replace(body.id, randomUUID()) }, PDF)).status).toBe(403);
    expect(t.disk.keys()).toEqual([]);
    expect(await finish(booking, body.id)).toMatchObject({ status: 422, body: { detail: 'The file has not arrived: send it again' } });
    // It was not lost: the same address still works.
    expect((await send(body, PDF)).status).toBe(200);
    expect((await finish(booking, body.id)).status).toBe(200);
  });

  it('cannot be changed after it was checked, although the link still works', async () => {
    const booking = await book();
    const { upload, done } = await add(booking);
    const evil = Buffer.alloc(PDF.length, '<');
    expect((await send(upload, evil)).status).toBe(200);
    expect((await finish(booking, upload.id)).body).toEqual(done.body);
    const [kept] = t.disk.keys().filter((k) => k.startsWith('files/'));
    expect(await t.disk.getBuffer(kept!)).toEqual(PDF);
    expect(await files(booking)).toHaveLength(1);
  });

  it('is finished once when the browser says so five times', async () => {
    const booking = await book();
    const { body } = await start(booking, PDF);
    await send(body, PDF);
    const all = await Promise.all(Array.from({ length: 5 }, () => finish(booking, body.id)));
    // One that asks while another is still looking is told to try again; nobody gets a 500.
    expect(all.every((r) => r.status === 200 || r.status === 422)).toBe(true);
    expect(all.some((r) => r.status === 200)).toBe(true);
    expect(await files(booking)).toHaveLength(1);
    expect(t.disk.keys()).toHaveLength(1);
  });

  it('stops at five for a booking, also when they come together', async () => {
    const booking = await book();
    const all = await Promise.all(Array.from({ length: 8 }, () => start(booking, PDF)));
    expect(all.map((r) => r.status).sort()).toEqual([201, 201, 201, 201, 201, 422, 422, 422]);
  });
});

describe('who sees it', { tags: ['lab19'] }, () => {
  it('staff of the business, through a link that ends after five minutes', async () => {
    const booking = await book();
    const { upload } = await add(booking, PDF, { name: 'Lettre d’Aline.pdf' });
    const path = `/staff/ineza-clinic/bookings/${await bookingId(booking)}/files/${upload.id}`;
    const { body } = await t.call('GET', path, { headers: await t.signIn('grace@ineza.example') });
    const url = body.url.replace('http://files.test', t.url);
    const res = await fetch(url);
    expect(Buffer.from(await res.arrayBuffer())).toEqual(PDF);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-disposition')).toContain('inline');
    expect(res.headers.get('cache-control')).toBe('private');
    expect(Number(new URL(url).searchParams.get('expires')) * 1000 - Date.now()).toBeLessThanOrEqual(5 * 60_000);
    // The link opens this file and no other, and cannot be used to write.
    expect((await fetch(url.replace(/key=[^&]+/, 'key=files%2Fother'))).status).toBe(403);
    expect((await fetch(url, { method: 'PUT', body: 'x' })).status).toBe(403);
  });

  it('nobody else: not the staff next door, not a stranger with the id, not the owner of another booking', async () => {
    const booking = await book();
    const { upload } = await add(booking);
    const id = await bookingId(booking);
    const next = await t.signIn('patrick@remera.example');
    expect((await t.call('GET', `/staff/ineza-clinic/bookings/${id}/files/${upload.id}`, { headers: next })).status).toBe(403);
    expect((await t.call('GET', `/staff/remera-five/bookings/${id}/files/${upload.id}`, { headers: next })).status).toBe(404);
    expect((await t.call('GET', `/staff/ineza-clinic/bookings/${id}/files/${upload.id}`)).status).toBe(401);
    expect((await on({ ...booking, manageToken: 'x'.repeat(43) }, 'DELETE', `/files/${upload.id}`)).status).toBe(404);
    // Another customer of the same clinic, with a token that is right for their own booking.
    const other = await book(14);
    expect((await on(other, 'DELETE', `/files/${upload.id}`)).status).toBe(404);
    expect((await finish(other, upload.id)).status).toBe(404);
    expect((await t.call('GET', `/staff/ineza-clinic/bookings/${await bookingId(other)}/files/${upload.id}`, { headers: await t.signIn('grace@ineza.example') })).status).toBe(404);
    expect(await files(booking)).toHaveLength(1);
    const [mine] = t.disk.keys();
    expect((await t.call('GET', `/files?key=${encodeURIComponent(mine!)}`)).status).toBe(403);
  });

  it('lets only pages of the web app send files', async () => {
    const res = await fetch(`${t.url}/files`, { method: 'OPTIONS', headers: { origin: 'http://web.test', 'access-control-request-method': 'PUT' } });
    expect([res.status, res.headers.get('access-control-allow-origin'), res.headers.get('access-control-allow-methods')]).toEqual([204, 'http://web.test', 'PUT']);
    const { body } = await start(await book(), PDF);
    expect((await send(body, PDF, { origin: 'http://evil.test' })).status).toBe(403);
  });
});

describe('how long it is kept', () => {
  it('until the customer takes it back', { tags: ['lab19'] }, async () => {
    const booking = await book();
    const { upload } = await add(booking);
    expect((await on(booking, 'DELETE', `/files/${upload.id}`)).status).toBe(204);
    expect(await files(booking)).toEqual([]);
    expect(t.disk.keys()).toEqual([]);
    expect((await on(booking, 'DELETE', `/files/${upload.id}`)).status).toBe(404);
  });

  it('or thirty days after the visit', { tags: ['lab20'] }, async () => {
    const booking = await book();
    await add(booking);
    t.at('2027-02-05T10:00:00+02:00');
    await jobs.runDue();
    expect(await files(booking)).toHaveLength(1);
    t.at('2027-02-06T12:00:00+02:00');
    await jobs.runDue();
    expect(await files(booking)).toEqual([]);
    expect(t.disk.keys()).toEqual([]);
  });

  it('or one hour, when it came after the check through the same link', { tags: ['lab20'] }, async () => {
    const booking = await book();
    const { upload } = await add(booking);
    await send(upload, Buffer.alloc(PDF.length, '<'));
    expect(t.disk.keys()).toHaveLength(2);
    t.at(MONDAY.getTime() + 3_600_000);
    await jobs.runDue();
    expect(t.disk.keys()).toEqual([expect.stringMatching(/^files\//)]);
    expect(await files(booking)).toHaveLength(1);
  });

  it('or one hour when it was never finished', { tags: ['lab20'] }, async () => {
    const booking = await book();
    const { body } = await start(booking, PDF);
    await send(body, PDF);
    t.at(MONDAY.getTime() + 3_600_000);
    await jobs.runDue();
    expect(t.disk.keys()).toEqual([]);
    expect(await t.prisma.bookingFile.count()).toBe(0);
  });

  it('takes no files for a visit that is over', { tags: ['lab19'] }, async () => {
    const booking = await book();
    await on(booking, 'POST', '/cancel');
    expect(await start(booking, PDF)).toMatchObject({ status: 422, body: { detail: 'This booking is over' } });
  });
});
