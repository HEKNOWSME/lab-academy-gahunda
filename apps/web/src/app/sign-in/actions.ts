'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { SESSION_COOKIE, sessionHeaders } from '@/lib/session';
import { visitorHeaders } from '@/lib/visitor';

export interface SignInState {
  error?: string;
  email?: string;
}

const API = () => process.env.API_URL ?? 'http://localhost:4000';

/** Takes the session cookie the API made and sets it on this site, with the same life. */
export async function signIn(_: SignInState, form: FormData): Promise<SignInState> {
  const parsed = z.object({ email: z.string(), password: z.string() }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: 'Write your email and password.' };
  const { email } = parsed.data;
  let res: Response;
  try {
    res = await fetch(`${API()}/auth/sign-in`, { method: 'POST', headers: { 'content-type': 'application/json', ...(await visitorHeaders()) }, body: JSON.stringify(parsed.data), cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  } catch {
    return { error: 'We cannot reach the server. Try again in a minute.', email };
  }
  if (res.status === 429) return { error: `Too many tries. Wait ${Math.ceil(Number(res.headers.get('retry-after') ?? 60) / 60)} min and try again.`, email };
  const made = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!res.ok || !made) return { error: res.status < 500 ? 'Wrong email or password.' : 'Something went wrong. Try again in a minute.', email };
  const value = made.slice(made.indexOf('=') + 1, made.indexOf(';'));
  const maxAge = Number(/Max-Age=(\d+)/.exec(made)?.[1] ?? 0);
  (await cookies()).set(SESSION_COOKIE, value, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' && !process.env.ALLOW_HTTP_COOKIES, path: '/', maxAge });
  redirect('/staff');
}

export async function signOut(): Promise<void> {
  // The API forgets the session, so a copy of the cookie is worth nothing. If it cannot be reached, still sign out here.
  await fetch(`${API()}/auth/sign-out`, { method: 'POST', headers: await sessionHeaders(), cache: 'no-store', signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/');
}
