import { Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Public } from '../auth/access.js';
import type { AppRequest } from '../auth/access.js';
import { Clock } from '../common/clock.js';
import { ProblemException, validationProblem } from '../common/problem.js';
import { verifyWebhook } from '../common/webhook-signature.js';
import type { Env } from '../config/env.js';
import { PaymentsService, WebhookSchema } from './payments.service.js';
import { webhookSecret } from './payments.config.js';

@Public()
@Controller('webhooks')
export class WebhooksController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Anyone can find this address, so the signature is checked before a single field is read. */
  @Post('mobile-money')
  @HttpCode(204)
  async mobileMoney(@Req() req: AppRequest & { rawBody?: Buffer }): Promise<void> {
    const signature = req.headers['x-signature'];
    if (!req.rawBody || !verifyWebhook(webhookSecret(this.config), req.rawBody, typeof signature === 'string' ? signature : undefined, this.clock.now())) {
      throw new ProblemException(401, 'BAD_SIGNATURE');
    }
    const parsed = WebhookSchema.safeParse(JSON.parse(req.rawBody.toString('utf8')));
    if (!parsed.success) throw validationProblem(parsed.error.issues);
    await this.payments.heard(parsed.data);
  }
}
