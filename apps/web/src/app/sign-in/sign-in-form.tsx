'use client';

import { useActionState } from 'react';
import { signIn, type SignInState } from './actions';

const input = 'min-h-12 rounded-xl border border-line bg-card px-3 text-base';

export function SignInForm() {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});
  return (
    <form action={action} className="grid gap-4">
      <label className="grid gap-1 text-sm font-medium">
        Email
        <input name="email" type="email" autoComplete="username" required maxLength={254} defaultValue={state.email} className={input} />
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Password
        <input name="password" type="password" autoComplete="current-password" required maxLength={200} className={input} />
      </label>
      {state.error && (
        <p role="alert" className="text-alert">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="min-h-12 rounded-xl bg-brand font-semibold text-on-brand disabled:opacity-60">
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
