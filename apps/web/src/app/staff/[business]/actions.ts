'use server';

import { StaffBookingSchema, type BookingStatus } from '@gahunda/contract';
import { api } from '@/lib/api';
import { sessionHeaders } from '@/lib/session';

export async function setStatus(business: string, id: string, status: BookingStatus): Promise<{ error?: string }> {
  const res = await api(StaffBookingSchema, `/staff/${business}/bookings/${id}`, { method: 'PATCH', body: { status }, headers: await sessionHeaders() });
  return res.ok ? {} : { error: res.problem.detail ?? res.problem.title };
}
