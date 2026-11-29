import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';
import { AppEnv } from '../config/env.validation';

export type Mail = { to: string; subject: string; text: string; html: string };

/** Sends email over SMTP. Without SMTP settings it only logs (see SMTP_HOST in .env-example). */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;
  private readonly isProduction: boolean;

  constructor(config: ConfigService<AppEnv, true>) {
    const host = config.get('SMTP_HOST', { infer: true });
    const user = config.get('SMTP_USER', { infer: true });
    this.from = config.get('MAIL_FROM', { infer: true });
    this.isProduction = config.get('NODE_ENV', { infer: true }) === 'production';
    this.transporter = host
      ? createTransport({
          host,
          port: config.get('SMTP_PORT', { infer: true }),
          secure: config.get('SMTP_SECURE', { infer: true }),
          auth: user ? { user, pass: config.get('SMTP_PASSWORD', { infer: true }) } : undefined,
        })
      : null;
  }

  get enabled(): boolean {
    return !!this.transporter;
  }

  /**
   * Sends the mail. `devLog` is written to the log instead when email is not configured outside
   * production (e.g. the reset code), so the flow can be tried locally without an SMTP server.
   */
  async send(mail: Mail, devLog: string): Promise<void> {
    if (!this.transporter) {
      if (this.isProduction) this.logger.error('SMTP is not configured; email not sent');
      else this.logger.warn(`SMTP is not configured; email not sent. ${devLog}`);
      return;
    }

    await this.transporter.sendMail({ from: this.from, ...mail });
  }
}
