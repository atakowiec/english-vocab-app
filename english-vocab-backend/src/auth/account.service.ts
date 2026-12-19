import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'crypto';
import { User } from '../user/user.entity';
import { MailService } from '../mail/mail.service';
import { AuthService } from './auth.service';
import { AuthPayload } from './dto/auth-payload.dto';
import { isValidTimezone } from '../utils/timezone.util';
import { countAuthEvent } from '../metrics/metrics';

export const RESET_CODE_TTL_MINUTES = 15;
/** Wrong codes allowed per emailed code; after that a new one has to be requested. */
export const RESET_CODE_MAX_ATTEMPTS = 5;
const BCRYPT_ROUNDS = 10;

const WRONG_PASSWORD = 'Wrong password';
const WRONG_CODE = 'Wrong or expired code';

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    @InjectRepository(User) private readonly usersRepo: Repository<User>,
    private readonly authService: AuthService,
    private readonly mailService: MailService,
  ) {}

  /** Returns new tokens: the change signs out every other device (see User.tokenVersion). */
  async changePassword(user: User, currentPassword: string, newPassword: string): Promise<AuthPayload> {
    if (!(await bcrypt.compare(currentPassword, user.password))) {
      throw new BadRequestException({ currentPassword: WRONG_PASSWORD });
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException({ newPassword: 'The new password must be different' });
    }

    const updated = await this.setPassword(user, newPassword);
    this.logger.log(`Password changed: user id=${user.id}`);
    countAuthEvent('password_changed');
    return await this.authService.login(updated);
  }

  async changeUsername(user: User, name: string): Promise<User> {
    if (name === user.name) return user;
    if (await this.usersRepo.exists({ where: { name, id: Not(user.id) } })) {
      throw new ConflictException({ name: 'Name already exists' });
    }

    await this.usersRepo.update({ id: user.id }, { name });
    this.logger.log(`Username changed: user id=${user.id}`);
    return { ...user, name };
  }

  /** Stores the time zone the app runs in; it decides what "today" is for streaks and goals. */
  async updateTimezone(user: User, timezone: string): Promise<boolean> {
    if (!isValidTimezone(timezone)) throw new BadRequestException({ timezone: 'Unknown time zone' });
    if (timezone !== user.timezone) await this.usersRepo.update({ id: user.id }, { timezone });
    return true;
  }

  /** Deletes the user and everything that belongs to them. */
  async deleteAccount(user: User, password: string): Promise<boolean> {
    if (!(await bcrypt.compare(password, user.password))) {
      throw new BadRequestException({ password: WRONG_PASSWORD });
    }

    // Answers, sessions, progress and reports all cascade from the user.
    await this.usersRepo.delete({ id: user.id });
    this.logger.log(`Account deleted: user id=${user.id}`);
    countAuthEvent('account_deleted');
    return true;
  }

  /**
   * Emails a 6-digit code. Always succeeds, so the answer does not reveal whether an account
   * exists for the address.
   */
  async requestPasswordReset(email: string): Promise<boolean> {
    countAuthEvent('password_reset_requested');
    const user = await this.usersRepo.findOne({ where: { email } });
    if (!user) {
      this.logger.warn('Password reset requested for an unknown email');
      return true;
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.usersRepo.update(
      { id: user.id },
      {
        passwordResetHash: await bcrypt.hash(code, BCRYPT_ROUNDS),
        passwordResetExpiresAt: new Date(Date.now() + RESET_CODE_TTL_MINUTES * 60_000),
        passwordResetAttempts: 0,
      },
    );

    try {
      await this.mailService.send(resetMail(user, code), `Password reset code for user id=${user.id}: ${code}`);
    } catch (error) {
      this.logger.error(`Could not send the reset email to user id=${user.id}`, error as Error);
    }
    return true;
  }

  /** Sets the new password and signs the user in (other devices are signed out). */
  async resetPassword(email: string, code: string, newPassword: string): Promise<AuthPayload> {
    const user = await this.usersRepo.findOne({ where: { email } });
    const pending =
      user?.passwordResetHash && user.passwordResetExpiresAt && user.passwordResetExpiresAt.getTime() > Date.now();
    if (!user || !pending) {
      countAuthEvent('password_reset_failed');
      throw new BadRequestException({ code: WRONG_CODE });
    }

    if (user.passwordResetAttempts >= RESET_CODE_MAX_ATTEMPTS) {
      throw new BadRequestException({ code: 'Too many wrong codes. Request a new one.' });
    }

    if (!(await bcrypt.compare(code, user.passwordResetHash!))) {
      await this.usersRepo.increment({ id: user.id }, 'passwordResetAttempts', 1);
      countAuthEvent('password_reset_failed');
      throw new BadRequestException({ code: WRONG_CODE });
    }

    const updated = await this.setPassword(user, newPassword);
    this.logger.log(`Password reset: user id=${user.id}`);
    countAuthEvent('password_reset');
    return await this.authService.login(updated);
  }

  /** New password hash, a new token version (signs out everywhere) and no pending reset. */
  private async setPassword(user: User, password: string): Promise<User> {
    const changes = {
      password: await bcrypt.hash(password, BCRYPT_ROUNDS),
      tokenVersion: (user.tokenVersion ?? 0) + 1,
      passwordResetHash: null,
      passwordResetExpiresAt: null,
      passwordResetAttempts: 0,
    };
    await this.usersRepo.update({ id: user.id }, changes);
    return { ...user, ...changes };
  }
}

function resetMail(user: User, code: string) {
  const subject = `${code} is your password reset code`;
  const text = [
    `Hi ${user.name},`,
    '',
    `Your code to reset your English Vocab password is: ${code}`,
    '',
    `It is valid for ${RESET_CODE_TTL_MINUTES} minutes. If you didn't ask for it, you can ignore this email.`,
  ].join('\n');
  const html = `
    <div style="font-family: -apple-system, Segoe UI, Roboto, sans-serif; max-width: 420px; margin: auto; color: #0D2136;">
      <p>Hi ${escapeHtml(user.name)},</p>
      <p>Your code to reset your English Vocab password is:</p>
      <p style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #5B8CFF;">${code}</p>
      <p style="color: #5a6b85;">It is valid for ${RESET_CODE_TTL_MINUTES} minutes. If you didn't ask for it, you can ignore this email.</p>
    </div>`;
  return { to: user.email, subject, text, html };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
