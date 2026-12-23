import type { IncomingMessage, ServerResponse } from 'node:http';
import { Logger } from '@nestjs/common';

const logger = new Logger('Request');

/** One line per request, as JSON, so a log service can count and sort it. The address without its query, and no body: people's data is not for logs. */
export function requestLog(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const started = performance.now();
  const path = (req.url ?? '/').split('?')[0];
  // 'close' and not 'finish': a visitor who gave up waiting is the one we want to know about.
  res.once('close', () => {
    const line = { id: res.getHeader('x-request-id'), method: req.method, path, status: res.writableFinished ? res.statusCode : 499, ms: Math.round(performance.now() - started) };
    logger.log(JSON.stringify(line));
  });
  next();
}
