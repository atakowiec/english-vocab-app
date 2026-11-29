// @nestjs/config is ESM-only; Jest can only require() it on Node >= 24.9, so stub it here.
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));

import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';
import { UserService } from '../user/user.service';

describe('JwtStrategy', () => {
  const user = { id: 5 };
  const usersService = { findById: jest.fn().mockResolvedValue(user) } as unknown as UserService;
  const config = { get: () => 'a'.repeat(32) } as unknown as ConfigService<any, true>;
  const strategy = new JwtStrategy(usersService, config);

  beforeEach(() => jest.clearAllMocks());

  it('accepts access tokens', async () => {
    await expect(strategy.validate({ sub: 5, email: 'x@y.z', typ: 'access' })).resolves.toBe(user);
  });

  it('rejects access tokens issued before the last password change', async () => {
    (usersService.findById as jest.Mock).mockResolvedValueOnce({ id: 5, tokenVersion: 3 });
    await expect(strategy.validate({ sub: 5, email: 'x@y.z', typ: 'access', ver: 2 })).resolves.toBeNull();
  });

  it('rejects refresh tokens and tokens without a type', async () => {
    await expect(strategy.validate({ sub: 5, typ: 'refresh' } as any)).resolves.toBeNull();
    await expect(strategy.validate({ sub: 5, email: 'x@y.z' } as any)).resolves.toBeNull();
    expect(usersService.findById).not.toHaveBeenCalled();
  });
});
