'use client';

import { useActionState, useState } from 'react';
import { book, type BookState } from './actions';
import { SlotPicker, type Slot } from './slot-picker';

export interface BookingFormProps {
  business: string;
  service: string;
  zone: string;
  slots: Slot[];
  /** Chosen already when the visitor comes from an offer. */
  chosen?: string;
  idempotencyKey: string;
}

const input = 'min-h-12 rounded-xl border border-line bg-card px-3 text-base';

/** Prototype: one message for every mistake, and React empties the form after each try. Lab 6 is kinder. */
export function BookingForm({ business, service, zone, slots, chosen, idempotencyKey }: BookingFormProps) {
  const [state, action] = useActionState<BookState, FormData>(book, {});
  const [startsAt, setStartsAt] = useState(chosen);

  return (
    <form action={action} className="grid gap-5">
      <input type="hidden" name="business" value={business} />
      <input type="hidden" name="serviceId" value={service} />
      <input type="hidden" name="key" value={idempotencyKey} />
      <SlotPicker zone={zone} slots={slots} chosen={startsAt} onChoose={setStartsAt} />
      <input name="customerName" aria-label="Your name" placeholder="Your name" className={input} />
      <input name="customerPhone" aria-label="Phone" placeholder="Phone" className={input} />
      <input name="customerEmail" aria-label="Email (optional)" placeholder="Email (optional)" className={input} />
      <input name="note" aria-label="Anything we should know? (optional)" placeholder="Anything we should know? (optional)" className={input} />
      {state.problem && <p className="text-alert">Something is wrong. Please try again.</p>}
      <button type="submit" className="min-h-12 rounded-xl bg-brand px-6 font-semibold text-on-brand sm:justify-self-start">
        Book
      </button>
    </form>
  );
}
