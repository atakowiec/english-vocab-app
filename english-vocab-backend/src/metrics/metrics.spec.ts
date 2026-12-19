// @nestjs/config is ESM-only; Jest can only require() it on Node >= 24.9, so stub it here.
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));

import { parse, OperationDefinitionNode } from 'graphql';
import { Logger } from '@nestjs/common';
import { AddressInfo } from 'net';
import { classifyErrors, graphqlMetricsPlugin, operationLabel } from './graphql-metrics.plugin';
import { AppStatsCollector } from './app-stats.collector';
import { answerLabels } from './metrics.module';
import { startMetricsServer } from './metrics-server';
import { graphqlRequests, registry, reviewsDue, usersActive, wordProgress, hardWords, statsFailures } from './metrics';
import { requestLogLevel } from '../config/logger';
import { LearningPhase, LearningSubMode } from '../app.types';
import { ScoredAnswer } from '../learn-status/dto/given-answer.input';

const op = (query: string) => parse(query).definitions[0] as OperationDefinitionNode;
const value = async (name: string, labels: Record<string, string> = {}) => {
  const metric = (await registry.getMetricsAsJSON()).find((m) => m.name === name);
  return metric?.values.find((v) => Object.entries(labels).every(([k, l]) => v.labels[k] === l))?.value;
};

describe('graphql metrics plugin', () => {
  it('labels a request by its first top-level field, never the client-chosen name', () => {
    expect(operationLabel(op('mutation Anything { saveAnswers(sessionId: 1, answers: []) }'))).toEqual({
      operation: 'saveAnswers',
      type: 'mutation',
    });
    expect(operationLabel(op('{ hello }'))).toEqual({ operation: 'hello', type: 'query' });
    expect(operationLabel(undefined)).toEqual({ operation: 'invalid', type: 'unknown' });
  });

  it.each([
    [undefined, 'ok'],
    [[], 'ok'],
    [[{ extensions: { code: 'UNAUTHORIZED', status: 401 } }], 'client_error'],
    [[{ extensions: { code: 'GRAPHQL_VALIDATION_FAILED' } }], 'client_error'],
    [[{ extensions: { code: 'TOO_MANY_REQUESTS', status: 429 } }], 'rate_limited'],
    [[{ extensions: { code: 'INTERNAL_SERVER_ERROR' } }], 'server_error'],
    [[{ extensions: { code: 'BAD_REQUEST' } }, { extensions: {} }], 'server_error'],
  ])('classifies errors %j as %s', (errors, outcome) => {
    expect(classifyErrors(errors as never)).toBe(outcome);
  });

  it('counts a finished request and tells the logger what it was', async () => {
    const before = (await value('ev_graphql_requests_total', { operation: 'getWords', outcome: 'ok' })) ?? 0;
    const req: Record<string, unknown> = {};
    const hooks = await graphqlMetricsPlugin().requestDidStart!({} as never);
    await hooks!.willSendResponse!({
      operation: op('query { getWords(mode: LEARNING) { word { id } } }'),
      response: { body: { kind: 'single', singleResult: { data: {} } } },
      contextValue: { req },
    } as never);

    expect(await value('ev_graphql_requests_total', { operation: 'getWords', outcome: 'ok' })).toBe(before + 1);
    expect(req).toEqual({ gqlOperation: 'getWords', gqlOutcome: 'ok' });
    expect(graphqlRequests).toBeDefined();
  });
});

describe('answerLabels', () => {
  const answer = (overrides: Partial<ScoredAnswer>) =>
    ({
      learnMode: LearningSubMode.TEST,
      correct: true,
      revealed: false,
      hintsUsed: 0,
      phase: null,
      ...overrides,
    }) as ScoredAnswer;

  it('maps an answer to fixed label values', () => {
    expect(answerLabels(answer({}))).toEqual({ mode: 'TEST', result: 'correct', hinted: 'false', phase: 'none' });
    expect(answerLabels(answer({ correct: false, hintsUsed: 2, phase: LearningPhase.PRACTICE }))).toEqual({
      mode: 'TEST',
      result: 'wrong',
      hinted: 'true',
      phase: 'PRACTICE',
    });
    expect(answerLabels(answer({ correct: false, revealed: true })).result).toBe('revealed');
  });
});

describe('AppStatsCollector', () => {
  const rows: Record<string, unknown[]> = {
    'FROM `user`': [{ total: '12', d1: '1', d7: '3', d30: '9' }],
    daily_activity: [{ d1: '2', d7: '5', d30: '8', answers: '140', correct: '101' }],
    'GROUP BY stage': [
      { stage: 0, n: '40' },
      { stage: 4, n: '7' },
    ],
    'nextReviewAt <= NOW()': [{ n: '6' }],
    'FROM word GROUP BY banned': [{ banned: 0, n: '14000' }],
    word_report: [{ n: '3' }],
    learning_session: [{ mode: 'LEARNING', n: '2' }],
    learn_entry: [{ word: 'abandon', wrong: '4', total: '5' }],
    information_schema: [{ name: 'learn_entry', bytes: '65536', rows: '900' }],
    'SHOW GLOBAL STATUS': [
      { Variable_name: 'Questions', Value: '5120' },
      { Variable_name: 'Threads_connected', Value: '3' },
      { Variable_name: 'Something_else', Value: '1' },
    ],
  };
  const dataSource = {
    query: jest.fn((sql: string) => {
      const key = Object.keys(rows).find((k) => sql.includes(k)) ?? 'none';
      return Promise.resolve(rows[key] ?? []);
    }),
  };

  beforeEach(() => jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('refreshes the gauges from the database', async () => {
    await new AppStatsCollector(dataSource as never).refresh();

    expect(await value('ev_users')).toBe(12);
    expect(await value('ev_users_active', { window: '7d' })).toBe(5);
    expect(await value('ev_answers_today', { result: 'correct' })).toBe(101);
    expect(await value('ev_word_progress', { stage: '4' })).toBe(7);
    expect(await value('ev_reviews_due')).toBe(6);
    expect(await value('ev_words', { banned: 'true' })).toBe(0);
    expect(await value('ev_sessions_active', { mode: 'LEARNING' })).toBe(2);
    expect(await value('ev_hard_word_error_ratio', { word: 'abandon' })).toBeCloseTo(0.8);
    expect(await value('ev_db_table_bytes', { table: 'learn_entry' })).toBe(65536);
    expect(await value('mysql_up')).toBe(1);
    expect(await value('mysql_global_status_questions')).toBe(5120);
    expect(await value('mysql_global_status_threads_connected')).toBe(3);
    expect([usersActive, wordProgress, reviewsDue, hardWords]).toHaveLength(4);
  });

  it('counts a failed refresh and keeps the old values', async () => {
    const failures = (await value('ev_stats_refresh_failures_total')) ?? 0;
    const broken = { query: jest.fn().mockRejectedValue(new Error('db down')) };

    await new AppStatsCollector(broken as never).refresh();

    expect(await value('ev_stats_refresh_failures_total')).toBe(failures + 1);
    expect(await value('ev_users')).toBe(12);
    expect(await value('mysql_up')).toBe(0);
    expect(statsFailures).toBeDefined();
  });
});

describe('metrics server', () => {
  it('serves /metrics and nothing else', async () => {
    const server = await startMetricsServer(registry, 0, '127.0.0.1');
    const { port } = server.address() as AddressInfo;
    try {
      const metrics = await fetch(`http://127.0.0.1:${port}/metrics`);
      expect(metrics.status).toBe(200);
      expect(await metrics.text()).toContain('ev_graphql_requests_total');
      expect((await fetch(`http://127.0.0.1:${port}/graphql`)).status).toBe(404);
    } finally {
      server.close();
    }
  });
});

describe('requestLogLevel', () => {
  const res = (statusCode: number) => ({ statusCode }) as never;

  it('silences health checks and raises failures', () => {
    expect(requestLogLevel({ gqlOperation: 'hello' } as never, res(200))).toBe('silent');
    expect(requestLogLevel({ gqlOperation: 'getWords', gqlOutcome: 'ok' } as never, res(200))).toBe('info');
    expect(requestLogLevel({ gqlOutcome: 'client_error' } as never, res(200))).toBe('warn');
    expect(requestLogLevel({ gqlOutcome: 'rate_limited' } as never, res(200))).toBe('warn');
    expect(requestLogLevel({ gqlOutcome: 'server_error' } as never, res(200))).toBe('error');
    expect(requestLogLevel({} as never, res(502))).toBe('error');
  });
});
