import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

/** One id per request, in every error answer and log line, so a customer's screenshot finds the log. */
export function requestId(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  res.setHeader('x-request-id', String(req.headers['x-request-id'] ?? randomUUID()));
  next();
}
