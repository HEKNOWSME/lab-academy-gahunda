import { StandardSchemaValidationPipe, type INestApplication, type Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter, type NestNodeApplication } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';
import { ProblemFilter, validationProblem } from './common/problem.js';
import { requestId } from './common/request-id.js';
import { requestLog } from './common/request-log.js';

/** Everything the server and the tests must share: tests of an app set up differently prove little. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.use(requestId, requestLog);
  app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: validationProblem }));
  app.useGlobalFilters(new ProblemFilter());
  return app;
}

/** Webhooks are signed over the bytes as they came, so those are kept next to the parsed body. */
export const APP_OPTIONS = { rawBody: true };
export const httpAdapter = () => new NodeAdapter();

export async function createApp(module: Type = AppModule): Promise<NestNodeApplication> {
  return configureApp(await NestFactory.create<NestNodeApplication>(module, httpAdapter(), APP_OPTIONS));
}
