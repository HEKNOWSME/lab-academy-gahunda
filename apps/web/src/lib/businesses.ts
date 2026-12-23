import 'server-only';
import { AvailabilitySchema, BusinessSchema, BusinessSummarySchema, type Business } from '@gahunda/contract';
import { z } from 'zod';
import { api } from './api';

/** Prototype: asks the API at every visit. Lab 7 decides what may be remembered, and for how long. */
export async function getBusiness(slug: string): Promise<Business | null> {
  const res = await api(BusinessSchema, `/businesses/${encodeURIComponent(slug)}`);
  if (!res.ok && res.problem.status >= 500) throw new Error(res.problem.title);
  return res.ok ? res.data : null;
}

export async function getBusinesses() {
  const res = await api(z.array(BusinessSummarySchema), '/businesses');
  return res.ok ? res.data : [];
}

export const getAvailability = (slug: string, service: string, day: string) =>
  api(AvailabilitySchema, `/businesses/${encodeURIComponent(slug)}/availability?${new URLSearchParams({ service, day })}`);
