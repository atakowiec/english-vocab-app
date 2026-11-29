import { createHash } from 'crypto';

export type WordKeyFields = {
  word_en: string;
  word_pl: string;
  type?: string | null;
  definition_en?: string | null;
};

/**
 * Stable identity of a word's content (a word has no natural unique column: the same English
 * and Polish word can have several senses). Used to upsert seed data without touching ids.
 * Must stay in sync with `wordContentKeySql`.
 */
export function wordContentKey(word: WordKeyFields): string {
  const parts = [word.word_en, word.word_pl, word.type ?? '', word.definition_en ?? ''];
  return createHash('sha1').update(parts.join('|'), 'utf8').digest('hex');
}

/** The same key computed in MySQL, e.g. for backfilling existing rows in a migration. */
export function wordContentKeySql(alias: string): string {
  return `SHA1(CONCAT(${alias}.word_en, '|', ${alias}.word_pl, '|', COALESCE(${alias}.type, ''), '|', COALESCE(${alias}.definition_en, '')))`;
}
