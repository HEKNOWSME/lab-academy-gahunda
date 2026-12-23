import { Catch, HttpException, HttpStatus, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import type { Problem, ProblemCode } from '@gahunda/contract';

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
  return new ProblemException(HttpStatus.BAD_REQUEST, 'VALIDATION', issues[0]?.message);
}

/** Prototype: it tells the client everything, also what is none of their business. Lab 10 gives every error one shape. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') throw error;
    const res = host.switchToHttp().getResponse<NodeResponse>();
    if (error instanceof ProblemException && error.retryAfter) res.setHeader('retry-after', error.retryAfter);
    res.statusCode = error instanceof HttpException ? error.getStatus() : 500;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    // The code is there already, because later labs act on it.
    res.end(JSON.stringify({ code: error instanceof ProblemException ? error.code : undefined, message: error instanceof Error ? error.stack : String(error) }));
  }
}
