import { createHmac } from 'node:crypto';
import { sameText } from './secrets.js';

const TOLERANCE_SECONDS = 300;
const hash = (secret: string, time: number, body: string | Buffer) => createHmac('sha256', secret).update(`${time}.`).update(body).digest('hex');

export function signWebhook(secret: string, body: string | Buffer, now: Date): string {
  const time = Math.floor(now.getTime() / 1000);
  return `t=${time},v1=${hash(secret, time, body)}`;
}

/**
 * Whether these exact bytes were signed with our secret in the last five minutes. The bytes as they came, because
 * parsing and writing JSON again changes them. The time is signed too, so an old message cannot be sent again later.
 */
export function verifyWebhook(secret: string, body: string | Buffer, header: string | undefined, now: Date): boolean {
  const [, t, given] = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(header ?? '') ?? [];
  if (!t || !given || Math.abs(now.getTime() / 1000 - Number(t)) > TOLERANCE_SECONDS) return false;
  return sameText(given, hash(secret, Number(t), body));
}
