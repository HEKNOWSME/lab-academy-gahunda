/** Lab 21 builds both: until then nothing is signed, and nothing is believed. */
export function signWebhook(_secret: string, _body: string | Buffer, _now: Date): string {
  return '';
}

export function verifyWebhook(_secret: string, _body: string | Buffer, _header: string | undefined, _now: Date): boolean {
  return false;
}
