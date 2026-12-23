'use server';

import { BookingFileSchema, NewFileSchema, SlugSchema, UploadSchema, type NewFile, type Problem, type Upload } from '@gahunda/contract';
import { refresh } from 'next/cache';
import { z } from 'zod';
import { api } from '@/lib/api';
import { tokenOf } from '@/lib/my-bookings';
import { visitorHeaders } from '@/lib/visitor';

export interface Where {
  business: string;
  reference: string;
}
/** Whatever a browser posts here goes into an address of the API, so its shape is checked first. */
const WhereSchema = z.object({ business: SlugSchema, reference: z.string().regex(/^[2-9A-Z]{6}$/) });
const say = (p: Problem) => p.errors?.[0]?.message ?? p.detail ?? p.title;

async function call(where: Where) {
  const { business, reference } = WhereSchema.parse(where);
  return { path: `/businesses/${business}/bookings/${reference}/files`, headers: { 'x-manage-token': (await tokenOf(reference)) ?? '', ...(await visitorHeaders()) } };
}

export async function startUpload(where: Where, file: NewFile): Promise<{ upload?: Upload; error?: string }> {
  const { path, headers } = await call(where);
  const res = await api(UploadSchema, path, { method: 'POST', body: NewFileSchema.parse(file), headers });
  return res.ok ? { upload: res.data } : { error: say(res.problem) };
}

export async function finishUpload(where: Where, id: string): Promise<{ error?: string }> {
  const { path, headers } = await call(where);
  const res = await api(BookingFileSchema, `${path}/${z.uuid().parse(id)}/done`, { method: 'POST', headers });
  refresh();
  return res.ok ? {} : { error: say(res.problem) };
}

export async function removeFile(where: Where, id: string): Promise<{ error?: string }> {
  const { path, headers } = await call(where);
  const res = await api(z.undefined(), `${path}/${z.uuid().parse(id)}`, { method: 'DELETE', headers });
  refresh();
  // Already gone is what they wanted.
  return res.ok || res.problem.code === 'NOT_FOUND' ? {} : { error: say(res.problem) };
}
