import { BoardSchema, TicketSchema } from '@gahunda/contract';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { api } from '@/lib/api';
import { getBusiness } from '@/lib/businesses';
import { getMe, sessionHeaders } from '@/lib/session';
import { timeIn } from '@/lib/when';
import { FollowQueue } from './follow-queue';
import { CallNext, CloseTicket, WalkInForm } from './queue-forms';

export const metadata: Metadata = { title: 'Queue', robots: { index: false } };

export default function Page(props: PageProps<'/staff/[business]/queue'>) {
  return (
    <Suspense fallback={<p role="status">Opening the queue…</p>}>
      <Queue {...props} />
    </Suspense>
  );
}

async function Queue({ params }: PageProps<'/staff/[business]/queue'>) {
  const [{ business: slug }, me] = await Promise.all([params, getMe()]);
  const business = me.businesses.some((b) => b.slug === slug) ? await getBusiness(slug) : null;
  if (!business?.queue) notFound();
  const [tickets, board] = await Promise.all([api(z.array(TicketSchema), `/staff/${slug}/queue`, { headers: await sessionHeaders() }), api(BoardSchema, `/businesses/${slug}/queue`)]);
  if (!tickets.ok || !board.ok) return <p role="alert">The queue is not available right now. Please try again in a minute.</p>;
  const waiting = tickets.data.filter((t) => t.status === 'WAITING');
  const link = 'inline-flex min-h-12 items-center rounded-xl border border-line px-4 font-medium hover:border-brand';

  return (
    <div className="grid gap-8">
      <header className="grid gap-3">
        <div>
          <p className="text-sm text-quiet">{business.name}</p>
          <h1 className="text-2xl font-semibold">Queue</h1>
        </div>
        <nav aria-label="Pages" className="flex flex-wrap gap-2">
          <Link href={`/staff/${slug}`} className={link}>
            Bookings
          </Link>
          <Link href={`/${slug}/board`} className={link}>
            Waiting-room screen
          </Link>
        </nav>
        <FollowQueue business={slug} initial={board.data} />
      </header>

      <section aria-labelledby="rooms" className="grid gap-3">
        <h2 id="rooms" className="font-semibold">
          Now inside
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {business.resources.map((r) => {
            const inside = tickets.data.find((t) => t.status === 'CALLED' && t.place === r.name);
            return (
              <li key={r.id} className="grid content-start gap-2 rounded-2xl border border-line bg-card p-4">
                <p className="text-sm text-quiet">{r.name}</p>
                {inside ? (
                  <>
                    <p className="text-lg font-semibold">
                      <span className="tabular-nums">{inside.number}</span> · {inside.name}
                    </p>
                    <p className="text-sm text-quiet">{inside.serviceName}</p>
                    <div className="flex flex-wrap gap-2">
                      <CloseTicket business={slug} id={inside.id} status="DONE" label="Finish" />
                      <CloseTicket business={slug} id={inside.id} status="LEFT" label="Did not come" />
                    </div>
                  </>
                ) : (
                  <CallNext business={slug} resourceId={r.id} name={r.name} />
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="waiting" className="grid gap-3">
        <h2 id="waiting" className="font-semibold">
          Waiting ({waiting.length})
        </h2>
        {waiting.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line p-6 text-center text-quiet">Nobody is waiting.</p>
        ) : (
          <ol className="grid gap-2">
            {waiting.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-card px-4 py-3">
                <p className="min-w-0">
                  <span className="font-semibold tabular-nums">{t.number}</span> · <span className="break-words">{t.name}</span>
                  <span className="block text-sm text-quiet">
                    {t.serviceName}
                    {t.bookedFor ? ` · booked for ${timeIn(business.timeZone, t.bookedFor)}` : ' · walk-in'}
                  </span>
                </p>
                <CloseTicket business={slug} id={t.id} status="LEFT" label="Left" />
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="walk-in" className="grid gap-3">
        <h2 id="walk-in" className="font-semibold">
          Somebody without a booking
        </h2>
        <WalkInForm business={slug} services={business.services.map(({ id, name }) => ({ id, name }))} />
      </section>
    </div>
  );
}
