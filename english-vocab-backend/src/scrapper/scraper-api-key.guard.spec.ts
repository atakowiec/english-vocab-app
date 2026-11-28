// @nestjs/config is ESM-only; Jest can only require() it on Node >= 24.9, so stub it here.
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));

import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ScraperApiKeyGuard } from './scraper-api-key.guard';

describe('ScraperApiKeyGuard', () => {
  const KEY = 'k'.repeat(40);

  const guardWith = (configuredKey: string) =>
    new ScraperApiKeyGuard({ get: () => configuredKey } as unknown as ConfigService<any, true>);

  const contextWith = (header?: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ header: (name: string) => (name === 'x-api-key' ? header : undefined) }),
      }),
    }) as unknown as ExecutionContext;

  it('allows requests with the correct key', () => {
    expect(guardWith(KEY).canActivate(contextWith(KEY))).toBe(true);
  });

  it('rejects a missing or wrong key', () => {
    expect(() => guardWith(KEY).canActivate(contextWith())).toThrow(UnauthorizedException);
    expect(() => guardWith(KEY).canActivate(contextWith('wrong'))).toThrow(UnauthorizedException);
  });

  it('disables the endpoints when no key is configured', () => {
    expect(() => guardWith('').canActivate(contextWith(''))).toThrow(ForbiddenException);
  });
});
