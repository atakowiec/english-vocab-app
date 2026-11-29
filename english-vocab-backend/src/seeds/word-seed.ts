import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { gunzipSync, gzipSync } from 'zlib';
import { DataSource, EntityManager } from 'typeorm';
import { backendRoot, buildDataSourceOptions, loadEnvFile, readDbEnv } from '../config/database';
import { wordContentKey } from '../words/word-content-key';

/** The word list kept in the repo; every environment is seeded from it. */
export const SEED_FILE = join(backendRoot(), 'seeds', 'words.json.gz');
export const SEED_FORMAT = 'english-vocab-words';
export const SEED_VERSION = 1;
const BATCH_SIZE = 500;

export type SeedWord = {
  word_en: string;
  word_pl: string;
  base_word_en: string | null;
  definition_en: string | null;
  type: string | null;
  tags: string[];
  examples: string[];
  other_forms: string[];
  banned: boolean;
};

export type SeedWordStatus = { word: string; fetched: boolean; failed: boolean };

export type WordSeed = {
  format: typeof SEED_FORMAT;
  version: number;
  exportedAt: string;
  words: SeedWord[];
  wordStatuses: SeedWordStatus[];
};

export type SeedResult = {
  wordsInserted: number;
  wordsInFile: number;
  statusesInserted: number;
  statusesInFile: number;
};

export function readSeedFile(file = SEED_FILE): WordSeed {
  const seed = JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as Partial<WordSeed>;
  if (seed.format !== SEED_FORMAT || seed.version !== SEED_VERSION) {
    throw new Error(`${file} is not a version ${SEED_VERSION} word seed`);
  }
  if (!Array.isArray(seed.words) || !Array.isArray(seed.wordStatuses)) throw new Error(`${file} is incomplete`);
  return seed as WordSeed;
}

export function writeSeedFile(seed: WordSeed, file = SEED_FILE): void {
  // One entry per line keeps the uncompressed JSON readable when diffing two exports.
  const lines = [
    '{',
    `"format": ${JSON.stringify(seed.format)},`,
    `"version": ${seed.version},`,
    `"exportedAt": ${JSON.stringify(seed.exportedAt)},`,
    '"words": [',
    seed.words.map((word) => JSON.stringify(word)).join(',\n'),
    '],',
    '"wordStatuses": [',
    seed.wordStatuses.map((status) => JSON.stringify(status)).join(',\n'),
    ']',
    '}',
  ];
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, gzipSync(Buffer.from(lines.join('\n'), 'utf8'), { level: 9 }));
}

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

async function count(manager: EntityManager, table: string): Promise<number> {
  const [row] = await manager.query<{ n: string | number }[]>(`SELECT COUNT(*) AS n FROM \`${table}\``);
  return Number(row.n);
}

/**
 * Upserts the seed into the database. Safe to run again: words are matched by their content key,
 * so ids (and everything that points at them) stay the same. Existing rows keep their `banned`
 * flag, and a scraper status never goes back from fetched to not fetched.
 */
export async function seedWords(dataSource: DataSource, seed: WordSeed): Promise<SeedResult> {
  return dataSource.transaction(async (manager) => {
    const wordsBefore = await count(manager, 'word');
    for (const batch of chunks(seed.words, BATCH_SIZE)) {
      const values: unknown[] = [];
      for (const word of batch) {
        values.push(
          wordContentKey(word),
          word.word_en,
          word.word_pl,
          word.base_word_en,
          word.definition_en,
          word.type,
          JSON.stringify(word.tags ?? []),
          JSON.stringify(word.examples ?? []),
          JSON.stringify(word.other_forms ?? []),
          word.banned ? 1 : 0,
        );
      }
      await manager.query(
        `INSERT INTO \`word\` (contentKey, word_en, word_pl, base_word_en, definition_en, type, tags, examples, other_forms, banned)
         VALUES ${batch.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}
         ON DUPLICATE KEY UPDATE
           base_word_en = VALUES(base_word_en),
           tags = VALUES(tags),
           examples = VALUES(examples),
           other_forms = VALUES(other_forms)`,
        values,
      );
    }
    const wordsAfter = await count(manager, 'word');

    const statusesBefore = await count(manager, 'word_status');
    for (const batch of chunks(seed.wordStatuses, BATCH_SIZE)) {
      const values = batch.flatMap((status) => [status.word, status.fetched ? 1 : 0, status.failed ? 1 : 0]);
      await manager.query(
        `INSERT INTO \`word_status\` (word, fetched, failed)
         VALUES ${batch.map(() => '(?, ?, ?)').join(', ')}
         ON DUPLICATE KEY UPDATE fetched = fetched OR VALUES(fetched)`,
        values,
      );
    }
    const statusesAfter = await count(manager, 'word_status');

    return {
      wordsInserted: wordsAfter - wordsBefore,
      wordsInFile: seed.words.length,
      statusesInserted: statusesAfter - statusesBefore,
      statusesInFile: seed.wordStatuses.length,
    };
  });
}

/** Reads every word and scraper status from the database, in id order. */
export async function exportWords(dataSource: DataSource): Promise<WordSeed> {
  type WordRow = Omit<SeedWord, 'banned' | 'tags' | 'examples' | 'other_forms'> & Record<string, unknown>;
  const words = await dataSource.query<WordRow[]>(
    'SELECT word_en, word_pl, base_word_en, definition_en, type, tags, examples, other_forms, banned FROM `word` ORDER BY id',
  );
  const statuses = await dataSource.query<Record<string, unknown>[]>(
    'SELECT word, fetched, failed FROM `word_status` ORDER BY id',
  );

  const json = (value: unknown): string[] =>
    typeof value === 'string' ? (JSON.parse(value) as string[]) : ((value as string[]) ?? []);

  return {
    format: SEED_FORMAT,
    version: SEED_VERSION,
    exportedAt: new Date().toISOString(),
    words: words.map((row) => ({
      word_en: row.word_en,
      word_pl: row.word_pl,
      base_word_en: row.base_word_en ?? null,
      definition_en: row.definition_en ?? null,
      type: row.type ?? null,
      tags: json(row.tags),
      examples: json(row.examples),
      other_forms: json(row.other_forms),
      banned: Number(row.banned) === 1,
    })),
    wordStatuses: statuses.map((row) => ({
      word: String(row.word),
      fetched: Number(row.fetched) === 1,
      failed: Number(row.failed) === 1,
    })),
  };
}

/** Opens a connection from english-vocab-backend/.env (or the shell) for a CLI script. */
export async function openCliDataSource(): Promise<DataSource> {
  loadEnvFile();
  const dataSource = new DataSource(buildDataSourceOptions(readDbEnv()));
  await dataSource.initialize();
  return dataSource;
}
