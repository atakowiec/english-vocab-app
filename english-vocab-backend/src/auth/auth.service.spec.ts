import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User } from '../user/user.entity';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UserService } from '../user/user.service';
import { BadRequestException, ConflictException, Logger, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

// @nestjs/config is ESM-only; Jest can only require() it on Node >= 24.9, so stub it here.
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));

jest.mock('bcrypt', () => ({
  hash: jest.fn(),
  compare: jest.fn(),
}));

const ACCESS_SECRET = 'a'.repeat(32);
const REFRESH_SECRET = 'r'.repeat(32);

describe('AuthService', () => {
  let service: AuthService;

  const usersRepo = {
    findOne: jest.fn(),
    save: jest.fn(),
  };

  const jwtService = {
    signAsync: jest.fn(),
    verifyAsync: jest.fn(),
  };

  const userService = {
    findById: jest.fn(),
  };

  const config = {
    get: jest.fn((key: string) => ({ JWT_ACCESS_SECRET: ACCESS_SECRET, JWT_REFRESH_SECRET: REFRESH_SECRET })[key]),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    usersRepo.findOne.mockReset();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: getRepositoryToken(User), useValue: usersRepo },
        { provide: JwtService, useValue: jwtService },
        { provide: UserService, useValue: userService },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('register', () => {
    const valid = { email: '  Test@Example.com ', name: 'tester', password: 'plain-password' };

    it('hashes the password, normalizes the email and saves only known fields', async () => {
      usersRepo.findOne.mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed');

      const res = await service.register({ ...valid, isAdmin: true } as any);

      expect(res).toBe(true);
      expect(bcrypt.hash).toHaveBeenCalledWith('plain-password', 10);
      expect(usersRepo.save).toHaveBeenCalledWith({ email: 'test@example.com', name: 'tester', password: 'hashed' });
    });

    it('never logs the password', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
      usersRepo.findOne.mockResolvedValue(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed');

      await service.register(valid as any);

      const logged = [...logSpy.mock.calls, ...warnSpy.mock.calls, ...consoleSpy.mock.calls].flat().join(' ');
      expect(logged).not.toContain('plain-password');
      logSpy.mockRestore();
      warnSpy.mockRestore();
      consoleSpy.mockRestore();
    });

    it.each([
      [{ ...valid, email: 'not-an-email' }, 'email'],
      [{ ...valid, name: 'ab' }, 'name'],
      [{ ...valid, name: 'bad name!' }, 'name'],
      [{ ...valid, password: '123' }, 'password'],
      [{ ...valid, password: 'x'.repeat(73) }, 'password'],
    ])('rejects invalid input %#', async (input, field) => {
      const error = await service.register(input as any).catch((e) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toHaveProperty(field);
      expect(usersRepo.save).not.toHaveBeenCalled();
    });

    it('throws ConflictException when email already exists', async () => {
      usersRepo.findOne.mockImplementation(async ({ where }) => (where.email ? { id: 1 } : null));

      const error = await service.register(valid as any).catch((e) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toEqual({ email: 'Email already exists' });
    });

    it('throws ConflictException when name already exists', async () => {
      usersRepo.findOne.mockImplementation(async ({ where }) => (where.name ? { id: 2 } : null));

      const error = await service.register(valid as any).catch((e) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toEqual({ name: 'Name already exists' });
    });
  });

  describe('validateUser', () => {
    it('returns user when email exists and password matches', async () => {
      const user = { id: 1, email: 'ok@example.com', password: 'hashed' } as any;
      usersRepo.findOne.mockResolvedValue(user);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const res = await service.validateUser(' OK@example.com', 'secret');

      expect(res).toBe(user);
      expect(usersRepo.findOne).toHaveBeenCalledWith({ where: { email: 'ok@example.com' } });
      expect(bcrypt.compare).toHaveBeenCalledWith('secret', 'hashed');
    });

    it('still runs bcrypt when the user does not exist (no timing difference) and throws', async () => {
      usersRepo.findOne.mockResolvedValue(null);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.validateUser('none@example.com', 'x')).rejects.toBeInstanceOf(UnauthorizedException);
      expect(bcrypt.compare).toHaveBeenCalledTimes(1);
    });

    it('throws UnauthorizedException when password mismatch', async () => {
      usersRepo.findOne.mockResolvedValue({ id: 1, email: 'ok@example.com', password: 'hashed' });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.validateUser('ok@example.com', 'bad')).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('login', () => {
    it('signs access and refresh tokens with different secrets and token types', async () => {
      const user = { id: 42, email: 'u@example.com' } as any;
      jwtService.signAsync.mockResolvedValueOnce('access').mockResolvedValueOnce('refresh');

      const payload = await service.login(user);

      expect(payload).toEqual({ accessToken: 'access', refreshToken: 'refresh', user });
      expect(jwtService.signAsync).toHaveBeenNthCalledWith(
        1,
        { sub: 42, email: 'u@example.com', typ: 'access' },
        { secret: ACCESS_SECRET, expiresIn: '1h', algorithm: 'HS256' },
      );
      expect(jwtService.signAsync).toHaveBeenNthCalledWith(
        2,
        { sub: 42, typ: 'refresh' },
        { secret: REFRESH_SECRET, expiresIn: '28d', algorithm: 'HS256' },
      );
    });
  });

  describe('verifyRefreshToken', () => {
    it('throws UnauthorizedException when token missing', async () => {
      await expect(service.verifyRefreshToken('')).rejects.toThrow(
        new UnauthorizedException('Refresh token is missing'),
      );
    });

    it('verifies with the refresh secret and maps verification errors to UnauthorizedException', async () => {
      jwtService.verifyAsync.mockRejectedValue(new Error('invalid signature'));

      await expect(service.verifyRefreshToken('bad.token')).rejects.toThrow(
        new UnauthorizedException('Invalid refresh token'),
      );
      expect(jwtService.verifyAsync).toHaveBeenCalledWith('bad.token', {
        secret: REFRESH_SECRET,
        algorithms: ['HS256'],
      });
    });

    it('rejects tokens that are not refresh tokens', async () => {
      jwtService.verifyAsync.mockResolvedValue({ sub: 5, typ: 'access' });

      await expect(service.verifyRefreshToken('access.token')).rejects.toThrow(
        new UnauthorizedException('Invalid refresh token'),
      );
      expect(userService.findById).not.toHaveBeenCalled();
    });

    it('throws UnauthorizedException when user not found', async () => {
      jwtService.verifyAsync.mockResolvedValue({ sub: 99, typ: 'refresh' });
      userService.findById.mockResolvedValue(null);

      await expect(service.verifyRefreshToken('good.token')).rejects.toThrow(
        new UnauthorizedException('User not found'),
      );
    });

    it('returns fresh tokens when token valid and user exists', async () => {
      const user = { id: 5, email: 'x@y.z' } as any;
      jwtService.verifyAsync.mockResolvedValue({ sub: 5, typ: 'refresh' });
      userService.findById.mockResolvedValue(user);

      const expected = { accessToken: 'a', refreshToken: 'b', user } as any;
      const loginSpy = jest.spyOn(service, 'login').mockResolvedValue(expected);

      const res = await service.verifyRefreshToken('good.token');

      expect(res).toBe(expected);
      expect(loginSpy).toHaveBeenCalledWith(user);
    });
  });
});
