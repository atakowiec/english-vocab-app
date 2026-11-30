import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Unlocked achievements per user, and the best Speed Test streak (most correct answers in a row),
 * filled from the existing answers: within each user's Speed Test answers in order, correct
 * answers with the same number of wrong ones before them form one unbroken run.
 */
export class Achievements1796060685782 implements MigrationInterface {
  name = 'Achievements1796060685782';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE \`user_achievement\` (
                \`id\` int NOT NULL AUTO_INCREMENT,
                \`achievementId\` varchar(64) NOT NULL,
                \`unlockedAt\` datetime NOT NULL,
                \`seen\` tinyint NOT NULL DEFAULT 0,
                \`userId\` int NOT NULL,
                UNIQUE INDEX \`IDX_db2a6298e23b627e368e5debe8\` (\`userId\`, \`achievementId\`),
                PRIMARY KEY (\`id\`)
            ) ENGINE = InnoDB
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\`
            ADD \`bestSpeedStreak\` int NOT NULL DEFAULT '0'
        `);
    await queryRunner.query(`
            UPDATE \`user\` u
            JOIN (
                SELECT runs.\`userId\`, MAX(runs.length) AS best
                FROM (
                    SELECT t.\`userId\`, t.wrongBefore, COUNT(*) AS length
                    FROM (
                        SELECT \`userId\`, \`correct\`,
                               SUM(\`correct\` = 0) OVER (PARTITION BY \`userId\` ORDER BY \`id\`) AS wrongBefore
                        FROM \`learn_entry\`
                        WHERE \`mode\` = 'SPEED_TEST'
                    ) t
                    WHERE t.\`correct\` = 1
                    GROUP BY t.\`userId\`, t.wrongBefore
                ) runs
                GROUP BY runs.\`userId\`
            ) best ON best.\`userId\` = u.\`id\`
            SET u.\`bestSpeedStreak\` = best.best
        `);
    await queryRunner.query(`
            ALTER TABLE \`user_achievement\`
            ADD CONSTRAINT \`FK_2a418515c335cab7c5ba70c28b3\` FOREIGN KEY (\`userId\`) REFERENCES \`user\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE \`user_achievement\` DROP FOREIGN KEY \`FK_2a418515c335cab7c5ba70c28b3\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\` DROP COLUMN \`bestSpeedStreak\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_db2a6298e23b627e368e5debe8\` ON \`user_achievement\`
        `);
    await queryRunner.query(`
            DROP TABLE \`user_achievement\`
        `);
  }
}
