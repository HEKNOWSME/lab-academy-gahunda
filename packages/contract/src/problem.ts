import { z } from 'zod';

/** Every way a request can fail that a client may want to handle by name. */
export const PROBLEM_CODES = [
  'VALIDATION',
  'NOT_FOUND',
  'SLOT_TAKEN',
  'SLOT_UNAVAILABLE',
  'ILLEGAL_TRANSITION',
  'IDEMPOTENCY_MISMATCH',
  'ROOM_BUSY',
  'QUEUE_EMPTY',
  'NOT_SIGNED_IN',
  'WRONG_CREDENTIALS',
  'FORBIDDEN',
  'BAD_ORIGIN',
  'BAD_SIGNATURE',
  'FILE_REFUSED',
  'TOO_MANY_REQUESTS',
  'HTTP',
  'INTERNAL',
] as const;
export type ProblemCode = (typeof PROBLEM_CODES)[number];

/** RFC 9457 problem details, with a stable `code` and the field errors of a refused body. */
export const ProblemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.int(),
  code: z.enum(PROBLEM_CODES),
  detail: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  requestId: z.string().optional(),
});
export type Problem = z.infer<typeof ProblemSchema>;
