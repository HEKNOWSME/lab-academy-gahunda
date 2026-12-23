import { Global, Injectable, Module } from '@nestjs/common';

/** The time, as a dependency: a test sets it, so nothing passes only on Mondays. */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}

@Global()
@Module({ providers: [Clock], exports: [Clock] })
export class ClockModule {}
