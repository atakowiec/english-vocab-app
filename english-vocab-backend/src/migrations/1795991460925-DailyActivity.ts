import { MigrationInterface, QueryRunner } from 'typeorm';
import { localDay, safeTimezone } from '../utils/timezone.util';

const INSERT_CHUNK = 500;

/**
 * One row per user per active local day (see DailyActivity), filled from the existing answers.
 * Answers are grouped in SQL into 15-minute UTC slots (fine enough for every time zone offset),
 * then each slot is assigned to the user's local day, so the whole answer history is never loaded.
 */
export class DailyActivity1795991460925 implements MigrationInterface {
  name = 'DailyActivity1795991460925';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE \`daily_activity\` (
                \`id\` int NOT NULL AUTO_INCREMENT,
                \`day\` date NOT NULL,
                \`answers\` int NOT NULL DEFAULT '0',
                \`correctAnswers\` int NOT NULL DEFAULT '0',
                \`userId\` int NOT NULL,
                UNIQUE INDEX \`IDX_98d07cf1545804f34122ad8509\` (\`userId\`, \`day\`),
                PRIMARY KEY (\`id\`)
            ) ENGINE = InnoDB
        `);
    await queryRunner.query(`
            ALTER TABLE \`daily_activity\`
            ADD CONSTRAINT \`FK_b3897cd082d76b80078ae6e6531\` FOREIGN KEY (\`userId\`) REFERENCES \`user\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION
        `);

    const users = (await queryRunner.query('SELECT `id`, `timezone` FROM `user`')) as {
      id: number;
      timezone: string | null;
    }[];
    for (const user of users) {
      const timeZone = safeTimezone(user.timezone);
      const slots = (await queryRunner.query(
        `SELECT DATE_FORMAT(\`date\`, '%Y-%m-%dT%H') AS hour, FLOOR(MINUTE(\`date\`) / 15) * 15 AS minute,
                COUNT(*) AS answers, SUM(\`correct\`) AS correct
         FROM \`learn_entry\` WHERE \`userId\` = ? GROUP BY hour, minute`,
        [user.id],
      )) as { hour: string; minute: string | number; answers: string | number; correct: string | number }[];

      const days = new Map<string, { answers: number; correct: number }>();
      for (const slot of slots) {
        const instant = new Date(`${slot.hour}:${String(slot.minute).padStart(2, '0')}:00Z`);
        const day = localDay(instant, timeZone);
        const counts = days.get(day) ?? { answers: 0, correct: 0 };
        counts.answers += Number(slot.answers);
        counts.correct += Number(slot.correct);
        days.set(day, counts);
      }

      const rows = [...days];
      for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
        const chunk = rows.slice(i, i + INSERT_CHUNK);
        await queryRunner.query(
          `INSERT INTO \`daily_activity\` (\`userId\`, \`day\`, \`answers\`, \`correctAnswers\`)
           VALUES ${chunk.map(() => '(?, ?, ?, ?)').join(', ')}`,
          chunk.flatMap(([day, counts]) => [user.id, day, counts.answers, counts.correct]),
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE \`daily_activity\` DROP FOREIGN KEY \`FK_b3897cd082d76b80078ae6e6531\`
        `);
    await queryRunner.query(`
            DROP INDEX \`IDX_98d07cf1545804f34122ad8509\` ON \`daily_activity\`
        `);
    await queryRunner.query(`
            DROP TABLE \`daily_activity\`
        `);
  }
}
