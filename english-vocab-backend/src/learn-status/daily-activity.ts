import { EntityManager } from 'typeorm';
import { localDay } from '../utils/timezone.util';

type Answer = { date: Date; correct: boolean };

/** Answers and correct answers per local day ("YYYY-MM-DD" -> counts). */
export function countByDay(answers: Answer[], timeZone: string): Map<string, { answers: number; correct: number }> {
  const days = new Map<string, { answers: number; correct: number }>();
  for (const answer of answers) {
    const day = localDay(answer.date, timeZone);
    const counts = days.get(day) ?? { answers: 0, correct: 0 };
    counts.answers++;
    if (answer.correct) counts.correct++;
    days.set(day, counts);
  }
  return days;
}

/**
 * Adds answers to the user's daily activity rows, creating them as needed. One statement, so
 * concurrent batches can't lose counts. Call inside the transaction that saves the answers.
 * Resolves true when a day row was created (the first answers of a day).
 */
export async function addDailyActivity(
  manager: EntityManager,
  userId: number,
  timeZone: string,
  answers: Answer[],
): Promise<boolean> {
  const days = [...countByDay(answers, timeZone)];
  if (!days.length) return false;

  // MySQL reports 1 affected row per inserted row and 2 per updated one.
  const result = await manager.query<{ affectedRows?: number } | undefined>(
    `INSERT INTO \`daily_activity\` (\`userId\`, \`day\`, \`answers\`, \`correctAnswers\`)
     VALUES ${days.map(() => '(?, ?, ?, ?)').join(', ')} AS new
     ON DUPLICATE KEY UPDATE
       \`answers\` = \`daily_activity\`.\`answers\` + new.\`answers\`,
       \`correctAnswers\` = \`daily_activity\`.\`correctAnswers\` + new.\`correctAnswers\``,
    days.flatMap(([day, counts]) => [userId, day, counts.answers, counts.correct]),
  );
  return (result?.affectedRows ?? 0) < days.length * 2;
}
