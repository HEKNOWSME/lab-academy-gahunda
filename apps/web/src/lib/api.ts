import 'server-only';
import { ProblemSchema, type Problem } from '@gahunda/contract';
import type { z } from 'zod';

export type Result<T> = { ok: true; data: T } | { ok: false; problem: Problem };

export const API_URL = process.env.API_URL ?? 'http://localhost:4000';
export const offline: Problem = { type: 'about:blank', title: 'We cannot reach the booking service', status: 503, code: 'INTERNAL', detail: 'Please try again in a minute.' };

/**
 * Calls the API and checks the answer against the shared contract, so a change on one side fails here, by name,
 * and not three components later. Expected failures come back as values; there is nothing to catch.
 */
export async function api<S extends z.ZodType>(schema: S, path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<Result<z.output<S>>> {
  let res: Response;
  let body: unknown;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? 'GET',
      headers: { ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...init.headers },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      // Freshness belongs to 'use cache' alone: a second cache here would keep serving what the first let go.
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    body = text ? JSON.parse(text) : undefined;
  } catch {
    return { ok: false, problem: offline };
  }
  if (!res.ok) return { ok: false, problem: ProblemSchema.safeParse(body).data ?? offline };
  const parsed = schema.safeParse(body);
  if (parsed.success) return { ok: true, data: parsed.data };
  console.error(`The API broke its contract at ${path}:`, parsed.error.issues);
  return { ok: false, problem: offline };
}
