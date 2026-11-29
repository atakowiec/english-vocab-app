import { MigrationInterface, QueryRunner } from 'typeorm';

/** Token versions (sign out other devices on a password change) and emailed password reset codes. */
export class AccountSecurity1795987331950 implements MigrationInterface {
  name = 'AccountSecurity1795987331950';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE \`user\`
            ADD \`tokenVersion\` int NOT NULL DEFAULT '0'
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\`
            ADD \`passwordResetHash\` varchar(60) NULL
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\`
            ADD \`passwordResetExpiresAt\` datetime NULL
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\`
            ADD \`passwordResetAttempts\` int NOT NULL DEFAULT '0'
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE \`user\` DROP COLUMN \`passwordResetAttempts\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\` DROP COLUMN \`passwordResetExpiresAt\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\` DROP COLUMN \`passwordResetHash\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`user\` DROP COLUMN \`tokenVersion\`
        `);
  }
}
