'use server';

import { CallNextSchema, CloseTicketSchema, SlugSchema, TicketSchema, WalkInSchema } from '@gahunda/contract';
import { refresh } from 'next/cache';
import { z } from 'zod';
import { api, type Result } from '@/lib/api';
import { sessionHeaders } from '@/lib/session';

export interface QueueState {
  error?: string;
  done?: string;
}
const unreadable: QueueState = { error: 'That did not work. Reload the page.' };

async function send(path: string, method: string, body: unknown, done?: string): Promise<QueueState> {
  const res: Result<z.output<typeof TicketSchema>> = await api(TicketSchema, path, { method, body, headers: await sessionHeaders() });
  // Also after a refusal: it usually means that a colleague was faster, and the list is old.
  refresh();
  if (!res.ok) return { error: res.problem.errors?.[0]?.message ?? res.problem.detail ?? res.problem.title };
  return { done: done && `${res.data.name} has number ${res.data.number}.` };
}

export async function walkIn(_: QueueState, form: FormData): Promise<QueueState> {
  const { business, ...rest } = Object.fromEntries(form);
  const parsed = z.object({ business: SlugSchema, body: WalkInSchema }).safeParse({ business, body: rest });
  if (!parsed.success) return { error: 'Write their name and choose what they came for.' };
  return send(`/staff/${parsed.data.business}/queue`, 'POST', parsed.data.body, 'number');
}

export async function callNext(_: QueueState, form: FormData): Promise<QueueState> {
  const { business, ...rest } = Object.fromEntries(form);
  const parsed = z.object({ business: SlugSchema, body: CallNextSchema }).safeParse({ business, body: rest });
  return parsed.success ? send(`/staff/${parsed.data.business}/queue/call`, 'POST', parsed.data.body) : unreadable;
}

export async function closeTicket(_: QueueState, form: FormData): Promise<QueueState> {
  const { business, id, ...rest } = Object.fromEntries(form);
  const parsed = z.object({ business: SlugSchema, id: z.uuid(), body: CloseTicketSchema }).safeParse({ business, id, body: rest });
  return parsed.success ? send(`/staff/${parsed.data.business}/queue/${parsed.data.id}`, 'PATCH', parsed.data.body) : unreadable;
}
