import { MigrationInterface, QueryRunner } from 'typeorm';
import { convertDatetimes, DatetimeColumn } from '../utils/convert-datetimes';

/**
 * Datetimes used to be written in the app server's local time (the driver's default). From now
 * on they are UTC (driver option timezone: 'Z'). This moves the existing values to UTC and adds
 * the user's time zone, used to compute "today".
 *
 * DB_LEGACY_TIMEZONE is the time zone the app server ran in until now (default Europe/Warsaw);
 * set it to UTC if it already ran in UTC, and nothing is shifted.
 */
const COLUMNS: DatetimeColumn[] = [
  { table: 'learn_entry', column: 'date' },
  { table: 'learning_session', column: 'session_start' },
  { table: 'word_progress', column: 'nextReviewAt' },
  { table: 'word_progress', column: 'lastSeenAt' },
  { table: 'user', column: 'passwordResetExpiresAt' },
  { table: 'word_report', column: 'createdAt' },
];

const legacyTimezone = () => process.env.DB_LEGACY_TIMEZONE?.trim() || 'Europe/Warsaw';

export class UtcTimes1795990814542 implements MigrationInterface {
  name = 'UtcTimes1795990814542';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE \`user\`
            ADD \`timezone\` varchar(64) NOT NULL DEFAULT 'Europe/Warsaw'
        `);
    await convertDatetimes(queryRunner, COLUMNS, legacyTimezone(), 'toUtc');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await convertDatetimes(queryRunner, COLUMNS, legacyTimezone(), 'fromUtc');
    await queryRunner.query(`
            ALTER TABLE \`user\` DROP COLUMN \`timezone\`
        `);
  }
}
