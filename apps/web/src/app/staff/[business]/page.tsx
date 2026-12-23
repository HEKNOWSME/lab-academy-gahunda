import { StaffBookingSchema } from '@gahunda/contract';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { signOut } from '@/app/sign-in/actions';
import { api } from '@/lib/api';
import { getBusiness } from '@/lib/businesses';
import { getMe, sessionHeaders } from '@/lib/session';
import { addDays, dayLabel, isDay, timeIn, todayIn } from '@/lib/when';
import { BookingRow } from './booking-row';

export const metadata: Metadata = { title: 'Today', robots: { index: false } };

export default function Page(props: PageProps<'/staff/[business]'>) {
  return (
    <Suspense fallback={<p role="status">Opening the day…</p>}>
      <Day {...props} />
    </Suspense>
  );
}

const PageOfBookings = z.object({ items: z.array(StaffBookingSchema), nextCursor: z.string().nullable() });

async function Day({ params, searchParams }: PageProps<'/staff/[business]'>) {
  const [{ business: slug }, query, me] = await Promise.all([params, searchParams, getMe()]);
  const business = me.businesses.some((b) => b.slug === slug) ? await getBusiness(slug) : null;
  if (!business) notFound();
  const today = await todayIn(business.timeZone);
  const day = isDay(query.day) ? query.day : today;
  const res = await api(PageOfBookings, `/staff/${slug}/bookings?${new URLSearchParams({ day, limit: '100' })}`, { headers: await sessionHeaders() });
  const link = 'inline-flex min-h-12 items-center rounded-xl border border-line px-2.5 font-medium sm:px-4 hover:border-brand';

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-quiet">{business.name}</p>
          <h1 className="text-2xl font-semibold">
            {day === today ? 'Today, ' : ''}
            {dayLabel(day, { weekday: 'long', day: 'numeric', month: 'long' })}
          </h1>
        </div>
        <form action={signOut}>
          <button className="min-h-12 text-sm text-quiet hover:text-ink">Sign out {me.name}</button>
        </form>
      </header>
      <nav aria-label="Days" className="flex flex-wrap gap-2">
        <Link href={{ pathname: `/staff/${slug}`, query: { day: addDays(day, -1) } }} className={link}>
          ← Day before
        </Link>
        {day !== today && (
          <Link href={`/staff/${slug}`} className={link}>
            Today
          </Link>
        )}
        <Link href={{ pathname: `/staff/${slug}`, query: { day: addDays(day, 1) } }} className={link}>
          Day after →
        </Link>
        {business.queue && (
          <Link href={`/staff/${slug}/queue`} className={link}>
            Queue
          </Link>
        )}
      </nav>
      {!res.ok ? (
        <p role="alert">{res.problem.detail ?? res.problem.title}</p>
      ) : res.data.items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-6 text-center text-quiet">No bookings on this day.</p>
      ) : (
        <ul className="grid gap-3">
          {res.data.items.map((b) => (
            <BookingRow key={b.id} business={slug} booking={b} time={`${timeIn(business.timeZone, b.startsAt)} to ${timeIn(business.timeZone, b.endsAt)}`} />
          ))}
        </ul>
      )}
      {res.ok && res.data.nextCursor && <p className="text-quiet">Only the first 100 bookings are shown.</p>}
    </div>
  );
}
