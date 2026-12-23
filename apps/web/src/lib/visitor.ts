import 'server-only';
import { headers } from 'next/headers';

/**
 * Tells the API which visitor a request is for, because it only sees this server's address. The secret proves that it
 * was this server that said so. The last address is the one written by the proxy nearest to us: a visitor can put
 * anything before it.
 */
export async function visitorHeaders(): Promise<Record<string, string>> {
  const ip = (await headers()).get('x-forwarded-for')?.split(',').pop()?.trim();
  const secret = process.env.PROXY_SECRET;
  return ip && secret ? { 'x-visitor-ip': ip, 'x-proxy-secret': secret } : {};
}
