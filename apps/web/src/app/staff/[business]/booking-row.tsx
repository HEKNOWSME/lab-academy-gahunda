'use client';

import { BOOKING_TRANSITIONS, type BookingStatus, type StaffBooking } from '@gahunda/contract';
import { useOptimistic, useState, useTransition } from 'react';
import { setStatus } from './actions';

const LABELS: Record<BookingStatus, string> = { PENDING: 'Waiting for deposit', CONFIRMED: 'Expected', ARRIVED: 'Here', DONE: 'Done', NO_SHOW: 'Did not come', CANCELLED: 'Cancelled' };
const ACTIONS: Partial<Record<BookingStatus, string>> = { CONFIRMED: 'Deposit received', ARRIVED: 'Arrived', DONE: 'Finish', NO_SHOW: 'Did not come', CANCELLED: 'Cancel' };

const DEPOSIT: Partial<Record<NonNullable<StaffBooking['payment']>, string>> = { STARTED: 'Paying now', PAID: 'Deposit paid', REFUNDING: 'Deposit going back', REFUNDED: 'Deposit returned' };

/** The buttons come from the shared state machine, so the screen never offers what the API would refuse. */
export function BookingRow({ business, booking, time }: { business: string; booking: StaffBooking; time: string }) {
  const [pending, start] = useTransition();
  // Shown at once; when the action ends, what the server says takes its place, whichever way it went.
  const [status, show] = useOptimistic(booking.status);
  const [error, setError] = useState<string>();
  const move = (to: BookingStatus) =>
    start(async () => {
      show(to);
      setError((await setStatus(business, booking.id, to)).error);
    });

  return (
    <li className="grid gap-2 rounded-2xl border border-line bg-card p-4" aria-busy={pending}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-semibold tabular-nums">{time}</span>
        <span className={`text-sm ${status === 'CONFIRMED' || status === 'ARRIVED' ? 'font-medium text-brand' : 'text-quiet'}`}>{LABELS[status]}</span>
      </p>
      <p>
        <span className="font-medium">{booking.customerName}</span>{' '}
        <a href={`tel:${booking.customerPhone}`} className="inline-flex min-h-11 items-center text-brand">
          {booking.customerPhone}
        </a>
      </p>
      <p className="text-sm text-quiet">
        {booking.serviceName} · {booking.resourceName} · {booking.reference}
        {booking.payment && DEPOSIT[booking.payment] && ` · ${DEPOSIT[booking.payment]}`}
      </p>
      {booking.note && <p className="text-sm break-words whitespace-pre-line">{booking.note}</p>}
      {booking.files.length > 0 && (
        <ul className="flex flex-wrap gap-x-4">
          {booking.files.map((f) => (
            <li key={f.id} className="min-w-0">
              <a href={`/staff/${business}/files/${booking.id}/${f.id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-medium break-all text-brand">
                {f.name}
              </a>
            </li>
          ))}
        </ul>
      )}
      {BOOKING_TRANSITIONS[status].length > 0 && (
        <div className="flex flex-wrap gap-2">
          {BOOKING_TRANSITIONS[status].map((to) => (
            <button key={to} type="button" disabled={pending} onClick={() => move(to)} className="min-h-11 rounded-xl border border-line px-4 text-sm font-medium hover:border-brand disabled:opacity-60">
              {ACTIONS[to]}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      )}
    </li>
  );
}
