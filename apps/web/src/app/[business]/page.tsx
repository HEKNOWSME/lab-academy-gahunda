import { formatMoney } from '@gahunda/kit';
import { BOOKING_DAYS, type Business, type Service } from '@gahunda/contract';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getAvailability, getBusiness } from '@/lib/businesses';
import { addDays, dayLabel, duration, isDay, timeIn, todayIn, zoneName } from '@/lib/when';
import { BookingForm } from './booking-form';
import { Receptionist } from './receptionist';

export async function generateMetadata({ params }: PageProps<'/[business]'>): Promise<Metadata> {
  const business = await getBusiness((await params).business);
  return business ? { title: business.name, description: business.about } : { title: 'Not found' };
}

export default function Page(props: PageProps<'/[business]'>) {
  return (
    <Suspense fallback={<p role="status">Opening…</p>}>
      <BusinessPage {...props} />
    </Suspense>
  );
}

async function BusinessPage({ params, searchParams }: PageProps<'/[business]'>) {
  const [{ business: slug }, query] = await Promise.all([params, searchParams]);
  const business = await getBusiness(slug);
  if (!business) notFound();
  const service = business.services.find((s) => s.id === query.service) ?? business.services[0];
  const today = await todayIn(business.timeZone);
  const days = Array.from({ length: BOOKING_DAYS }, (_, i) => addDays(today, i));
  const day = isDay(query.day) && days.includes(query.day) ? query.day : today;
  // From an offer of the receptionist, or of somebody's own agent.
  const time = typeof query.time === 'string' && /^\d{2}:\d{2}$/.test(query.time) ? query.time : undefined;
  const href = (next: { service?: string; day?: string }) => ({ pathname: `/${slug}`, query: { service: next.service ?? service?.id, day: next.day ?? day } }) as const;

  return (
    <div className="grid gap-8">
      <header className="grid gap-1">
        <h1 className="text-3xl font-semibold text-balance">{business.name}</h1>
        <p className="text-quiet">{business.about}</p>
        {business.queue && (
          <Link href={`/${slug}/board`} className="inline-flex min-h-12 items-center justify-self-start font-medium text-brand">
            See the waiting room now
          </Link>
        )}
      </header>

      {business.assistant && (
        <Receptionist
          business={slug}
          examples={[
            { lang: 'en', text: `${business.services[0]?.name ?? 'Something'} tomorrow morning` },
            { lang: 'fr', text: 'Quels sont vos prix ?' },
            { lang: 'rw', text: 'Mufungura ryari?' },
          ]}
        />
      )}

      <section aria-labelledby="service" className="grid gap-3">
        <h2 id="service" className="font-semibold">
          1. What would you like?
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {business.services.map((s) => (
            <li key={s.id}>
              <Link
                href={href({ service: s.id })}
                scroll={false}
                aria-current={s.id === service?.id ? 'true' : undefined}
                className="grid rounded-xl border border-line bg-card px-4 py-3 hover:border-brand aria-[current]:border-brand aria-[current]:ring-1 aria-[current]:ring-brand"
              >
                <span className="font-medium">{s.name}</span>
                <span className="text-sm text-quiet">
                  {duration(s.minutes)} · {formatMoney(s.price)}
                  {s.deposit && ` · deposit ${formatMoney(s.deposit)}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {service && (
        <>
          <section aria-labelledby="day" className="grid min-w-0 gap-3">
            <h2 id="day" className="font-semibold">
              2. Which day?
            </h2>
            <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1">
              {days.map((d) => (
                <li key={d}>
                  <Link
                    href={href({ day: d })}
                    scroll={false}
                    aria-current={d === day ? 'date' : undefined}
                    aria-label={dayLabel(d, { weekday: 'long', day: 'numeric', month: 'long' })}
                    className="grid min-h-14 min-w-14 content-center justify-items-center rounded-xl border border-line bg-card px-2 hover:border-brand aria-[current]:border-brand aria-[current]:bg-brand aria-[current]:text-on-brand"
                  >
                    <span className="text-xs">{dayLabel(d, { weekday: 'short' })}</span>
                    <span className="font-semibold">{dayLabel(d, { day: 'numeric' })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="time" className="grid gap-3">
            <h2 id="time" className="scroll-mt-4 font-semibold">
              3. What time, and who is coming?
            </h2>
            {/* Its own hole: the page is there at once, and a new day only waits for its times. As tall as the screen, so that a link to #time can scroll there before they come. */}
            <Suspense key={`${service.id} ${day} ${time}`} fallback={<p role="status" className="min-h-dvh">Looking for free times…</p>}>
              <Times business={business} service={service} day={day} lastDay={days[days.length - 1] ?? day} time={time} />
            </Suspense>
          </section>
        </>
      )}
    </div>
  );
}

async function Times({ business, service, day, lastDay, time }: { business: Business; service: Service; day: string; lastDay: string; time?: string }) {
  const res = await getAvailability(business.slug, service.id, day);
  if (!res.ok) return <p role="alert">{res.problem.detail ?? res.problem.title}</p>;
  const { slots } = res.data;
  if (!slots.length) {
    const next = addDays(day, 1);
    return (
      <div className="grid justify-items-start gap-3 rounded-2xl border border-dashed border-line p-5">
        <p className="text-quiet">Nothing is free on {dayLabel(day, { weekday: 'long', day: 'numeric', month: 'long' })}.</p>
        {day < lastDay && (
          <Link
            href={{ pathname: `/${business.slug}`, query: { service: service.id, day: next } }}
            scroll={false}
            className="inline-flex min-h-12 items-center rounded-xl border border-line px-4 font-medium hover:border-brand"
          >
            See {dayLabel(next, { weekday: 'long', day: 'numeric', month: 'long' })}
          </Link>
        )}
      </div>
    );
  }
  const labelled = slots.map((s) => ({ startsAt: s.startsAt, label: timeIn(business.timeZone, s.startsAt) }));
  const offered = labelled.find((s) => s.label === time);
  return (
    <>
      {time && !offered && (
        <p role="status" className="rounded-xl border border-line bg-card px-4 py-3">
          {time} is not free any more. Please choose another time.
        </p>
      )}
      <BookingForm
        business={business.slug}
        service={service.id}
        zone={zoneName(business.timeZone)}
        slots={labelled}
        chosen={offered?.startsAt}
        // One per form shown: pressing the button twice, or a retry on a bad connection, books once.
        idempotencyKey={crypto.randomUUID()}
      />
    </>
  );
}
