import { Catch, HttpException, HttpStatus, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import type { Problem, ProblemCode } from '@gahunda/contract';
import { Prisma } from '../generated/prisma/client.js';

const TITLES: Record<ProblemCode, string> = {
  VALIDATION: 'Some fields need another look',
  NOT_FOUND: 'Not found',
  SLOT_TAKEN: 'Someone just booked this time',
  SLOT_UNAVAILABLE: 'This time cannot be booked',
  ILLEGAL_TRANSITION: 'The booking cannot change that way',
  IDEMPOTENCY_MISMATCH: 'This key was used for another request',
  ROOM_BUSY: 'Somebody is still inside',
  QUEUE_EMPTY: 'Nobody is waiting',
  NOT_SIGNED_IN: 'Sign in first',
  WRONG_CREDENTIALS: 'Wrong email or password',
  FORBIDDEN: 'Not allowed',
  BAD_ORIGIN: 'Not allowed from this site',
  BAD_SIGNATURE: 'This message is not from who it says',
  FILE_REFUSED: 'This file cannot be added',
  TOO_MANY_REQUESTS: 'Too many tries',
  HTTP: 'The request was refused',
  INTERNAL: 'Something went wrong on our side',
};

/** An expected failure, with the code a client can act on. */
export class ProblemException extends HttpException {
  constructor(
    status: number,
    readonly code: ProblemCode,
    readonly detail?: string,
    readonly errors?: Problem['errors'],
    /** Seconds, sent as the Retry-After header. */
    readonly retryAfter?: number,
  ) {
    super(detail ?? TITLES[code], status);
  }
}

export const notFound = (what: string) => new ProblemException(HttpStatus.NOT_FOUND, 'NOT_FOUND', `No such ${what}`);

interface Issue {
  message: string;
  path?: readonly (PropertyKey | { key: PropertyKey })[];
}
export function validationProblem(issues: readonly Issue[]): ProblemException {
  const errors = issues.map((i) => ({ path: (i.path ?? []).map((p) => String(typeof p === 'object' ? p.key : p)).join('.'), message: i.message }));
  return new ProblemException(HttpStatus.BAD_REQUEST, 'VALIDATION', undefined, errors);
}

/** Every error leaves as RFC 9457 problem details. An unexpected one is logged whole and told to the client in one plain line. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger('Problem');

  catch(error: unknown, host: ArgumentsHost): void {
    const { status, code, detail, errors } = this.read(error);
    // Global filters also see what tools throw. There is no response to write: the message goes back to the model, which can try again.
    if (host.getType() !== 'http') {
      if (status >= 500) this.logger.error(`${host.getType()} ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      throw error;
    }
    const res = host.switchToHttp().getResponse<NodeResponse>();
    const requestId = String(res.getHeader('x-request-id') ?? '') || undefined;
    if (status >= 500) this.logger.error(`${requestId ?? '-'} ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    const problem: Problem = { type: `https://gahunda.example/problems/${code.toLowerCase().replaceAll('_', '-')}`, title: TITLES[code], status, code, detail, errors, requestId };
    if (error instanceof ProblemException && error.retryAfter) res.setHeader('retry-after', error.retryAfter);
    res.statusCode = status;
    res.setHeader('content-type', 'application/problem+json; charset=utf-8');
    res.end(JSON.stringify(problem));
  }

  private read(error: unknown): { status: number; code: ProblemCode; detail?: string; errors?: Problem['errors'] } {
    if (error instanceof ProblemException) return { status: error.getStatus(), code: error.code, detail: error.detail, errors: error.errors };
    if (error instanceof HttpException) {
      const status = error.getStatus();
      return { status, code: status === 404 ? 'NOT_FOUND' : status >= 500 ? 'INTERNAL' : 'HTTP', detail: error.message };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return { status: 404, code: 'NOT_FOUND' };
    return { status: 500, code: 'INTERNAL' };
  }
}
