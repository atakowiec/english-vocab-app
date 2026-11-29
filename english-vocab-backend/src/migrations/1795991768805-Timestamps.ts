import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Created/updated timestamps on users, words and word progress, and when a session ended.
 * Existing rows get the best value known: a user's first session, the first answer to a word,
 * a session's last answer. UTC_TIMESTAMP() is used for "now", so the result doesn't depend on the
 * database session's time zone.
 */
export class Timestamps1795991768805 implements MigrationInterface {
  name = 'Timestamps1795991768805';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE \`word\`
            ADD \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        `);
    await queryRunner.query(`
            ALTER TABLE \`word\`
            ADD \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)
        `);
    await queryRunner.query(`
            ALTER TABLE \`learning_session\`
            ADD \`endedAt\` datetime NULL
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\`
            ADD \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\`
            ADD \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)
        `);
    await queryRunner.query(`
            ALTER TABLE \`word_progress\`
            ADD \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        `);
    await queryRunner.query(`
            ALTER TABLE \`word_progress\`
            ADD \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)
        `);

    // Backfill existing rows.
    await queryRunner.query(`
            UPDATE \`word\` SET \`createdAt\` = UTC_TIMESTAMP(6), \`updatedAt\` = UTC_TIMESTAMP(6)
        `);
    await queryRunner.query(`
            UPDATE \`user\` u
            LEFT JOIN (SELECT \`userId\`, MIN(\`session_start\`) AS first FROM \`learning_session\` GROUP BY \`userId\`) s
                ON s.\`userId\` = u.\`id\`
            SET u.\`createdAt\` = COALESCE(s.first, UTC_TIMESTAMP(6)), u.\`updatedAt\` = UTC_TIMESTAMP(6)
        `);
    await queryRunner.query(`
            UPDATE \`word_progress\` p
            LEFT JOIN (
                SELECT \`userId\`, \`wordId\`, MIN(\`date\`) AS first FROM \`learn_entry\` GROUP BY \`userId\`, \`wordId\`
            ) e ON e.\`userId\` = p.\`userId\` AND e.\`wordId\` = p.\`wordId\`
            SET p.\`createdAt\` = COALESCE(e.first, p.\`lastSeenAt\`, UTC_TIMESTAMP(6)),
                p.\`updatedAt\` = COALESCE(p.\`lastSeenAt\`, UTC_TIMESTAMP(6))
        `);
    await queryRunner.query(`
            UPDATE \`learning_session\` s
            LEFT JOIN (
                SELECT \`learningSessionId\`, MAX(\`date\`) AS last FROM \`learn_entry\` GROUP BY \`learningSessionId\`
            ) e ON e.\`learningSessionId\` = s.\`id\`
            SET s.\`endedAt\` = COALESCE(e.last, s.\`session_start\`)
            WHERE s.\`active\` = 0
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE \`word_progress\` DROP COLUMN \`updatedAt\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`word_progress\` DROP COLUMN \`createdAt\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\` DROP COLUMN \`updatedAt\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\` DROP COLUMN \`createdAt\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`learning_session\` DROP COLUMN \`endedAt\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`word\` DROP COLUMN \`updatedAt\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`word\` DROP COLUMN \`createdAt\`
        `);
  }
}
