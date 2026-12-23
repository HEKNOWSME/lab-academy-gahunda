import { z } from 'zod';
import { DaySchema } from './business.js';

export const LANGUAGES = ['en', 'fr', 'rw'] as const;
export type Language = (typeof LANGUAGES)[number];

export const MAX_QUESTION = 500;
/** The conversation lives in the browser and comes along whole, so its length is what one answer can cost. */
export const MAX_MESSAGES = 12;

export const ChatMessageSchema = z.discriminatedUnion('role', [
  z.object({ role: z.literal('user'), text: z.string().trim().min(1, 'Write a question').max(MAX_QUESTION, `At most ${MAX_QUESTION} characters`) }),
  z.object({ role: z.literal('assistant'), text: z.string().trim().min(1).max(2_000) }),
]);
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const AskSchema = z.object({
  messages: z
    .array(ChatMessageSchema)
    .min(1)
    .max(MAX_MESSAGES)
    .refine((m) => m.at(-1)?.role === 'user', 'The last message must be a question'),
});
export type Ask = z.infer<typeof AskSchema>;

/** A time that was free a moment ago. Nothing is booked: the customer does that, on the booking form it opens. */
export const OfferSchema = z.object({
  service: z.object({ id: z.uuid(), name: z.string() }),
  day: DaySchema,
  /** On the clock of the business, like "09:00". */
  time: z.string().regex(/^\d{2}:\d{2}$/),
});
export type Offer = z.infer<typeof OfferSchema>;

/** The booking form with this time chosen. One place, because the web app, the mails and other people's agents all link to it. */
export const offerPath = (business: string, { service, day, time }: Offer): string => `/${business}?${new URLSearchParams({ service: service.id, day, time })}#time`;

/** The answer comes as lines of JSON, one event each, while it is being written. */
export const AssistantEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('offer'), offer: OfferSchema }),
  /** `by` says honestly who answered; the id is for "was this helpful?". */
  z.object({ type: z.literal('done'), answerId: z.uuid().nullable(), by: z.enum(['model', 'rules']) }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);
export type AssistantEvent = z.infer<typeof AssistantEventSchema>;

/** The question comes along only when the visitor says that the answer did not help. */
export const RateAnswerSchema = z.discriminatedUnion('helpful', [
  z.object({ helpful: z.literal(true) }),
  z.object({ helpful: z.literal(false), question: z.string().trim().min(1).max(MAX_QUESTION) }),
]);
export type RateAnswer = z.infer<typeof RateAnswerSchema>;
