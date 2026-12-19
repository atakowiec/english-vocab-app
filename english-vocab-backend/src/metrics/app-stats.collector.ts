import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  answersToday,
  dbTableBytes,
  dbTableRows,
  hardWords,
  MYSQL_STATUS_VARIABLES,
  mysqlStatus,
  mysqlUp,
  reviewsDue,
  sessionsActive,
  statsFailures,
  statsLastSuccess,
  usersActive,
  usersRegistered,
  usersTotal,
  wordProgress,
  wordReports,
  wordsTotal,
} from './metrics';

/** How often the product statistics are refreshed. */
export const STATS_INTERVAL_MS = 60_000;
/** The hardest-words query scans 30 days of answers, so it (and the table sizes) run every 5th refresh. */
export const HARD_WORDS_EVERY = 5;
const WINDOWS = [1, 7, 30] as const;

type Row = Record<string, string | number | null>;
const num = (value: string | number | null | undefined): number => Number(value ?? 0);

/**
 * Product statistics as Prometheus gauges: users, activity, answers today, learning progress,
 * reviews due, dictionary and reports. A few small aggregate queries, once a minute, so Grafana
 * never needs access to the database itself. Times are UTC (the database runs in UTC).
 */
@Injectable()
export class AppStatsCollector implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(AppStatsCollector.name);
  private timer: NodeJS.Timeout | null = null;
  private ticks = 0;
  private running = false;

  constructor(private readonly dataSource: DataSource) {
    // empty
  }

  onApplicationBootstrap() {
    void this.refresh();
    this.timer = setInterval(() => void this.refresh(), STATS_INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Refreshes every gauge; a failure is counted and logged, and the old values stay. */
  async refresh(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.collectMysql();
      await this.collectCore();
      if (this.ticks % HARD_WORDS_EVERY === 0) {
        await this.collectHardWords();
        await this.collectTableSizes();
      }
      this.ticks++;
      statsLastSuccess.set(Date.now() / 1000);
    } catch (error) {
      statsFailures.inc();
      this.logger.warn(`Could not refresh the product statistics: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private async query(sql: string): Promise<Row[]> {
    return this.dataSource.query<Row[]>(sql);
  }

  /** mysql_up and a few SHOW GLOBAL STATUS values (no special privilege needed). */
  private async collectMysql(): Promise<void> {
    let rows: Row[];
    try {
      rows = await this.query(
        `SHOW GLOBAL STATUS WHERE Variable_name IN (${MYSQL_STATUS_VARIABLES.map((v) => `'${v}'`).join(', ')})`,
      );
    } catch (error) {
      mysqlUp.set(0);
      throw error;
    }
    mysqlUp.set(1);
    for (const row of rows) mysqlStatus.get(String(row.Variable_name))?.set(num(row.Value));
  }

  private async collectCore(): Promise<void> {
    const [users] = await this.query(`
      SELECT COUNT(*) AS total,
             SUM(createdAt >= NOW() - INTERVAL 1 DAY) AS d1,
             SUM(createdAt >= NOW() - INTERVAL 7 DAY) AS d7,
             SUM(createdAt >= NOW() - INTERVAL 30 DAY) AS d30
      FROM \`user\``);
    usersTotal.set(num(users?.total));
    usersRegistered.set({ window: '1d' }, num(users?.d1));
    usersRegistered.set({ window: '7d' }, num(users?.d7));
    usersRegistered.set({ window: '30d' }, num(users?.d30));

    // daily_activity.day is the user's local calendar day; good enough for a 1/7/30-day window.
    // Frozen days (covered by a streak freeze) are not activity.
    const [active] = await this.query(`
      SELECT COUNT(DISTINCT CASE WHEN day >= CURDATE() THEN userId END) AS d1,
             COUNT(DISTINCT CASE WHEN day >= CURDATE() - INTERVAL 6 DAY THEN userId END) AS d7,
             COUNT(DISTINCT userId) AS d30,
             COALESCE(SUM(CASE WHEN day = CURDATE() THEN answers END), 0) AS answers,
             COALESCE(SUM(CASE WHEN day = CURDATE() THEN correctAnswers END), 0) AS correct
      FROM daily_activity
      WHERE frozen = 0 AND day >= CURDATE() - INTERVAL 29 DAY`);
    for (const window of WINDOWS) usersActive.set({ window: `${window}d` }, num(active?.[`d${window}`]));
    answersToday.set({ result: 'all' }, num(active?.answers));
    answersToday.set({ result: 'correct' }, num(active?.correct));

    const stages = await this.query('SELECT stage, COUNT(*) AS n FROM word_progress GROUP BY stage');
    wordProgress.reset();
    for (const row of stages) wordProgress.set({ stage: String(row.stage) }, num(row.n));

    const [due] = await this.query(
      'SELECT COUNT(*) AS n FROM word_progress WHERE stage >= 1 AND nextReviewAt IS NOT NULL AND nextReviewAt <= NOW()',
    );
    reviewsDue.set(num(due?.n));

    const words = await this.query('SELECT banned, COUNT(*) AS n FROM word GROUP BY banned');
    wordsTotal.reset();
    wordsTotal.set({ banned: 'false' }, 0);
    wordsTotal.set({ banned: 'true' }, 0);
    for (const row of words) wordsTotal.set({ banned: num(row.banned) ? 'true' : 'false' }, num(row.n));

    const [reports] = await this.query('SELECT COUNT(*) AS n FROM word_report');
    wordReports.set(num(reports?.n));

    const sessions = await this.query(
      'SELECT mode, COUNT(*) AS n FROM learning_session WHERE active = 1 GROUP BY mode',
    );
    sessionsActive.reset();
    for (const row of sessions) sessionsActive.set({ mode: String(row.mode) }, num(row.n));
  }

  /** Table sizes; information_schema only lists this database's tables for the app's user. */
  private async collectTableSizes(): Promise<void> {
    const rows = await this.query(`
      SELECT table_name AS name, data_length + index_length AS bytes, table_rows AS \`rows\`
      FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'`);
    dbTableBytes.reset();
    dbTableRows.reset();
    for (const row of rows) {
      dbTableBytes.set({ table: String(row.name) }, num(row.bytes));
      dbTableRows.set({ table: String(row.name) }, num(row.rows));
    }
  }

  private async collectHardWords(): Promise<void> {
    const rows = await this.query(`
      SELECT w.word_en AS word, SUM(e.correct = 0) AS wrong, COUNT(*) AS total
      FROM learn_entry e
      JOIN word w ON w.id = e.wordId
      WHERE e.date >= NOW() - INTERVAL 30 DAY
      GROUP BY e.wordId, w.word_en
      HAVING total >= 5 AND wrong > 0
      ORDER BY wrong / total DESC, total DESC
      LIMIT 10`);
    hardWords.reset();
    for (const row of rows) hardWords.set({ word: String(row.word) }, num(row.wrong) / num(row.total));
  }
}
