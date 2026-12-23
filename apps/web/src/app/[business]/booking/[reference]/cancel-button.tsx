'use client';

import { useActionState, useState } from 'react';
import { cancel, type BookState } from '../../actions';

/** Asks once, in the page: cancelling cannot be undone, and the slot is offered to others at once. */
export function CancelButton({ business, reference }: { business: string; reference: string }) {
  const [asking, setAsking] = useState(false);
  const [state, action, pending] = useActionState<BookState, FormData>(cancel, {});
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="min-h-12 justify-self-start rounded-xl border border-line px-5 font-medium hover:border-alert">
        Cancel this booking
      </button>
    );
  }
  return (
    <form action={action} className="grid gap-3 rounded-2xl border border-line p-4">
      <input type="hidden" name="business" value={business} />
      <input type="hidden" name="reference" value={reference} />
      <p>Cancel it? Someone else can then take this time.</p>
      {state.problem && (
        <p role="alert" className="text-alert">
          {state.problem.detail ?? state.problem.title}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className="min-h-12 rounded-xl border border-alert px-5 font-semibold text-alert disabled:opacity-60">
          {pending ? 'Cancelling…' : 'Yes, cancel it'}
        </button>
        <button type="button" onClick={() => setAsking(false)} className="min-h-12 rounded-xl border border-line px-5 font-medium">
          Keep it
        </button>
      </div>
    </form>
  );
}
