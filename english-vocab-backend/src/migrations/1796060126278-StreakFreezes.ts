import { MigrationInterface, QueryRunner } from 'typeorm';

/** Streak freezes: how many a user holds, the day the last one was earned, and covered days. */
export class StreakFreezes1796060126278 implements MigrationInterface {
  name = 'StreakFreezes1796060126278';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE \`user\`
            ADD \`streakFreezes\` int NOT NULL DEFAULT '0'
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\`
            ADD \`streakFreezeEarnedOn\` varchar(10) NULL
        `);
    await queryRunner.query(`
            ALTER TABLE \`daily_activity\`
            ADD \`frozen\` tinyint NOT NULL DEFAULT 0
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE \`daily_activity\` DROP COLUMN \`frozen\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\` DROP COLUMN \`streakFreezeEarnedOn\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\` DROP COLUMN \`streakFreezes\`
        `);
  }
}
