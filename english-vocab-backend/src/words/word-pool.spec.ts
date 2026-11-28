import { PoolWord, sample, WordPool } from './word-pool';

const word = (id: number, word_en: string, word_pl: string, type: string | null = 'noun', base?: string | null) =>
  ({ id, word_en, word_pl, type, base_word_en: base === undefined ? word_en : base }) as PoolWord;

describe('sample', () => {
  it('returns distinct items that pass the filter', () => {
    const items = Array.from({ length: 1000 }, (_, i) => i);
    const picked = sample(items, 20, (n) => n % 2 === 0);

    expect(picked).toHaveLength(20);
    expect(new Set(picked).size).toBe(20);
    expect(picked.every((n) => n % 2 === 0)).toBe(true);
  });

  it('finds the rare matching items in a heavily filtered list', () => {
    const items = Array.from({ length: 5000 }, (_, i) => i);
    expect(sample(items, 5, (n) => n < 3).sort()).toEqual([0, 1, 2]);
  });

  it('handles empty input', () => {
    expect(sample([], 3)).toEqual([]);
  });
});

describe('WordPool', () => {
  it('only uses words up to 19 characters as questions and skips excluded ids', () => {
    const pool = new WordPool([word(1, 'cat', 'kot'), word(2, 'x'.repeat(20), 'długie'), word(3, 'dog', 'pies')]);

    const ids = pool.pickQuestions(10, new Set([3])).map((w) => w.id);

    expect(ids).toEqual([1]);
  });

  it('prefers similar distractors and never returns the answer, a synonym or duplicate texts', () => {
    const apple = word(1, 'apple', 'jabłko');
    const pool = new WordPool([
      apple,
      word(2, 'maple', 'klon'),
      word(3, 'Maple ', 'klon2'), // same text as 2
      word(4, 'ample', 'obfity'),
      word(5, 'angle', 'kąt'),
      word(6, 'apple', 'jabłoń'), // same English text as the answer
      word(7, 'pomme', 'jabłko'), // same Polish prompt -> would also be correct
      word(8, 'apply', 'stosować', 'verb'), // other type
    ]);

    for (let i = 0; i < 50; i++) {
      const texts = pool.distractors(apple, 'word_en').map((w) => w.word_en.trim().toLowerCase());
      expect(texts).toHaveLength(3);
      expect(new Set(texts).size).toBe(3);
      expect(texts).not.toContain('apple');
      expect(texts).not.toContain('pomme');
      expect(texts).not.toContain('apply'); // enough same-type words exist
    }
  });

  it('works for words without type or base word and falls back to any valid word', () => {
    const cat = word(1, 'cat', 'kot', null, null);
    const pool = new WordPool([cat, word(2, 'elephant', 'słoń'), word(3, 'giraffe', 'żyrafa'), word(4, 'hippopotamus', 'hipopotam')]);

    const texts = pool.distractors(cat, 'word_pl').map((w) => w.word_pl);

    expect(texts.sort()).toEqual(['hipopotam', 'słoń', 'żyrafa']);
  });

  it('skips candidates with the same base word (another sense of the same word)', () => {
    const run = word(1, 'run', 'biegać', 'verb', 'run');
    const pool = new WordPool([run, word(2, 'run', 'prowadzić', 'verb', 'run'), word(3, 'ran', 'biegł', 'verb', 'run'), word(4, 'sit', 'siedzieć', 'verb', 'sit')]);

    for (let i = 0; i < 20; i++) {
      expect(pool.distractors(run, 'word_pl').map((w) => w.id)).not.toContain(3);
    }
  });
});
