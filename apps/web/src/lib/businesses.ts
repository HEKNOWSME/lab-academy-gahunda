import 'server-only';
import { AvailabilitySchema, BusinessSchema, BusinessSummarySchema, type Business } from '@gahunda/contract';
import { cacheLife, cacheTag } from 'next/cache';
import { z } from 'zod';
import { api } from './api';

/** Cached: names, services and prices change rarely. An edit calls `updateTag` with the same tag. */
export async function getBusiness(slug: string): Promise<Business | null> {
  'use cache';
  cacheTag(`business:${slug}`);
  const res = await api(BusinessSchema, `/businesses/${encodeURIComponent(slug)}`);
  // A failure must not stay for an hour.
  if (res.ok) cacheLife('hours');
  else cacheLife('seconds');
  if (!res.ok && res.problem.status >= 500) throw new Error(res.problem.title);
  return res.ok ? res.data : null;
}

export async function getBusinesses() {
  'use cache';
  cacheTag('businesses');
  const res = await api(z.array(BusinessSummarySchema), '/businesses');
  if (res.ok) cacheLife('hours');
  else cacheLife('seconds');
  return res.ok ? res.data : [];
}

/** Never cached: a free slot is only true now. */
export const getAvailability = (slug: string, service: string, day: string) =>
  api(AvailabilitySchema, `/businesses/${encodeURIComponent(slug)}/availability?${new URLSearchParams({ service, day })}`);
