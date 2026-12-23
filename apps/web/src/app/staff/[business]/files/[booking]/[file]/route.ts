import { FileLinkSchema } from '@gahunda/contract';
import { api } from '@/lib/api';
import { sessionHeaders } from '@/lib/session';

/** Makes the link when it is pressed: one written into the page would be dead after five minutes. */
export async function GET(_: Request, { params }: RouteContext<'/staff/[business]/files/[booking]/[file]'>): Promise<Response> {
  const { business, booking, file } = await params;
  const res = await api(FileLinkSchema, `/staff/${[business, 'bookings', booking, 'files', file].map(encodeURIComponent).join('/')}`, { headers: await sessionHeaders() });
  if (!res.ok) return new Response('This file does not open. It may have been removed, or you need to sign in again.', { status: res.problem.status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return new Response(null, { status: 302, headers: { location: res.data.url, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
}
