import { Readable } from 'node:stream';
import { Body, Controller, HttpCode, Param, Post, Req, Res, StreamableFile } from '@nestjs/common';
import type { NodeResponse } from '@nestjs/platform-node';
import { AskSchema, RateAnswerSchema, SlugSchema, type Ask, type AssistantEvent, type RateAnswer } from '@gahunda/contract';
import { z } from 'zod';
import { Public, type AppRequest } from '../auth/access.js';
import { RateLimit } from '../limits/rate-limit.guard.js';
import { ReceptionService } from './reception.service.js';

async function* lines(events: AsyncIterable<AssistantEvent>): AsyncGenerator<string> {
  for await (const event of events) yield `${JSON.stringify(event)}\n`;
}

@Public()
@Controller('businesses/:business/assistant')
export class ReceptionController {
  constructor(private readonly reception: ReceptionService) {}

  /** One event per line, sent as it is written. */
  @RateLimit({ name: 'ask', times: 20, seconds: 600 })
  @Post()
  @HttpCode(200)
  async ask(@Param('business', { schema: SlugSchema }) slug: string, @Body({ schema: AskSchema }) body: Ask, @Req() req: AppRequest, @Res({ passthrough: true }) res: NodeResponse): Promise<StreamableFile> {
    // A visitor who closes the page stops the model too: every token after that is spent for nobody.
    const gone = new AbortController();
    res.once('close', () => gone.abort());
    const events = await this.reception.answer(slug, body, req, gone.signal);
    res.setHeader('cache-control', 'no-store');
    // Asks proxies such as nginx to pass each line on instead of collecting them.
    res.setHeader('x-accel-buffering', 'no');
    return new StreamableFile(Readable.from(lines(events)), { type: 'application/x-ndjson; charset=utf-8' });
  }

  @RateLimit({ name: 'rate-answer', times: 30, seconds: 600 })
  @Post('answers/:id/rating')
  @HttpCode(204)
  rate(@Param('business', { schema: SlugSchema }) slug: string, @Param('id', { schema: z.uuid() }) id: string, @Body({ schema: RateAnswerSchema }) body: RateAnswer): Promise<void> {
    return this.reception.rate(slug, id, body);
  }
}
