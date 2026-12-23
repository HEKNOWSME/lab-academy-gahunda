import { Controller, Get } from '@nestjs/common';
import { Public } from './auth/access.js';

@Controller('health')
export class HealthController {
  /** Prototype: it says yes as long as it can speak. */
  @Public()
  @Get()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
