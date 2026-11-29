import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Answers go with their user and word (ON DELETE CASCADE), and always have both (NOT NULL).
 * Answers without a user or word can't belong to anyone, so they are removed first.
 */
export class CascadeAnswers1795991284071 implements MigrationInterface {
  name = 'CascadeAnswers1795991284071';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            DELETE FROM \`learn_entry\` WHERE \`userId\` IS NULL OR \`wordId\` IS NULL
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\` DROP FOREIGN KEY \`FK_00c0f8716261f5249b8550dfb13\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\` DROP FOREIGN KEY \`FK_53754f4c42baece709e3060d4cd\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_c2c13bc86e5872388137ad69a0\` ON \`learn_entry\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_de13abb4f8ba3fadb0db2e7ea5\` ON \`learn_entry\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\` CHANGE \`wordId\` \`wordId\` int NOT NULL
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\` CHANGE \`userId\` \`userId\` int NOT NULL
        `);
    await queryRunner.query(`
            CREATE INDEX \`IDX_de13abb4f8ba3fadb0db2e7ea5\` ON \`learn_entry\` (\`userId\`, \`date\`)
        `);
    await queryRunner.query(`
            CREATE INDEX \`IDX_c2c13bc86e5872388137ad69a0\` ON \`learn_entry\` (\`userId\`, \`wordId\`)
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\`
            ADD CONSTRAINT \`FK_53754f4c42baece709e3060d4cd\` FOREIGN KEY (\`wordId\`) REFERENCES \`word\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\`
            ADD CONSTRAINT \`FK_00c0f8716261f5249b8550dfb13\` FOREIGN KEY (\`userId\`) REFERENCES \`user\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\` DROP FOREIGN KEY \`FK_00c0f8716261f5249b8550dfb13\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\` DROP FOREIGN KEY \`FK_53754f4c42baece709e3060d4cd\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_c2c13bc86e5872388137ad69a0\` ON \`learn_entry\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_de13abb4f8ba3fadb0db2e7ea5\` ON \`learn_entry\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\` CHANGE \`userId\` \`userId\` int NULL
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\` CHANGE \`wordId\` \`wordId\` int NULL
        `);
    await queryRunner.query(`
            CREATE INDEX \`IDX_de13abb4f8ba3fadb0db2e7ea5\` ON \`learn_entry\` (\`userId\`, \`date\`)
        `);
    await queryRunner.query(`
            CREATE INDEX \`IDX_c2c13bc86e5872388137ad69a0\` ON \`learn_entry\` (\`userId\`, \`wordId\`)
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\`
            ADD CONSTRAINT \`FK_53754f4c42baece709e3060d4cd\` FOREIGN KEY (\`wordId\`) REFERENCES \`word\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\`
            ADD CONSTRAINT \`FK_00c0f8716261f5249b8550dfb13\` FOREIGN KEY (\`userId\`) REFERENCES \`user\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
  }
}
