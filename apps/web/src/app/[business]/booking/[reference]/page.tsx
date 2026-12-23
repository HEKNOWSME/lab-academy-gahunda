import { BOOKING_TRANSITIONS, BookingSchema, canBecome, REFUND_HOURS, type Booking, type BookingStatus } from '@gahunda/contract';
import { formatMoney } from '@gahunda/kit';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { api } from '@/lib/api';
import { getBusiness } from '@/lib/businesses';
import { tokenOf } from '@/lib/my-bookings';
import { dateIn, timeIn, zoneName } from '@/lib/when';
import { BookingFiles } from './booking-files';
import { CancelButton } from './cancel-button';
import { PayDeposit } from './pay-deposit';

export const metadata: Metadata = { title: 'Your booking', robots: { index: false } };

const HEADINGS: Record<BookingStatus, string> = {
  PENDING: 'One step left: the deposit',
  CONFIRMED: 'You are booked',
  ARRIVED: 'You have arrived',
  DONE: 'Thank you for coming',
  NO_SHOW: 'We missed you',
  CANCELLED: 'This booking is cancelled',
};

/** What became of the deposit, in one sentence. */
function depositNews({ status, payment, deposit }: Booking, business: string): string | null {
  if (!deposit) return null;
  const amount = formatMoney(deposit);
  if (payment === 'REFUNDING') return `Your deposit of ${amount} is on its way back to you.`;
  if (payment === 'REFUNDED') return `Your deposit of ${amount} is back on your phone.`;
  if (payment !== 'PAID') return null;
  if (status === 'CANCELLED') return `It was cancelled less than ${REFUND_HOURS} hours before, so ${business} keeps the deposit of ${amount}.`;
  if (status === 'CONFIRMED') return `Your deposit of ${amount} is paid. Cancel at least ${REFUND_HOURS} hours before, and you get it back.`;
  return null;
}

export default function Page(props: PageProps<'/[business]/booking/[reference]'>) {
  return (
    <Suspense fallback={<p role="status">Opening your booking…</p>}>
      <MyBooking {...props} />
    </Suspense>
  );
}

async function MyBooking({ params }: PageProps<'/[business]/booking/[reference]'>) {
  const { business: slug, reference } = await params;
  const [business, token] = await Promise.all([getBusiness(slug), tokenOf(reference)]);
  if (!business) notFound();
  const res = await api(BookingSchema, `/businesses/${slug}/bookings/${encodeURIComponent(reference)}`, { headers: { 'x-manage-token': token ?? '' } });
  if (!res.ok) {
    return (
      <div className="grid gap-3">
        <h1 className="text-2xl font-semibold">This booking does not open here</h1>
        <p className="text-quiet">Open it on the device you booked with, or call {business.name} and say your reference.</p>
        <Link href={`/${slug}`} className="inline-flex min-h-12 items-center font-medium text-brand">
          Make a new booking
        </Link>
      </div>
    );
  }
  const b = res.data;
  const over = BOOKING_TRANSITIONS[b.status].length === 0;
  const news = depositNews(b, business.name);
  return (
    <div className="grid gap-6">
      <h1 className="text-3xl font-semibold text-balance">{HEADINGS[b.status]}</h1>
      {b.expiresAt && b.deposit && (
        <div className="grid gap-4 rounded-2xl border border-brand bg-card p-5">
          <p>
            Pay {formatMoney(b.deposit)} to {business.name} before{' '}
            <strong>
              {timeIn(business.timeZone, b.expiresAt)}, {dateIn(business.timeZone, b.expiresAt)}
            </strong>
            . We keep the time for you until then; after that, others can book it.
          </p>
          {business.payments !== 'off' && (b.payment === null || b.payment === 'STARTED' || b.payment === 'FAILED') && (
            <PayDeposit business={slug} reference={b.reference} amount={formatMoney(b.deposit)} payment={b.payment} />
          )}
        </div>
      )}
      {news && <p className="rounded-2xl border border-line bg-card p-5">{news}</p>}
      <dl className="grid gap-4 rounded-2xl border border-line bg-card p-5 sm:grid-cols-2">
        {[
          ['When', `${dateIn(business.timeZone, b.startsAt)}, ${timeIn(business.timeZone, b.startsAt)} to ${timeIn(business.timeZone, b.endsAt)} (${zoneName(business.timeZone)})`],
          ['Where', business.name],
          ['What', `${b.serviceName} with ${b.resourceName}`],
          ['Price', formatMoney(b.price)],
          ['Reference', b.reference],
        ].map(([term, text]) => (
          <div key={term}>
            <dt className="text-sm text-quiet">{term}</dt>
            <dd className="font-medium">{text}</dd>
          </div>
        ))}
      </dl>
      {business.files && (!over || b.files.length > 0) && <BookingFiles business={slug} reference={b.reference} files={b.files} open={!over} />}
      {canBecome(b.status, 'CANCELLED') && <CancelButton business={slug} reference={b.reference} />}
      {b.status === 'CANCELLED' && (
        <Link href={`/${slug}`} className="inline-flex min-h-12 items-center font-medium text-brand">
          Book another time
        </Link>
      )}
    </div>
  );
}
