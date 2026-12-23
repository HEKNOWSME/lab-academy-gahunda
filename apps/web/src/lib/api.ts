import 'server-only';
import type { Problem } from '@gahunda/contract';
import type { z } from 'zod';

export type Result<T> = { ok: true; data: T } | { ok: false; problem: Problem };

export const API_URL = process.env.API_URL ?? 'http://localhost:4000';
export const offline: Problem = { type: 'about:blank', title: 'We cannot reach the booking service', status: 503, code: 'INTERNAL', detail: 'Please try again in a minute.' };

/** Prototype: it believes whatever comes back. Lab 18 checks it against the contract, and expects the API to be down. */
export async function api<S extends z.ZodType>(_schema: S, path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<Result<z.output<S>>> {
  const res = await fetch(`${API_URL}${path}`, {
    method: init.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...init.headers },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : undefined;
  if (res.ok) return { ok: true, data: body };
  return { ok: false, problem: { ...offline, title: 'That did not work', ...body, status: res.status } };
}
