import { Global, Injectable, Logger, Module, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import { Server } from 'http';
import { AppEnv } from '../config/env.validation';
import { ScoredAnswer } from '../learn-status/dto/given-answer.input';
import { User } from '../user/user.entity';
import { AppStatsCollector } from './app-stats.collector';
import { answersTotal, appInfo, registry, startDefaultMetrics } from './metrics';
import { startMetricsServer } from './metrics-server';

/** Turns a saved answer into ev_answers_total labels. */
export function answerLabels(answer: ScoredAnswer) {
  return {
    mode: answer.learnMode,
    result: answer.revealed ? 'revealed' : answer.correct ? 'correct' : 'wrong',
    hinted: answer.hintsUsed > 0 ? 'true' : 'false',
    phase: answer.phase ?? 'none',
  };
}

/** Counts saved answers (the event is emitted once per accepted batch). */
@Injectable()
export class AnswerMetricsListener {
  @OnEvent('words.learned')
  countAnswers(_user: User, answers: ScoredAnswer[]) {
    for (const answer of answers) answersTotal.inc(answerLabels(answer));
  }
}

/**
 * Prometheus metrics: Node.js process metrics, counters fed from app events, product statistics
 * (AppStatsCollector) and the internal /metrics server on METRICS_PORT.
 */
@Global()
@Module({
  providers: [AppStatsCollector, AnswerMetricsListener],
})
export class MetricsModule implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(MetricsModule.name);
  private server: Server | null = null;

  constructor(private readonly config: ConfigService<AppEnv, true>) {
    // empty
  }

  async onApplicationBootstrap() {
    startDefaultMetrics();
    appInfo.set({ version: this.config.get('APP_VERSION', { infer: true }) }, 1);

    const port = this.config.get('METRICS_PORT', { infer: true });
    try {
      this.server = await startMetricsServer(registry, port);
      this.logger.log(`Metrics on :${port}/metrics`);
    } catch (error) {
      // The API keeps working without metrics (e.g. the port is taken in local development).
      this.logger.warn(`Could not start the metrics server on :${port}: ${(error as Error).message}`);
    }
  }

  onApplicationShutdown() {
    this.server?.close();
  }
}
