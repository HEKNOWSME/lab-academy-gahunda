'use client';

import { startTransition, useActionState, useId, useState, type ComponentProps } from 'react';
import { book, type BookState } from './actions';
import { SlotPicker, type Slot } from './slot-picker';

function Field({ label, error, hint, ...input }: { label: string; error?: string; hint?: string } & ComponentProps<'input'>) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="grid content-start gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        className="min-h-12 rounded-xl border border-line bg-card px-3 text-base aria-[invalid]:border-alert"
        {...input}
      />
      {note && (
        <p id={`${id}-note`} className={`text-sm ${error ? 'text-alert' : 'text-quiet'}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export interface BookingFormProps {
  business: string;
  service: string;
  zone: string;
  slots: Slot[];
  /** Chosen already when the visitor comes from an offer. */
  chosen?: string;
  idempotencyKey: string;
}

export function BookingForm({ business, service, zone, slots, chosen, idempotencyKey }: BookingFormProps) {
  const [state, action, pending] = useActionState<BookState, FormData>(book, {});
  const [startsAt, setStartsAt] = useState(chosen);
  // Kept from the first render: the form is drawn again after a refused time, but it is still the same booking.
  const [key] = useState(idempotencyKey);
  const error = (path: string) => state.problem?.errors?.find((e) => e.path === path)?.message;

  return (
    <form
      action={action}
      // React empties a form after its action. Someone who mistyped a phone number should not type their name again.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="grid gap-5"
    >
      <input type="hidden" name="business" value={business} />
      <input type="hidden" name="serviceId" value={service} />
      <input type="hidden" name="key" value={key} />
      <SlotPicker zone={zone} slots={slots} chosen={startsAt} onChoose={setStartsAt} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name" name="customerName" autoComplete="name" required maxLength={80} error={error('customerName')} />
        <Field label="Phone" name="customerPhone" type="tel" autoComplete="tel" required maxLength={30} hint="Like 0788 123 456, or with a country code" error={error('customerPhone')} />
      </div>
      <Field label="Email (optional)" name="customerEmail" type="email" autoComplete="email" maxLength={254} hint="For a confirmation, and a reminder the day before" error={error('customerEmail')} />
      <Field label="Anything we should know? (optional)" name="note" maxLength={500} error={error('note')} />
      {state.problem && (
        <p role="alert" className="rounded-xl border border-alert px-4 py-3 text-alert">
          <span className="font-semibold">{state.problem.title}.</span> {state.problem.detail}
        </p>
      )}
      <button type="submit" disabled={pending} className="min-h-12 rounded-xl bg-brand px-6 font-semibold text-on-brand disabled:opacity-60 sm:justify-self-start">
        {pending ? 'Booking…' : 'Book'}
      </button>
    </form>
  );
}
