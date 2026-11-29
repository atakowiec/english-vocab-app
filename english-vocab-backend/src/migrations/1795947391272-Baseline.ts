import { MigrationInterface, QueryRunner } from 'typeorm';

export class Baseline1795947391272 implements MigrationInterface {
  name = 'Baseline1795947391272';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE \`word\` (
                \`id\` int NOT NULL AUTO_INCREMENT,
                \`word_en\` varchar(255) NOT NULL,
                \`word_pl\` varchar(255) NOT NULL,
                \`base_word_en\` varchar(255) NULL,
                \`definition_en\` varchar(1023) NULL,
                \`type\` varchar(255) NULL,
                \`tags\` json NOT NULL,
                \`examples\` json NOT NULL,
                \`other_forms\` json NOT NULL,
                \`banned\` tinyint NOT NULL DEFAULT 0,
                \`contentKey\` char(40) NOT NULL,
                UNIQUE INDEX \`IDX_a9bd64c690b26f69db5c911c6a\` (\`contentKey\`),
                PRIMARY KEY (\`id\`)
            ) ENGINE = InnoDB
        `);
    await queryRunner.query(`
            CREATE TABLE \`learn_entry\` (
                \`id\` int NOT NULL AUTO_INCREMENT,
                \`correct\` tinyint NOT NULL,
                \`date\` datetime NOT NULL,
                \`mode\` varchar(255) NOT NULL,
                \`questionIndex\` int NULL,
                \`language\` varchar(2) NULL,
                \`distractors\` json NULL,
                \`hintsUsed\` int NOT NULL DEFAULT '0',
                \`revealed\` tinyint NOT NULL DEFAULT 0,
                \`phase\` varchar(16) NULL,
                \`learningSessionId\` int NULL,
                \`wordId\` int NULL,
                \`userId\` int NULL,
                INDEX \`IDX_de13abb4f8ba3fadb0db2e7ea5\` (\`userId\`, \`date\`),
                INDEX \`IDX_c2c13bc86e5872388137ad69a0\` (\`userId\`, \`wordId\`),
                UNIQUE INDEX \`IDX_20a5ba36ce6aedda932cb5e870\` (\`learningSessionId\`, \`questionIndex\`),
                PRIMARY KEY (\`id\`)
            ) ENGINE = InnoDB
        `);
    await queryRunner.query(`
            CREATE TABLE \`learning_session\` (
                \`id\` int NOT NULL AUTO_INCREMENT,
                \`mode\` varchar(255) NOT NULL,
                \`session_start\` datetime NOT NULL,
                \`active\` tinyint NOT NULL,
                \`evaluated\` tinyint NOT NULL DEFAULT 0,
                \`knownWordIds\` json NULL,
                \`summary\` json NULL,
                \`userId\` int NOT NULL,
                INDEX \`IDX_de23414d360d098ced0d414188\` (\`userId\`, \`active\`),
                PRIMARY KEY (\`id\`)
            ) ENGINE = InnoDB
        `);
    await queryRunner.query(`
            CREATE TABLE \`user\` (
                \`id\` int NOT NULL AUTO_INCREMENT,
                \`email\` varchar(255) NOT NULL,
                \`name\` varchar(255) NOT NULL,
                \`password\` varchar(255) NOT NULL,
                \`exp\` int NOT NULL DEFAULT '0',
                UNIQUE INDEX \`IDX_e12875dfb3b1d92d7d7c5377e2\` (\`email\`),
                UNIQUE INDEX \`IDX_065d4d8f3b5adb4a08841eae3c\` (\`name\`),
                PRIMARY KEY (\`id\`)
            ) ENGINE = InnoDB
        `);
    await queryRunner.query(`
            CREATE TABLE \`word_status\` (
                \`id\` int NOT NULL AUTO_INCREMENT,
                \`word\` varchar(255) NOT NULL,
                \`fetched\` tinyint NOT NULL,
                \`failed\` tinyint NOT NULL DEFAULT 0,
                UNIQUE INDEX \`IDX_bb705d917f2a8a7b69fd1e42be\` (\`word\`),
                PRIMARY KEY (\`id\`)
            ) ENGINE = InnoDB
        `);
    await queryRunner.query(`
            CREATE TABLE \`word_progress\` (
                \`id\` int NOT NULL AUTO_INCREMENT,
                \`stage\` int NOT NULL DEFAULT '0',
                \`nextReviewAt\` datetime NULL,
                \`lastSeenAt\` datetime NULL,
                \`modeStats\` json NULL,
                \`lapses\` int NOT NULL DEFAULT '0',
                \`userId\` int NOT NULL,
                \`wordId\` int NOT NULL,
                INDEX \`IDX_00bf5a70ff8adb0f9be93f4608\` (\`userId\`, \`stage\`),
                INDEX \`IDX_8b6ed01204c5c660171d12d0fd\` (\`userId\`, \`nextReviewAt\`),
                UNIQUE INDEX \`IDX_0c230661cffb71c239c25507c1\` (\`userId\`, \`wordId\`),
                PRIMARY KEY (\`id\`)
            ) ENGINE = InnoDB
        `);
    await queryRunner.query(`
            CREATE TABLE \`word_report\` (
                \`id\` int NOT NULL AUTO_INCREMENT,
                \`reason\` varchar(255) NOT NULL,
                \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                \`wordId\` int NOT NULL,
                \`userId\` int NOT NULL,
                PRIMARY KEY (\`id\`)
            ) ENGINE = InnoDB
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\`
            ADD CONSTRAINT \`FK_a7137676eb0a1c2913286292aba\` FOREIGN KEY (\`learningSessionId\`) REFERENCES \`learning_session\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\`
            ADD CONSTRAINT \`FK_53754f4c42baece709e3060d4cd\` FOREIGN KEY (\`wordId\`) REFERENCES \`word\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\`
            ADD CONSTRAINT \`FK_00c0f8716261f5249b8550dfb13\` FOREIGN KEY (\`userId\`) REFERENCES \`user\`(\`id\`) ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE \`learning_session\`
            ADD CONSTRAINT \`FK_2fdd31b3c3d43d9deefaa99badf\` FOREIGN KEY (\`userId\`) REFERENCES \`user\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE \`word_progress\`
            ADD CONSTRAINT \`FK_62d2c29e5cb4b6cb35e6d3201f5\` FOREIGN KEY (\`userId\`) REFERENCES \`user\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE \`word_progress\`
            ADD CONSTRAINT \`FK_faeeb0d75f763f0a89f3e6080a2\` FOREIGN KEY (\`wordId\`) REFERENCES \`word\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE \`word_report\`
            ADD CONSTRAINT \`FK_b505c5295dd282c87dfe91dd2bc\` FOREIGN KEY (\`wordId\`) REFERENCES \`word\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE \`word_report\`
            ADD CONSTRAINT \`FK_d120ea170b153879a3f388a5f6a\` FOREIGN KEY (\`userId\`) REFERENCES \`user\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE \`word_report\` DROP FOREIGN KEY \`FK_d120ea170b153879a3f388a5f6a\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`word_report\` DROP FOREIGN KEY \`FK_b505c5295dd282c87dfe91dd2bc\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`word_progress\` DROP FOREIGN KEY \`FK_faeeb0d75f763f0a89f3e6080a2\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`word_progress\` DROP FOREIGN KEY \`FK_62d2c29e5cb4b6cb35e6d3201f5\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`learning_session\` DROP FOREIGN KEY \`FK_2fdd31b3c3d43d9deefaa99badf\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\` DROP FOREIGN KEY \`FK_00c0f8716261f5249b8550dfb13\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\` DROP FOREIGN KEY \`FK_53754f4c42baece709e3060d4cd\`
        `);
    await queryRunner.query(`
            ALTER TABLE \`learn_entry\` DROP FOREIGN KEY \`FK_a7137676eb0a1c2913286292aba\`
        `);
    await queryRunner.query(`
            DROP TABLE \`word_report\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_0c230661cffb71c239c25507c1\` ON \`word_progress\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_8b6ed01204c5c660171d12d0fd\` ON \`word_progress\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_00bf5a70ff8adb0f9be93f4608\` ON \`word_progress\`
        `);
    await queryRunner.query(`
            DROP TABLE \`word_progress\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_bb705d917f2a8a7b69fd1e42be\` ON \`word_status\`
        `);
    await queryRunner.query(`
            DROP TABLE \`word_status\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_065d4d8f3b5adb4a08841eae3c\` ON \`user\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_e12875dfb3b1d92d7d7c5377e2\` ON \`user\`
        `);
    await queryRunner.query(`
            DROP TABLE \`user\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_de23414d360d098ced0d414188\` ON \`learning_session\`
        `);
    await queryRunner.query(`
            DROP TABLE \`learning_session\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_20a5ba36ce6aedda932cb5e870\` ON \`learn_entry\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_c2c13bc86e5872388137ad69a0\` ON \`learn_entry\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_de13abb4f8ba3fadb0db2e7ea5\` ON \`learn_entry\`
        `);
    await queryRunner.query(`
            DROP TABLE \`learn_entry\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_a9bd64c690b26f69db5c911c6a\` ON \`word\`
        `);
    await queryRunner.query(`
            DROP TABLE \`word\`
        `);
  }
}
