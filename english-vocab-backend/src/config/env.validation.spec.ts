import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const valid = {
    DB_USERNAME: 'user',
    DB_PASSWORD: 'password',
    DB_DATABASE: 'english_vocab_app',
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'r'.repeat(32),
  };

  it('accepts a valid configuration and applies defaults', () => {
    const env = validateEnv(valid);

    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      DB_HOST: 'localhost',
      DB_PORT: 3306,
      DB_SYNCHRONIZE: false,
      SCRAPER_API_KEY: '',
      CORS_ORIGINS: ['http://localhost:8081'],
      SMTP_HOST: '',
      SMTP_PORT: 587,
      SMTP_SECURE: false,
    });
  });

  it('needs MAIL_FROM when email is configured and uses TLS on port 465', () => {
    expect(() => validateEnv({ ...valid, SMTP_HOST: 'smtp.test' })).toThrow('MAIL_FROM is required');

    const env = validateEnv({ ...valid, SMTP_HOST: 'smtp.test', SMTP_PORT: '465', MAIL_FROM: 'App <app@test>' });
    expect(env).toMatchObject({
      SMTP_HOST: 'smtp.test',
      SMTP_PORT: 465,
      SMTP_SECURE: true,
      MAIL_FROM: 'App <app@test>',
    });
  });

  it('parses comma separated CORS origins and DB_SYNCHRONIZE', () => {
    const env = validateEnv({ ...valid, CORS_ORIGINS: 'http://a.test, http://b.test', DB_SYNCHRONIZE: 'true' });

    expect(env.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
    expect(env.DB_SYNCHRONIZE).toBe(true);
  });

  it.each([
    ['missing JWT secrets', { ...valid, JWT_ACCESS_SECRET: undefined }, 'JWT_ACCESS_SECRET is required'],
    ['short JWT secret', { ...valid, JWT_REFRESH_SECRET: 'short' }, 'JWT_REFRESH_SECRET must be at least'],
    ['identical JWT secrets', { ...valid, JWT_REFRESH_SECRET: valid.JWT_ACCESS_SECRET }, 'must be different'],
    ['missing DB password', { ...valid, DB_PASSWORD: '' }, 'DB_PASSWORD is required'],
    ['synchronize in production', { ...valid, NODE_ENV: 'production', DB_SYNCHRONIZE: 'true' }, 'DB_SYNCHRONIZE'],
    ['short scraper key', { ...valid, SCRAPER_API_KEY: 'abc' }, 'SCRAPER_API_KEY must be at least'],
    ['invalid port', { ...valid, PORT: 'abc' }, 'PORT must be a positive integer'],
  ])('rejects %s', (_name, env, message) => {
    expect(() => validateEnv(env)).toThrow(message);
  });
});
