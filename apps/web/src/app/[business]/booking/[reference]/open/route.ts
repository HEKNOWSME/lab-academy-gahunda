import { SlugSchema } from '@gahunda/contract';
import { NextResponse } from 'next/server';
import { rememberBooking } from '@/lib/my-bookings';

/**
 * The link in our mails: keeps the booking's key on this device and goes on to an address without it, so the key is not
 * left in the browser's history or shared with a screenshot. Whether the key is right, the API says on the next page.
 */
export async function GET(request: Request, { params }: RouteContext<'/[business]/booking/[reference]/open'>): Promise<Response> {
  const { business, reference } = await params;
  const key = new URL(request.url).searchParams.get('key') ?? '';
  if (!SlugSchema.safeParse(business).success || !/^[2-9A-Z]{6}$/.test(reference)) return new Response('There is nothing at this address', { status: 404 });
  if (/^[\w-]{43}$/.test(key)) await rememberBooking(reference, key);
  // Relative, because behind a proxy this server does not know its own public address.
  return new NextResponse(null, { status: 303, headers: { location: `/${business}/booking/${reference}`, 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' } });
}
