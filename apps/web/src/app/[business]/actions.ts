'use server';

import { BookingCreatedSchema, BookingSchema, RateAnswerSchema, SlugSchema, type Problem, type RateAnswer } from '@gahunda/contract';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { api } from '@/lib/api';
import { rememberBooking, tokenOf } from '@/lib/my-bookings';
import { visitorHeaders } from '@/lib/visitor';

export interface BookState {
  problem?: Problem;
}

/** A Server Action is a public address: anyone can post anything to it. The API checks every field again. */
const FormSchema = z.object({
  business: SlugSchema,
  key: z.string(),
  serviceId: z.string(),
  startsAt: z.string().optional(),
  customerName: z.string(),
  customerPhone: z.string(),
  customerEmail: z.string(),
  note: z.string(),
});

const unreadable: Problem = { type: 'about:blank', title: 'The form could not be read', status: 400, code: 'VALIDATION', detail: 'Reload the page and try again.' };

export async function book(_: BookState, form: FormData): Promise<BookState> {
  const parsed = FormSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { problem: unreadable };
  const { business, key, ...body } = parsed.data;
  if (!body.startsAt) return { problem: { ...unreadable, title: 'Choose a time', detail: 'Then press Book again.' } };
  const res = await api(BookingCreatedSchema, `/businesses/${business}/bookings`, { method: 'POST', body, headers: { 'idempotency-key': key, ...(await visitorHeaders()) } });
  if (!res.ok) {
    // Someone was faster: draw the page again, so the time disappears from the list.
    if (res.problem.code === 'SLOT_TAKEN' || res.problem.code === 'SLOT_UNAVAILABLE') refresh();
    return { problem: res.problem };
  }
  await rememberBooking(res.data.reference, res.data.manageToken);
  redirect(`/${business}/booking/${res.data.reference}`);
}

/** Asks the customer's phone. The answer is not known yet when this ends: the page looks again until it is. */
export async function pay(_: BookState, form: FormData): Promise<BookState> {
  const parsed = z.object({ business: SlugSchema, reference: z.string().regex(/^[2-9A-Z]{6}$/), phone: z.string() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { problem: unreadable };
  const { business, reference, phone } = parsed.data;
  const res = await api(BookingSchema, `/businesses/${business}/bookings/${reference}/payment`, { method: 'POST', body: { phone }, headers: { 'x-manage-token': (await tokenOf(reference)) ?? '', ...(await visitorHeaders()) } });
  // Also after "no": the half hour may be over, and the page should say so.
  refresh();
  return res.ok ? {} : { problem: res.problem };
}

export async function cancel(_: BookState, form: FormData): Promise<BookState> {
  const parsed = z.object({ business: SlugSchema, reference: z.string().regex(/^[2-9A-Z]{6}$/) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { problem: unreadable };
  const { business, reference } = parsed.data;
  const res = await api(BookingSchema, `/businesses/${business}/bookings/${reference}/cancel`, { method: 'POST', headers: { 'x-manage-token': (await tokenOf(reference)) ?? '' } });
  refresh();
  return res.ok ? {} : { problem: res.problem };
}

/** Nothing to show when this fails: the visitor has done us a favour, and is not to be bothered with it. */
export async function rateAnswer(business: string, answer: string, rating: RateAnswer): Promise<void> {
  await api(z.undefined(), `/businesses/${SlugSchema.parse(business)}/assistant/answers/${z.uuid().parse(answer)}/rating`, { method: 'POST', body: RateAnswerSchema.parse(rating), headers: await visitorHeaders() });
}
