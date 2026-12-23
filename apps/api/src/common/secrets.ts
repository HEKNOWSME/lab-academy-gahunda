import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/** Same time whatever differs, so an answer's delay says nothing about the secret. */
export function sameText(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

/** Opens one booking without an account. Made from the booking's id and the app's secret, so nothing is stored. */
export const manageToken = (secret: string, bookingId: string): string => createHmac('sha256', secret).update(`manage-booking:${bookingId}`).digest('base64url');

/** No 0/O, 1/I/L or U: people read it out on the phone. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newReference = (): string => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
