'use client';

import { useActionState, useId } from 'react';
import { callNext, closeTicket, walkIn, type QueueState } from './actions';

const button = 'min-h-12 rounded-xl border border-line px-4 font-medium hover:border-brand disabled:opacity-60';
const Problem = ({ text }: { text?: string }) =>
  text ? (
    <p role="alert" className="text-sm text-alert">
      {text}
    </p>
  ) : null;

export function CallNext({ business, resourceId, name }: { business: string; resourceId: string; name: string }) {
  const [state, action, pending] = useActionState<QueueState, FormData>(callNext, {});
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="business" value={business} />
      <input type="hidden" name="resourceId" value={resourceId} />
      <button disabled={pending} aria-label={`Call the next person for ${name}`} className="min-h-12 rounded-xl bg-brand px-4 font-semibold text-on-brand disabled:opacity-60">
        {pending ? 'Calling…' : 'Call next'}
      </button>
      <Problem text={state.error} />
    </form>
  );
}

export function CloseTicket({ business, id, status, label }: { business: string; id: string; status: 'DONE' | 'LEFT'; label: string }) {
  const [state, action, pending] = useActionState<QueueState, FormData>(closeTicket, {});
  return (
    <form action={action}>
      <input type="hidden" name="business" value={business} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button disabled={pending} className={button}>
        {label}
      </button>
      <Problem text={state.error} />
    </form>
  );
}

export function WalkInForm({ business, services }: { business: string; services: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<QueueState, FormData>(walkIn, {});
  const id = useId();
  const field = 'min-h-12 w-full rounded-xl border border-line bg-card px-3 text-base';
  return (
    <form action={action} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
      <input type="hidden" name="business" value={business} />
      <div className="grid gap-1">
        <label htmlFor={`${id}-name`} className="text-sm font-medium">
          Name
        </label>
        <input id={`${id}-name`} name="name" required maxLength={80} autoComplete="off" className={field} />
      </div>
      <div className="grid gap-1">
        <label htmlFor={`${id}-service`} className="text-sm font-medium">
          Came for
        </label>
        <select id={`${id}-service`} name="serviceId" className={field}>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <button disabled={pending} className={button}>
        {pending ? 'Adding…' : 'Give a number'}
      </button>
      <div className="sm:col-span-3">
        <Problem text={state.error} />
        {state.done && (
          <p role="status" className="font-medium text-brand">
            {state.done}
          </p>
        )}
      </div>
    </form>
  );
}
