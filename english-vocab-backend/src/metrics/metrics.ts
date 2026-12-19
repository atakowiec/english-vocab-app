import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from 'prom-client';

/**
 * All Prometheus metrics of the API, in one registry. The metrics are module-level singletons, so any
 * service can count something with a plain import (no extra constructor dependency); the internal
 * server (metrics-server.ts) serves the registry on METRICS_PORT.
 *
 * Names start with `ev_` (English Vocab). Labels only take values from a fixed set (schema field
 * names, enums, outcomes), never user input, so the number of series stays small.
 */
export const registry = new Registry();

let defaultMetricsStarted = false;
/** Node.js process metrics (CPU, memory, heap, event-loop lag, GC). Called once on startup. */
export function startDefaultMetrics(): void {
  if (defaultMetricsStarted) return;
  defaultMetricsStarted = true;
  collectDefaultMetrics({ register: registry });
}

// --- API traffic --------------------------------------------------------------------------------

export const graphqlRequests = new Counter({
  name: 'ev_graphql_requests_total',
  help: 'GraphQL requests by top-level field, operation type and outcome',
  labelNames: ['operation', 'type', 'outcome'] as const,
  registers: [registry],
});

export const graphqlDuration = new Histogram({
  name: 'ev_graphql_request_duration_seconds',
  help: 'GraphQL request duration by top-level field and operation type',
  labelNames: ['operation', 'type'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});

// --- product events -----------------------------------------------------------------------------

export const answersTotal = new Counter({
  name: 'ev_answers_total',
  help: 'Saved answers by sub-mode, result (correct, wrong, revealed), lifebuoy use and session phase',
  labelNames: ['mode', 'result', 'hinted', 'phase'] as const,
  registers: [registry],
});

export const learningSessions = new Counter({
  name: 'ev_learning_sessions_total',
  help: 'Learning and Speed Test sessions started and played to the end',
  labelNames: ['mode', 'event'] as const,
  registers: [registry],
});

export type AuthEvent =
  | 'register'
  | 'register_conflict'
  | 'login'
  | 'login_failed'
  | 'refresh_failed'
  | 'password_changed'
  | 'password_reset_requested'
  | 'password_reset'
  | 'password_reset_failed'
  | 'account_deleted';

export const authEvents = new Counter({
  name: 'ev_auth_events_total',
  help: 'Account events: registrations, logins, failed logins, password changes and resets, deletions',
  labelNames: ['event'] as const,
  registers: [registry],
});

export function countAuthEvent(event: AuthEvent): void {
  authEvents.inc({ event });
}

// --- product state (refreshed from the database by AppStatsCollector) -----------------------------

export const usersTotal = new Gauge({ name: 'ev_users', help: 'Registered users', registers: [registry] });

export const usersRegistered = new Gauge({
  name: 'ev_users_registered',
  help: 'Users who registered in the last day, 7 days or 30 days',
  labelNames: ['window'] as const,
  registers: [registry],
});

export const usersActive = new Gauge({
  name: 'ev_users_active',
  help: 'Users who answered at least one question on the last 1, 7 or 30 calendar days',
  labelNames: ['window'] as const,
  registers: [registry],
});

export const answersToday = new Gauge({
  name: 'ev_answers_today',
  help: "Answers given today (UTC calendar day) and how many were correct, from the users' daily activity",
  labelNames: ['result'] as const,
  registers: [registry],
});

export const wordProgress = new Gauge({
  name: 'ev_word_progress',
  help: 'Words in progress over all users, by spaced-repetition stage (0 new … 4 mastered)',
  labelNames: ['stage'] as const,
  registers: [registry],
});

export const reviewsDue = new Gauge({
  name: 'ev_reviews_due',
  help: 'Learned words whose next review is due now, over all users',
  registers: [registry],
});

export const wordsTotal = new Gauge({
  name: 'ev_words',
  help: 'Words in the dictionary, banned (reported by several users) or not',
  labelNames: ['banned'] as const,
  registers: [registry],
});

export const wordReports = new Gauge({
  name: 'ev_word_reports',
  help: 'Word reports sent by users (all time)',
  registers: [registry],
});

export const sessionsActive = new Gauge({
  name: 'ev_sessions_active',
  help: 'Sessions currently open, by mode',
  labelNames: ['mode'] as const,
  registers: [registry],
});

export const hardWords = new Gauge({
  name: 'ev_hard_word_error_ratio',
  help: 'The 10 words answered wrong most often in the last 30 days (share of wrong answers, at least 5 answers)',
  labelNames: ['word'] as const,
  registers: [registry],
});

export const dbTableBytes = new Gauge({
  name: 'ev_db_table_bytes',
  help: 'Size of each database table (data and indexes) as MySQL reports it',
  labelNames: ['table'] as const,
  registers: [registry],
});

export const dbTableRows = new Gauge({
  name: 'ev_db_table_rows',
  help: 'Approximate row count of each database table (InnoDB estimate)',
  labelNames: ['table'] as const,
  registers: [registry],
});

export const statsLastSuccess = new Gauge({
  name: 'ev_stats_last_success_timestamp_seconds',
  help: 'When the product statistics were last refreshed from the database',
  registers: [registry],
});

export const statsFailures = new Counter({
  name: 'ev_stats_refresh_failures_total',
  help: 'Failed refreshes of the product statistics',
  registers: [registry],
});

export const appInfo = new Gauge({
  name: 'ev_app_info',
  help: 'Always 1; the version label is the running build (git commit)',
  labelNames: ['version'] as const,
  registers: [registry],
});

// --- MySQL (read by the API, so the server needs no separate exporter) ------------------------------

export const mysqlUp = new Gauge({
  name: 'mysql_up',
  help: '1 if the API could query MySQL at the last statistics refresh, else 0',
  registers: [registry],
});

/** SHOW GLOBAL STATUS values exported as mysql_global_status_<name in lower case>. */
export const MYSQL_STATUS_VARIABLES = [
  'Uptime',
  'Threads_connected',
  'Threads_running',
  'Questions',
  'Slow_queries',
  'Connections',
  'Aborted_connects',
  'Bytes_received',
  'Bytes_sent',
  'Innodb_buffer_pool_pages_data',
  'Innodb_buffer_pool_pages_total',
] as const;

export const mysqlStatus = new Map<string, Gauge>(
  MYSQL_STATUS_VARIABLES.map((name) => [
    name,
    new Gauge({
      name: `mysql_global_status_${name.toLowerCase()}`,
      help: `MySQL SHOW GLOBAL STATUS ${name} (counters only ever grow; use rate())`,
      registers: [registry],
    }),
  ]),
);
