import 'server-only';
import { MeSchema, type Me } from '@gahunda/contract';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { api } from './api';

export const SESSION_COOKIE = 'gahunda_session';

/** The staff member's cookie, passed on to the API, which decides. This app never trusts it by itself. */
export async function sessionHeaders(): Promise<Record<string, string>> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? { cookie: `${SESSION_COOKIE}=${token}` } : {};
}

/** Once per request, however many components ask. */
export const getMe = cache(async (): Promise<Me> => {
  const res = await api(MeSchema, '/auth/me', { headers: await sessionHeaders() });
  if (res.ok) return res.data;
  if (res.problem.status === 401) redirect('/sign-in');
  throw new Error(res.problem.title);
});
