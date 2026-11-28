import { BadRequestException } from '@nestjs/common';
import { createValidationPipe } from '../../config/validation';
import { RegisterInput } from './register.input';
import { LoginInput } from './login.input';

describe('auth input validation (global ValidationPipe)', () => {
  const pipe = createValidationPipe();
  const run = (metatype: any, value: object) => pipe.transform(value, { type: 'body', metatype });
  const fieldErrors = async (metatype: any, value: object) => {
    const error = await run(metatype, value).catch((e) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    return (error as BadRequestException).getResponse();
  };

  const valid = { email: '  Test@Example.com ', name: ' tester ', password: 'secret1' };

  it('accepts valid input and normalizes email and name', async () => {
    const input = await run(RegisterInput, valid);

    expect(input).toBeInstanceOf(RegisterInput);
    expect(input).toEqual({ email: 'test@example.com', name: 'tester', password: 'secret1' });
  });

  it('returns one message per invalid field, in the shape the app forms display', async () => {
    await expect(fieldErrors(RegisterInput, { email: 'nope', name: 'ab', password: '123' })).resolves.toEqual({
      email: 'Invalid email address',
      name: 'Username must be between 3 and 32 characters long',
      password: 'Password must be at least 6 characters long',
    });
  });

  it.each([
    [{ ...valid, name: 'bad name!' }, 'name'],
    [{ ...valid, name: 'x'.repeat(33) }, 'name'],
    [{ ...valid, email: `${'a'.repeat(250)}@x.com` }, 'email'],
    [{ ...valid, password: 'ł'.repeat(37) }, 'password'], // 74 bytes
  ])('rejects %j', async (input, field) => {
    await expect(fieldErrors(RegisterInput, input)).resolves.toHaveProperty(field);
  });

  it('allows Polish letters in usernames', async () => {
    await expect(run(RegisterInput, { ...valid, name: 'Łukasz_ż' })).resolves.toMatchObject({ name: 'Łukasz_ż' });
  });

  it('requires login fields and lowercases the email', async () => {
    await expect(fieldErrors(LoginInput, { email: '', password: '' })).resolves.toEqual({
      email: 'Email is required',
      password: 'Password is required',
    });
    await expect(run(LoginInput, { email: ' A@B.c ', password: 'x' })).resolves.toMatchObject({ email: 'a@b.c' });
  });

  it('does not touch primitive args such as the refresh token string', async () => {
    await expect(pipe.transform('some.token', { type: 'body', metatype: String })).resolves.toBe('some.token');
  });
});
