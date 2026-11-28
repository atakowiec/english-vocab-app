import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'crypto';
import { Request } from 'express';
import { AppEnv } from '../config/env.validation';

export const SCRAPER_API_KEY_HEADER = 'x-api-key';

/**
 * Protects the scraper's admin REST endpoints with a shared secret sent in the
 * `x-api-key` header. If SCRAPER_API_KEY is not configured the endpoints are disabled.
 */
@Injectable()
export class ScraperApiKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get('SCRAPER_API_KEY', { infer: true });
    if (!expected) throw new ForbiddenException('Scraper API is disabled (SCRAPER_API_KEY is not set)');

    const provided = context.switchToHttp().getRequest<Request>().header(SCRAPER_API_KEY_HEADER) ?? '';

    // Hash both values so the comparison is constant-time regardless of length.
    const digest = (value: string) => createHash('sha256').update(value).digest();
    if (!timingSafeEqual(digest(provided), digest(expected))) {
      throw new UnauthorizedException('Invalid API key');
    }

    return true;
  }
}
