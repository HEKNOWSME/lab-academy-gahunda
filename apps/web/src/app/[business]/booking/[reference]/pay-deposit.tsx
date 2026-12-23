'use client';

import { useRouter } from 'next/navigation';
import { startTransition, useActionState, useEffect, useId } from 'react';
import { pay, type BookState } from '../../actions';

export interface PayDepositProps {
  business: string;
  reference: string;
  amount: string;
  payment: 'STARTED' | 'FAILED' | null;
}

export function PayDeposit({ business, reference, amount, payment }: PayDepositProps) {
  const [state, action, pending] = useActionState<BookState, FormData>(pay, {});
  const id = useId();
  if (payment === 'STARTED') return <Waiting />;
  const wrong = state.problem?.errors?.find((e) => e.path === 'phone')?.message;
  return (
    <form
      action={action}
      // As in the booking form: a refused number stays in its field, to be corrected.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="grid gap-3"
    >
      {payment === 'FAILED' && !state.problem && (
        <p role="alert" className="text-alert">
          The payment did not go through, and nothing was taken. Try again, or use another number.
        </p>
      )}
      <input type="hidden" name="business" value={business} />
      <input type="hidden" name="reference" value={reference} />
      <label htmlFor={id} className="text-sm font-medium">
        Mobile money number
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={id}
          name="phone"
          type="tel"
          autoComplete="tel"
          required
          maxLength={30}
          aria-invalid={wrong ? true : undefined}
          aria-describedby={`${id}-note`}
          className="min-h-12 min-w-0 flex-1 basis-48 rounded-xl border border-line bg-page px-3 text-base aria-[invalid]:border-alert"
        />
        <button type="submit" disabled={pending} className="min-h-12 flex-1 rounded-xl bg-brand px-6 font-semibold whitespace-nowrap text-on-brand disabled:opacity-60 sm:flex-none">
          {pending ? 'Asking…' : `Pay ${amount}`}
        </button>
      </div>
      <p id={`${id}-note`} className={`text-sm ${wrong ? 'text-alert' : 'text-quiet'}`}>
        {wrong ?? 'Practice payments: no money moves. A number that ends in 00 is refused, so you can see that too.'}
      </p>
      {state.problem && !wrong && (
        <p role="alert" className="text-alert">
          <span className="font-semibold">{state.problem.title}.</span> {state.problem.detail}
        </p>
      )}
    </form>
  );
}

/** The answer comes to the server, not to this page, so the page asks: often at first, then slower, and not while hidden. */
function Waiting() {
  const router = useRouter();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let asked = 0;
    const next = () => {
      timer = setTimeout(() => {
        if (!document.hidden) {
          asked++;
          router.refresh();
        }
        next();
      }, asked < 20 ? 2_000 : 15_000);
    };
    next();
    return () => clearTimeout(timer);
  }, [router]);
  return (
    <div role="status" className="grid gap-1">
      <p className="font-semibold">Look at your phone and confirm the payment.</p>
      <p className="text-sm text-quiet">This page changes by itself when the money has arrived. You can also close it and come back.</p>
    </div>
  );
}
