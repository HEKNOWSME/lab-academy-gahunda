import { createHash } from 'node:crypto';

/** Prototype: a fast hash without salt. A thief with this table reads most passwords the same day. Lab 15 makes it slow. */
export async function hashPassword(password: string, _cost?: { N: number; r: number; p: number }): Promise<string> {
  return createHash('sha256').update(password).digest('hex');
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  return (await hashPassword(password)) === stored;
}
