import { randomUUID } from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import type { Params } from 'nestjs-pino';
import { stdTimeFunctions } from 'pino';
import type { GqlRequestInfo } from '../metrics/graphql-metrics.plugin';

type Req = IncomingMessage & GqlRequestInfo & { user?: { id?: number }; id?: unknown };

/** Fields that must never reach the logs. */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.refreshToken',
  '*.accessToken',
  '*.code',
];

/** Log level of a finished request: health checks are silent, failures stand out. */
export function requestLogLevel(req: Req, res: ServerResponse, error?: Error) {
  if (req.gqlOperation === 'hello') return 'silent';
  if (error || res.statusCode >= 500 || req.gqlOutcome === 'server_error') return 'error';
  if (res.statusCode >= 400 || req.gqlOutcome === 'client_error' || req.gqlOutcome === 'rate_limited') return 'warn';
  return 'info';
}

/**
 * Structured logs (pino): one JSON object per line in production, which the collector ships to Loki
 * with `level` as a label; readable colored lines in development. Each request is logged once when
 * it finishes, with its GraphQL operation, outcome, duration and user id.
 */
export function loggerParams(options: { level: string; production: boolean }): Params {
  return {
    pinoHttp: {
      level: options.level,
      transport: options.production
        ? undefined
        : { target: 'pino-pretty', options: { singleLine: true, translateTime: 'HH:MM:ss.l', ignore: 'pid,hostname' } },
      formatters: { level: (label: string) => ({ level: label }) },
      // ISO time instead of epoch milliseconds; no pid/hostname (always the same in a container).
      timestamp: stdTimeFunctions.isoTime,
      base: undefined,
      redact: { paths: REDACT_PATHS, censor: '[redacted]' },
      // Cloudflare's ray id ties a log line to the request in Cloudflare's own logs.
      genReqId: (req) => {
        const ray = req.headers['cf-ray'];
        return typeof ray === 'string' && ray ? ray : randomUUID();
      },
      serializers: {
        req: (req: { id?: unknown; method?: string; url?: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url,
        }),
        res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
      },
      customProps: (req) => {
        const r = req as Req;
        return { operation: r.gqlOperation, outcome: r.gqlOutcome, userId: r.user?.id };
      },
      customLogLevel: (req, res, error) => requestLogLevel(req, res, error),
      customSuccessMessage: (req, res, responseTime) => {
        const r = req as Req;
        const what = r.gqlOperation ? `${r.gqlOperation} (${r.gqlOutcome})` : `${req.method} ${req.url}`;
        return `${what} ${res.statusCode} in ${Math.round(responseTime)}ms`;
      },
      customErrorMessage: (req, res, error) => `${req.method} ${req.url} failed: ${error.message}`,
    },
  };
}
