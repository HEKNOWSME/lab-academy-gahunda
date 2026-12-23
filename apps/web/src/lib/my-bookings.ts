import 'server-only';
import { cookies } from 'next/headers';

const name = (reference: string) => `booking_${reference}`;

/** Keeps the booking's token on this device, out of the address bar and out of reach of scripts. */
export async function rememberBooking(reference: string, token: string): Promise<void> {
  (await cookies()).set(name(reference), token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' && !process.env.ALLOW_HTTP_COOKIES, path: '/', maxAge: 60 * 60 * 24 * 60 });
}
export const tokenOf = async (reference: string): Promise<string | undefined> => (await cookies()).get(name(reference))?.value;
