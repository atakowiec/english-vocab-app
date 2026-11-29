// @nestjs/config is ESM-only; Jest can only require() it on Node >= 24.9, so stub it here.
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));

import { BadRequestException, ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AccountService, RESET_CODE_MAX_ATTEMPTS } from './account.service';
import { User } from '../user/user.entity';
import LearnEntry from '../learn-status/entity/learn-entry.entity';

const PASSWORD = 'secret123';

describe('AccountService', () => {
  let user: User;
  let repo: {
    findOne: jest.Mock;
    update: jest.Mock;
    increment: jest.Mock;
    exists: jest.Mock;
    manager: { transaction: jest.Mock };
  };
  let manager: { delete: jest.Mock };
  let authService: { login: jest.Mock };
  let mailService: { send: jest.Mock };
  let service: AccountService;

  beforeAll(async () => {
    user = {
      id: 7,
      email: 'u@example.com',
      name: 'john',
      password: await bcrypt.hash(PASSWORD, 4),
      tokenVersion: 2,
      passwordResetHash: null,
      passwordResetExpiresAt: null,
      passwordResetAttempts: 0,
    } as User;
  });

  beforeEach(() => {
    manager = { delete: jest.fn() };
    repo = {
      findOne: jest.fn(),
      update: jest.fn(),
      increment: jest.fn(),
      exists: jest.fn().mockResolvedValue(false),
      manager: { transaction: jest.fn((work: (m: typeof manager) => Promise<void>) => work(manager)) },
    };
    authService = { login: jest.fn((u: User) => Promise.resolve({ accessToken: 'a', refreshToken: 'r', user: u })) };
    mailService = { send: jest.fn() };
    service = new AccountService(repo as any, authService as any, mailService as any);
  });

  describe('changePassword', () => {
    it('rejects a wrong current password', async () => {
      await expect(service.changePassword(user, 'wrong', 'newpass1')).rejects.toThrow(BadRequestException);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('stores the new hash, bumps the token version and returns new tokens', async () => {
      const result = await service.changePassword(user, PASSWORD, 'newpass1');

      const changes = repo.update.mock.calls[0][1];
      expect(changes.tokenVersion).toBe(3);
      await expect(bcrypt.compare('newpass1', changes.password)).resolves.toBe(true);
      expect(result.user.tokenVersion).toBe(3);
    });
  });

  it('changeUsername rejects a name that is taken', async () => {
    repo.exists.mockResolvedValue(true);
    await expect(service.changeUsername(user, 'mike')).rejects.toThrow(ConflictException);
  });

  describe('deleteAccount', () => {
    it('needs the right password', async () => {
      await expect(service.deleteAccount(user, 'wrong')).rejects.toThrow(BadRequestException);
      expect(manager.delete).not.toHaveBeenCalled();
    });

    it('deletes the answers and then the user in one transaction', async () => {
      await expect(service.deleteAccount(user, PASSWORD)).resolves.toBe(true);
      expect(manager.delete).toHaveBeenNthCalledWith(1, LearnEntry, { user: { id: 7 } });
      expect(manager.delete).toHaveBeenNthCalledWith(2, User, { id: 7 });
    });
  });

  describe('password reset', () => {
    it('answers the same for unknown emails and sends nothing', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.requestPasswordReset('nobody@example.com')).resolves.toBe(true);
      expect(mailService.send).not.toHaveBeenCalled();
    });

    it('emails a 6-digit code and stores only its hash', async () => {
      repo.findOne.mockResolvedValue(user);
      await service.requestPasswordReset(user.email);

      const code = /\b(\d{6})\b/.exec(mailService.send.mock.calls[0][0].text)![1];
      const stored = repo.update.mock.calls[0][1];
      expect(stored.passwordResetHash).not.toContain(code);
      await expect(bcrypt.compare(code, stored.passwordResetHash)).resolves.toBe(true);
      expect(stored.passwordResetExpiresAt.getTime()).toBeGreaterThan(Date.now());
    });

    const pending = async (overrides: Partial<User> = {}) =>
      ({
        ...user,
        passwordResetHash: await bcrypt.hash('123456', 4),
        passwordResetExpiresAt: new Date(Date.now() + 60_000),
        passwordResetAttempts: 0,
        ...overrides,
      }) as User;

    it('counts a wrong code', async () => {
      repo.findOne.mockResolvedValue(await pending());
      await expect(service.resetPassword(user.email, '000000', 'newpass1')).rejects.toThrow(BadRequestException);
      expect(repo.increment).toHaveBeenCalledWith({ id: 7 }, 'passwordResetAttempts', 1);
    });

    it('rejects expired codes and codes with too many wrong attempts', async () => {
      repo.findOne.mockResolvedValue(await pending({ passwordResetExpiresAt: new Date(Date.now() - 1000) }));
      await expect(service.resetPassword(user.email, '123456', 'newpass1')).rejects.toThrow(BadRequestException);

      repo.findOne.mockResolvedValue(await pending({ passwordResetAttempts: RESET_CODE_MAX_ATTEMPTS }));
      await expect(service.resetPassword(user.email, '123456', 'newpass1')).rejects.toThrow(BadRequestException);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('sets the password, clears the code and signs the user in', async () => {
      repo.findOne.mockResolvedValue(await pending());
      const result = await service.resetPassword(user.email, '123456', 'newpass1');

      const changes = repo.update.mock.calls[0][1];
      expect(changes).toMatchObject({ passwordResetHash: null, passwordResetExpiresAt: null, tokenVersion: 3 });
      expect(result.accessToken).toBe('a');
    });
  });
});
