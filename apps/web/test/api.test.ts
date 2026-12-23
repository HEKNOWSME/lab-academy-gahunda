/** @module-tag lab18 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { api } from '@/lib/api';
import { visitorHeaders } from '@/lib/visitor';

const visitor = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock('next/headers', () => ({ headers: async () => visitor.headers }));

const Business = z.object({ slug: z.string(), name: z.string() });
const answer = vi.fn<typeof fetch>();
beforeEach(() => {
  answer.mockReset();
  vi.stubGlobal('fetch', answer);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
const says = (body: unknown, status = 200) => answer.mockResolvedValue(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));

describe('calling the API', () => {
  it('gives back what the contract promises, and nothing more', async () => {
    says({ slug: 'a', name: 'A', passwordHash: 'x' });
    expect(await api(Business, '/businesses/a')).toEqual({ ok: true, data: { slug: 'a', name: 'A' } });
  });

  it('sends JSON with the headers it was given', async () => {
    says({ slug: 'a', name: 'A' });
    await api(Business, '/businesses', { method: 'POST', body: { name: 'A' }, headers: { 'idempotency-key': 'k' } });
    const [url, init] = answer.mock.calls[0]!;
    expect(String(url)).toMatch(/\/businesses$/);
    expect(init).toMatchObject({ method: 'POST', body: '{"name":"A"}', cache: 'no-store', headers: { 'content-type': 'application/json', 'idempotency-key': 'k' } });
    // A server that never answers must not keep our visitor waiting for ever.
    expect(init!.signal).toBeInstanceOf(AbortSignal);
  });

  it('hands on a problem the API explains', async () => {
    const problem = { type: 'x', title: 'Someone just booked this time', status: 409, code: 'SLOT_TAKEN' };
    says(problem, 409);
    expect(await api(Business, '/x')).toEqual({ ok: false, problem });
  });

  it.each([
    ['the API is down', () => answer.mockRejectedValue(new TypeError('fetch failed: 10.0.0.5'))],
    ['a proxy answers with its own page', () => says('<h1>502 Bad Gateway</h1>', 502)],
    ['the API breaks its contract', () => says({ slug: 'a' })],
  ])('has one plain answer when %s', async (_, arrange) => {
    arrange();
    const res = await api(Business, '/x');
    expect(res).toMatchObject({ ok: false, problem: { status: 503, title: expect.stringMatching(/cannot reach/) } });
    expect(JSON.stringify(res)).not.toContain('10.0.0.5');
  });

  it('is fine with an answer without a body', async () => {
    answer.mockResolvedValue(new Response(null, { status: 204 }));
    expect(await api(z.undefined(), '/x')).toEqual({ ok: true, data: undefined });
  });
});

describe('who is asking', () => {
  it('is the last address in the list: the others can be made up', async () => {
    vi.stubEnv('PROXY_SECRET', 'between-the-two-apps');
    visitor.headers = new Headers({ 'x-forwarded-for': '1.2.3.4, 203.0.113.7' });
    expect(await visitorHeaders()).toEqual({ 'x-visitor-ip': '203.0.113.7', 'x-proxy-secret': 'between-the-two-apps' });
  });
  it('is not said without the secret that proves it', async () => {
    vi.stubEnv('PROXY_SECRET', '');
    expect(await visitorHeaders()).toEqual({});
  });
});
