import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiError, AiService } from '@nestjs/ai';
import type { Ask, AssistantEvent, Business, RateAnswer } from '@gahunda/contract';
import type { AppRequest } from '../auth/access.js';
import { BusinessesService } from '../businesses/businesses.service.js';
import { Clock } from '../common/clock.js';
import { mask } from '../common/mask.js';
import { notFound } from '../common/problem.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TokenBudget } from './budget.js';
import { ReceptionDesk } from './desk.js';
import { instructions } from './instructions.js';
import { PHRASES } from './phrases.js';
import { ANSWER_TOKENS, hasModel } from './reception.config.js';
import { RulesReceptionist } from './rules.js';
import { OfferOutput, ReceptionTools } from './tools.js';
import { isEmergency, languageOf } from './understand.js';

const KEEP_QUESTIONS_MS = 90 * 86_400_000;

/** What one answer cost, filled in while it is written. */
interface Cost {
  model?: string;
  tokens: number;
}

/**
 * Answers a visitor, in this order: an emergency gets the number at once; then a model, while there is a key and the
 * day's tokens last; and the rules whenever no model said anything. The visitor always gets an answer.
 */
@Injectable()
export class ReceptionService {
  private readonly logger = new Logger(ReceptionService.name);

  constructor(
    private readonly ai: AiService,
    private readonly rules: RulesReceptionist,
    private readonly desk: ReceptionDesk,
    private readonly budget: TokenBudget,
    private readonly businesses: BusinessesService,
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Whatever can refuse the question happens before the first event: after it, the status is sent and cannot change. */
  async answer(slug: string, { messages }: Ask, request: AppRequest, signal: AbortSignal): Promise<AsyncGenerator<AssistantEvent>> {
    const business = await this.businesses.read(slug);
    if (!business.assistant) throw notFound('receptionist');
    // Providers may keep what they are sent, and free tiers may learn from it.
    return this.write(business, messages.map((m) => ({ ...m, text: mask(m.text) })), request, signal);
  }

  private async *write(business: Business, messages: Ask['messages'], request: AppRequest, signal: AbortSignal): AsyncGenerator<AssistantEvent> {
    const started = performance.now();
    const cost: Cost = { tokens: 0 };
    const questions = messages.filter((m) => m.role === 'user').map((m) => m.text);
    let by: 'model' | 'rules' = 'rules';
    if (isEmergency(questions.at(-1)!)) {
      yield { type: 'text', text: PHRASES[languageOf(questions)].emergency };
    } else {
      try {
        for await (const event of this.askModel(business, messages, request, signal, cost)) {
          by = 'model';
          yield event;
        }
      } catch (error) {
        if (signal.aborted) return;
        this.logger.warn(`The model failed: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
        // Half an answer is on the screen already. Another one behind it would only confuse.
        if (by === 'model') return yield { type: 'error', message: 'The answer stopped halfway. Please ask again.' };
      }
      if (by === 'rules') yield* this.rules.answer(business, questions);
    }
    yield { type: 'done', by, answerId: await this.log(business.slug, by, cost, performance.now() - started) };
  }

  private async *askModel(business: Business, messages: Ask['messages'], request: AppRequest, signal: AbortSignal, cost: Cost): AsyncGenerator<AssistantEvent> {
    if (!hasModel(this.config)) return;
    const reserved = await this.budget.reserve(ANSWER_TOKENS);
    if (!reserved) return this.logger.warn('The tokens of today are spent: the rules answer');
    let known = false;
    try {
      const time = new Intl.DateTimeFormat('en-GB', { timeZone: business.timeZone, hour: '2-digit', minute: '2-digit' }).format(this.clock.now());
      const answer = this.ai.streamText({
        label: 'reception',
        instructions: instructions(business, this.desk.days(business), time),
        messages: messages.map((m) => ({ role: m.role, content: m.text })),
        tools: [ReceptionTools],
        caller: { request },
        abortSignal: signal,
        onUsage: ({ model, usage }) => {
          cost.model = model.modelId;
          cost.tokens += usage.totalTokens;
        },
      });
      let written = false;
      for await (const chunk of answer.toUIMessageStream()) {
        // Every step of the model writes its own text, without a space in front.
        if (chunk.type === 'text-start' && written) yield { type: 'text', text: '\n' };
        if (chunk.type === 'text-delta' && chunk.delta) {
          written = true;
          yield { type: 'text', text: chunk.delta };
        }
        // Buttons come from the tool's own answer and never from what the model writes.
        const offered = chunk.type === 'tool-output-available' ? OfferOutput.safeParse(chunk.output).data : undefined;
        if (offered) yield { type: 'offer', offer: offered.offer };
      }
      // The stream ends the same way when the call failed: this says so.
      await answer.result;
      known = true;
    } catch (error) {
      // The providers answered with an error, so what was counted is all there was.
      known = error instanceof AiError;
      throw error;
    } finally {
      // A visitor who left in the middle: nobody says what that call used, so all of it stays spent.
      if (known) await reserved.settle(cost.tokens);
    }
  }

  /** Costs and speed, not words. An answer is worth more than its line in this table, so a failure here is only logged. */
  private async log(slug: string, by: 'model' | 'rules', { model, tokens }: Cost, ms: number): Promise<string | null> {
    try {
      const businessId = await this.idOf(slug);
      const data = { businessId, by: by === 'model' ? 'MODEL' : 'RULES', model, tokens, ms: Math.round(ms), createdAt: this.clock.now() } as const;
      return (await this.prisma.forTenant(businessId, (tx) => tx.assistantAnswer.create({ data, select: { id: true } }))).id;
    } catch (error) {
      this.logger.error(error);
      return null;
    }
  }

  /** Once per answer. The question is kept when it did not help: those become the cases in evals/. */
  async rate(slug: string, id: string, rating: RateAnswer): Promise<void> {
    const businessId = await this.idOf(slug);
    await this.prisma.forTenant(businessId, async (tx) => {
      const { count } = await tx.assistantAnswer.updateMany({
        where: { id, helpful: null },
        data: { helpful: rating.helpful, question: rating.helpful ? null : mask(rating.question) },
      });
      if (!count) throw notFound('answer to rate');
      await tx.assistantAnswer.updateMany({ where: { question: { not: null }, createdAt: { lt: new Date(this.clock.now().getTime() - KEEP_QUESTIONS_MS) } }, data: { question: null } });
    });
  }

  private async idOf(slug: string): Promise<string> {
    const business = await this.prisma.business.findUnique({ where: { slug }, select: { id: true } });
    if (!business) throw notFound('business');
    return business.id;
  }
}
