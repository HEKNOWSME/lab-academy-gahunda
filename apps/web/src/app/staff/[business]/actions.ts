'use server';

import { SlugSchema, StaffBookingSchema, UpdateBookingSchema, type BookingStatus } from '@gahunda/contract';
import { refresh } from 'next/cache';
import { z } from 'zod';
import { api } from '@/lib/api';
import { sessionHeaders } from '@/lib/session';

export async function setStatus(business: string, id: string, status: BookingStatus): Promise<{ error?: string }> {
  // The types above are promises of our own code; the arguments come from the network.
  const parsed = z.object({ business: SlugSchema, id: z.uuid(), body: UpdateBookingSchema }).safeParse({ business, id, body: { status } });
  if (!parsed.success) return { error: 'That did not work. Reload the page.' };
  const res = await api(StaffBookingSchema, `/staff/${parsed.data.business}/bookings/${parsed.data.id}`, { method: 'PATCH', body: parsed.data.body, headers: await sessionHeaders() });
  refresh();
  return res.ok ? {} : { error: res.problem.detail ?? res.problem.title };
}
