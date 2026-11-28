/** The few columns needed to pick random words and wrong answers, kept in memory. */
export type PoolWord = {
  id: number;
  word_en: string;
  word_pl: string;
  base_word_en?: string | null;
  type?: string | null;
};

export type AnswerColumn = 'word_en' | 'word_pl';

/** Words longer than this are not used as questions (they don't fit the Speed Test layout). */
export const MAX_QUESTION_WORD_LENGTH = 19;
export const DISTRACTOR_COUNT = 3;
const SAMPLE_SIZE = 10;

/** Same normalization the answer check uses (see LearnStatusService). */
export function normalizeAnswer(text: string | null | undefined): string {
  return (text ?? '').trim().toLocaleLowerCase();
}

/**
 * Picks up to `count` random items that pass `accept`, without shuffling the whole array.
 * Falls back to an exhaustive filter when most items are rejected (small or heavily filtered lists).
 */
export function sample<T>(items: readonly T[], count: number, accept: (item: T) => boolean = () => true): T[] {
  const result: T[] = [];
  if (!items.length || count <= 0) return result;

  const tried = new Set<number>();
  const maxAttempts = count * 20;
  for (let attempt = 0; attempt < maxAttempts && result.length < count && tried.size < items.length; attempt++) {
    const index = Math.floor(Math.random() * items.length);
    if (tried.has(index)) continue;
    tried.add(index);
    if (accept(items[index])) result.push(items[index]);
  }

  if (result.length < count && tried.size < items.length) {
    const rest = items.filter((item, index) => !tried.has(index) && accept(item));
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    result.push(...rest.slice(0, count - result.length));
  }

  return result;
}

/**
 * All non-banned words, with indexes for picking questions and wrong answers in memory.
 * Replaces one `ORDER BY RAND()` full-table query per word with array lookups.
 */
export class WordPool {
  readonly playable: PoolWord[];
  private readonly byLength: Record<AnswerColumn, Map<number, PoolWord[]>> = { word_en: new Map(), word_pl: new Map() };

  constructor(
    readonly words: PoolWord[],
    readonly loadedAt = Date.now(),
  ) {
    this.playable = words.filter((word) => word.word_en.length <= MAX_QUESTION_WORD_LENGTH);
    for (const word of words) {
      for (const column of ['word_en', 'word_pl'] as const) {
        const length = word[column].length;
        const bucket = this.byLength[column].get(length);
        if (bucket) bucket.push(word);
        else this.byLength[column].set(length, [word]);
      }
    }
  }

  /** Random question words, skipping `excludedIds` (e.g. words the user reported). */
  pickQuestions(count: number, excludedIds: ReadonlySet<number>): PoolWord[] {
    return sample(this.playable, count, (word) => !excludedIds.has(word.id));
  }

  /**
   * Up to 3 wrong answers in `column` for `word`. A candidate must not be a correct answer itself:
   * the same text as the answer, or (in the other language) the same prompt, e.g. another English
   * word with the identical Polish translation, or another sense of the same base word. Similar-looking
   * words (same type, length ±1) are preferred; if there are not enough, any valid words are used.
   */
  distractors(word: PoolWord, column: AnswerColumn): PoolWord[] {
    const promptColumn: AnswerColumn = column === 'word_en' ? 'word_pl' : 'word_en';
    const answer = normalizeAnswer(word[column]);
    const prompt = normalizeAnswer(word[promptColumn]);

    // Always required: other senses of the same base word can be correct translations too.
    const valid = (candidate: PoolWord) =>
      candidate.id !== word.id &&
      normalizeAnswer(candidate[column]) !== answer &&
      normalizeAnswer(candidate[promptColumn]) !== prompt &&
      (!word.base_word_en || !candidate.base_word_en || candidate.base_word_en !== word.base_word_en);
    // Preferred: looks similar (same type; length ±1 comes from the `nearby` buckets).
    const similar = (candidate: PoolWord) => valid(candidate) && (!word.type || candidate.type === word.type);

    const length = word[column].length;
    const nearby = [length - 1, length, length + 1].flatMap((l) => this.byLength[column].get(l) ?? []);

    const unique = (candidates: PoolWord[]) => {
      const seen = new Set([answer]);
      return candidates.filter((candidate) => {
        const key = normalizeAnswer(candidate[column]);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    };

    // Sample a few extra so duplicates (same text, different sense) can be dropped.
    let picked = unique(sample(nearby, SAMPLE_SIZE, similar));
    if (picked.length < DISTRACTOR_COUNT) {
      picked = unique([...picked, ...sample(this.words, SAMPLE_SIZE, valid)]);
    }
    return picked.slice(0, DISTRACTOR_COUNT);
  }
}
