import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { DataSourceOptions } from 'typeorm';
import { User } from '../user/user.entity';
import WordStatus from '../scrapper/word-status.entity';
import WordEntity from '../words/dto/word.entity';
import LearnEntry from '../learn-status/entity/learn-entry.entity';
import LearningSession from '../learn-status/entity/learning-session.entity';
import WordProgress from '../learn-status/entity/word-progress.entity';
import { WordReport } from '../words/dto/word-report.entity';
import DailyActivity from '../learn-status/entity/daily-activity.entity';
import UserAchievement from '../achievements/user-achievement.entity';

/** Every entity, in one place for the app and the migration CLI. */
export const ENTITIES = [
  User,
  WordStatus,
  WordEntity,
  LearnEntry,
  LearningSession,
  WordProgress,
  WordReport,
  DailyActivity,
  UserAchievement,
];

export type DbEnv = {
  DB_HOST: string;
  DB_PORT: number;
  DB_USERNAME: string;
  DB_PASSWORD: string;
  DB_DATABASE: string;
  DB_SYNCHRONIZE: boolean;
};

/**
 * Connection options shared by the app (TypeOrmModule) and the CLI (migrations, seeds).
 * Migrations are compiled with the app, so they are loaded from the build output.
 */
export function buildDataSourceOptions(env: DbEnv): DataSourceOptions {
  return {
    type: 'mysql',
    host: env.DB_HOST,
    port: env.DB_PORT,
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    database: env.DB_DATABASE,
    charset: 'utf8mb4',
    // Dates are written and read as UTC, whatever the time zone of the app or database server.
    // "Today" for a user is computed in their own time zone (see utils/timezone.util.ts).
    timezone: 'Z',
    entities: ENTITIES,
    migrations: [join(__dirname, '..', 'migrations', '*.js')],
    migrationsTableName: 'migrations',
    // Only for throwaway local databases; env validation refuses it in production.
    synchronize: env.DB_SYNCHRONIZE,
  };
}

/** Reads only the database settings, so the CLI works without the app's other secrets. */
export function readDbEnv(raw: Record<string, string | undefined> = process.env): DbEnv {
  const missing = ['DB_HOST', 'DB_USERNAME', 'DB_PASSWORD', 'DB_DATABASE'].filter((key) => !raw[key]?.trim());
  if (missing.length) {
    throw new Error(`Missing database settings: ${missing.join(', ')} (see english-vocab-backend/.env-example)`);
  }
  const port = Number(raw.DB_PORT ?? 3306);
  if (!Number.isInteger(port) || port <= 0) throw new Error('DB_PORT must be a positive integer');

  return {
    DB_HOST: raw.DB_HOST!.trim(),
    DB_PORT: port,
    DB_USERNAME: raw.DB_USERNAME!.trim(),
    DB_PASSWORD: raw.DB_PASSWORD!,
    DB_DATABASE: raw.DB_DATABASE!.trim(),
    DB_SYNCHRONIZE: false, // the CLI never syncs; that's what migrations are for
  };
}

/** english-vocab-backend/, found from the source (ts-jest) or the build output (dist/src/...). */
export function backendRoot(): string {
  let dir = __dirname;
  while (!existsSync(join(dir, 'package.json'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error('Could not find english-vocab-backend/package.json');
    dir = parent;
  }
  return dir;
}

/** Loads english-vocab-backend/.env for CLI runs (variables already set in the shell win). */
export function loadEnvFile(): void {
  const file = join(backendRoot(), '.env');
  if (existsSync(file)) process.loadEnvFile(file);
}
