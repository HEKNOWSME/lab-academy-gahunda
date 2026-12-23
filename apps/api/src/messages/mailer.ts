import { Injectable, Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  /** The same id for every try, so the service sends a mail once even when we ask twice. */
  id: string;
}
/** What the rest of the app knows about sending. A class, because Nest finds it by its name at run time. */
export abstract class Mailer {
  abstract send(mail: Mail): Promise<void>;
}

/** For development: nothing leaves this computer. */
@Injectable()
export class LogMailer extends Mailer {
  private readonly logger = new Logger('Mail');
  send(mail: Mail): Promise<void> {
    this.logger.log(`To ${mail.to}: ${mail.subject}\n${mail.text}`);
    return Promise.resolve();
  }
}

/** Resend's API, with nothing but fetch. */
export class ResendMailer extends Mailer {
  constructor(
    private readonly key: string,
    private readonly from: string,
    private readonly url = 'https://api.resend.com/emails',
  ) {
    super();
  }
  async send({ to, subject, text, id }: Mail): Promise<void> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json', 'idempotency-key': id },
      body: JSON.stringify({ from: this.from, to: [to], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    // The answer can repeat the address: say what went wrong, not to whom.
    if (!res.ok) throw new Error(`The mail service answered ${res.status}`);
  }
}

export function createMailer(config: ConfigService<Env, true>): Mailer {
  const key = config.get('RESEND_API_KEY', { infer: true });
  const from = config.get('MAIL_FROM', { infer: true });
  return key && from ? new ResendMailer(key, from) : new LogMailer();
}
