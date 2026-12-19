/**
 * Validates environment variables at startup so the app refuses to boot with
 * missing or weak secrets instead of silently falling back to insecure defaults.
 */
export type AppEnv = {
  NODE_ENV: string;
  PORT: number;

  DB_HOST: string;
  DB_PORT: number;
  DB_USERNAME: string;
  DB_PASSWORD: string;
  DB_DATABASE: string;
  DB_SYNCHRONIZE: boolean;

  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;

  /** When empty, the scraper REST endpoints are disabled entirely. */
  SCRAPER_API_KEY: string;

  CORS_ORIGINS: string[];

  WORDNIK_API_KEY?: string;

  /**
   * Take the client IP for rate limits from Cloudflare's CF-Connecting-IP header. Only when every
   * request comes through Cloudflare (Tunnel); otherwise anyone could fake the header.
   */
  TRUST_CLOUDFLARE_IP: boolean;

  /**
   * Outgoing email (password reset codes). When SMTP_HOST is empty no email is sent; outside
   * production the code is written to the log instead, so the flow can be tested locally.
   */
  SMTP_HOST: string;
  SMTP_PORT: number;
  /** TLS from the start (port 465); otherwise STARTTLS is used when the server offers it. */
  SMTP_SECURE: boolean;
  SMTP_USER: string;
  SMTP_PASSWORD: string;
  MAIL_FROM: string;

  /** Minimum log level (pino): fatal, error, warn, info, debug, trace or silent. */
  LOG_LEVEL: string;
  /**
   * Port of the internal Prometheus endpoint (/metrics). Never published: only the metrics collector
   * in the same Docker network reads it, and the tunnel only forwards PORT.
   */
  METRICS_PORT: number;
  /** Shown as the version label of the app_info metric (the image's git commit). */
  APP_VERSION: string;
};

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const MIN_SECRET_LENGTH = 32;

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const errors: string[] = [];
  const str = (key: string, fallback?: string): string => {
    const value = raw[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
    if (fallback !== undefined) return fallback;
    errors.push(`${key} is required`);
    return '';
  };
  const int = (key: string, fallback: number): number => {
    const value = raw[key];
    if (value === undefined || value === '') return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed <= 0) errors.push(`${key} must be a positive integer`);
    return parsed;
  };

  const nodeEnv = str('NODE_ENV', 'development');
  const isProduction = nodeEnv === 'production';

  const accessSecret = str('JWT_ACCESS_SECRET');
  const refreshSecret = str('JWT_REFRESH_SECRET');
  for (const [key, value] of [
    ['JWT_ACCESS_SECRET', accessSecret],
    ['JWT_REFRESH_SECRET', refreshSecret],
  ] as const) {
    if (value && value.length < MIN_SECRET_LENGTH) {
      errors.push(`${key} must be at least ${MIN_SECRET_LENGTH} characters long`);
    }
  }
  if (accessSecret && accessSecret === refreshSecret) {
    errors.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different');
  }

  const synchronize = str('DB_SYNCHRONIZE', 'false').toLowerCase() === 'true';
  if (synchronize && isProduction) {
    errors.push('DB_SYNCHRONIZE must not be enabled when NODE_ENV=production');
  }

  const scraperKey = str('SCRAPER_API_KEY', '');
  if (scraperKey && scraperKey.length < MIN_SECRET_LENGTH) {
    errors.push(
      `SCRAPER_API_KEY must be at least ${MIN_SECRET_LENGTH} characters long (or empty to disable the scraper)`,
    );
  }

  const smtpHost = str('SMTP_HOST', '');
  const smtpPort = int('SMTP_PORT', 587);
  const mailFrom = str('MAIL_FROM', '');
  if (smtpHost && !mailFrom) errors.push('MAIL_FROM is required when SMTP_HOST is set');

  const logLevel = str('LOG_LEVEL', 'info').toLowerCase();
  if (!(LOG_LEVELS as readonly string[]).includes(logLevel)) {
    errors.push(`LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}`);
  }
  const port = int('PORT', 3000);
  const metricsPort = int('METRICS_PORT', 9464);
  if (metricsPort === port) errors.push('METRICS_PORT must differ from PORT');

  const env: AppEnv = {
    NODE_ENV: nodeEnv,
    PORT: port,
    DB_HOST: str('DB_HOST', 'localhost'),
    DB_PORT: int('DB_PORT', 3306),
    DB_USERNAME: str('DB_USERNAME'),
    DB_PASSWORD: str('DB_PASSWORD'),
    DB_DATABASE: str('DB_DATABASE'),
    DB_SYNCHRONIZE: synchronize,
    JWT_ACCESS_SECRET: accessSecret,
    JWT_REFRESH_SECRET: refreshSecret,
    SCRAPER_API_KEY: scraperKey,
    CORS_ORIGINS: str('CORS_ORIGINS', 'http://localhost:8081')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    WORDNIK_API_KEY: str('WORDNIK_API_KEY', ''),
    TRUST_CLOUDFLARE_IP: str('TRUST_CLOUDFLARE_IP', 'false').toLowerCase() === 'true',
    SMTP_HOST: smtpHost,
    SMTP_PORT: smtpPort,
    SMTP_SECURE: str('SMTP_SECURE', smtpPort === 465 ? 'true' : 'false').toLowerCase() === 'true',
    SMTP_USER: str('SMTP_USER', ''),
    SMTP_PASSWORD: str('SMTP_PASSWORD', ''),
    MAIL_FROM: mailFrom,
    LOG_LEVEL: logLevel,
    METRICS_PORT: metricsPort,
    APP_VERSION: str('APP_VERSION', 'dev'),
  };

  if (errors.length) {
    throw new Error(`Invalid environment configuration (see .env-example):\n - ${errors.join('\n - ')}`);
  }

  return env;
}
