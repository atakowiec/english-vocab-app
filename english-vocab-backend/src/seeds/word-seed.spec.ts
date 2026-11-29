import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { gzipSync } from 'zlib';
import { readSeedFile, SEED_FILE, SEED_FORMAT, SEED_VERSION, WordSeed, writeSeedFile } from './word-seed';

describe('word seed file', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'word-seed-'));
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const seed: WordSeed = {
    format: SEED_FORMAT,
    version: SEED_VERSION,
    exportedAt: '2026-11-29T10:00:00.000Z',
    words: [
      {
        word_en: 'cat',
        word_pl: 'kot, żółw "test"',
        base_word_en: 'cat',
        definition_en: 'a small animal',
        type: 'noun',
        tags: ['A1'],
        examples: ['The cat sat.'],
        other_forms: ['cats'],
        banned: false,
      },
    ],
    wordStatuses: [{ word: 'cat', fetched: true, failed: false }],
  };

  it('writes and reads back the same data (including Polish characters)', () => {
    const file = join(dir, 'nested', 'words.json.gz');
    writeSeedFile(seed, file);
    expect(readSeedFile(file)).toEqual(seed);
  });

  it('rejects files that are not a word seed of this version', () => {
    const file = join(dir, 'other.json.gz');
    writeFileSync(file, gzipSync(JSON.stringify({ ...seed, version: 99 })));
    expect(() => readSeedFile(file)).toThrow(/not a version/);
  });

  it('the committed seed file is valid and has no duplicate words', () => {
    const committed = readSeedFile(SEED_FILE);
    expect(committed.words.length).toBeGreaterThan(10_000);

    const keys = committed.words.map((w) => [w.word_en, w.word_pl, w.type ?? '', w.definition_en ?? ''].join('|'));
    expect(new Set(keys).size).toBe(keys.length);
    expect(committed.words.every((w) => w.word_pl.trim() && w.word_pl.trim() !== '-')).toBe(true);
  });
});
