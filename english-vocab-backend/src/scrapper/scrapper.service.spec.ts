// @nestjs/config is ESM-only; Jest can only require() it on Node >= 24.9, so stub it here.
jest.mock('@nestjs/config', () => ({ ConfigService: class ConfigService {} }));
jest.mock('../utils/puppeteer.util', () => ({ openPage: jest.fn(), evaluate: jest.fn() }));

import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { openPage } from '../utils/puppeteer.util';
import { ScrapperService } from './scrapper.service';
import { WordsService } from '../words/words.service';

type Status = { id: number; word: string; fetched: boolean; failed?: boolean };

describe('ScrapperService', () => {
  let statuses: Status[];
  let service: ScrapperService;
  let wordsService: { save: jest.Mock };

  const statusRepo = {
    findOne: jest.fn(async ({ where, order }: any) => {
      if (where.word !== undefined) return statuses.find((s) => s.word === where.word) ?? null;
      const pending = statuses.filter((s) => s.fetched === where.fetched);
      return (order ? pending.sort((a, b) => a.id - b.id) : pending)[0] ?? null;
    }),
    find: jest.fn(async () => []),
    save: jest.fn(async (value: any) => {
      for (const item of Array.isArray(value) ? value : [value]) {
        const existing = statuses.find((s) => s.word === item.word);
        if (existing) Object.assign(existing, item);
        else statuses.push({ id: statuses.length + 1, ...item });
      }
      return value;
    }),
  };

  /** Fake browser page: `pages` maps a requested word to the final URL and scraped content. */
  function mockPages(pages: Record<string, { url: string; words?: any[] } | Error>) {
    (openPage as jest.Mock).mockImplementation(async (url: string) => {
      const word = decodeURIComponent(url.split('/english-polish/')[1]);
      const page = pages[word];
      if (page instanceof Error) throw page;
      return {
        url: () => page.url,
        evaluate: async () => ({ words: page.words ?? [], toFetch: [] }),
      };
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    wordsService = { save: jest.fn(async (w) => ({ id: 1, ...w })) };
    service = new ScrapperService(
      statusRepo as any,
      wordsService as unknown as WordsService,
      {} as unknown as ConfigService,
    );
  });

  it('marks a word without an English-Polish page as failed instead of crashing, then moves on', async () => {
    statuses = [
      { id: 1, word: 'qwzx', fetched: false },
      { id: 2, word: 'cats', fetched: false },
    ];
    mockPages({
      qwzx: { url: 'https://dictionary.cambridge.org/spellcheck/english-polish/?q=qwzx' },
      cats: {
        url: 'https://dictionary.cambridge.org/dictionary/english-polish/cat',
        words: [{ word: 'cat', translation: 'kot', type: 'noun', tags: [], examples: [], otherForms: ['cats'] }],
      },
    });

    const saved = await service.fetchNextWord();

    expect(statuses.find((s) => s.word === 'qwzx')).toMatchObject({ fetched: true, failed: true });
    expect(saved).toHaveLength(1);
    expect(statuses.find((s) => s.word === 'cats')).toMatchObject({ fetched: true, failed: false });
  });

  it('treats browser errors (e.g. navigation timeout) the same way', async () => {
    statuses = [{ id: 1, word: 'slow', fetched: false }];
    mockPages({ slow: new Error('Navigation timeout of 30000 ms exceeded') });

    await expect(service.fetchNextWord()).resolves.toBeNull();
    expect(statuses[0]).toMatchObject({ fetched: true, failed: true });
  });

  it('skips many already-fetched words with a loop, not recursion', async () => {
    statuses = [{ id: 0, word: 'run', fetched: true }];
    const pages: Record<string, { url: string }> = {};
    for (let i = 1; i <= 30; i++) {
      statuses.push({ id: i, word: `running${i}`, fetched: false });
      pages[`running${i}`] = { url: 'https://dictionary.cambridge.org/dictionary/english-polish/run' };
    }
    mockPages(pages);

    await expect(service.fetchNextWord()).resolves.toBeNull();
    expect(statuses.every((s) => s.fetched)).toBe(true);
  });

  it('saves the lemmatized base word', async () => {
    statuses = [{ id: 1, word: 'mice', fetched: false }];
    mockPages({
      mice: {
        url: 'https://dictionary.cambridge.org/dictionary/english-polish/mice',
        words: [{ word: 'mice', translation: 'myszy', type: 'noun', tags: [], examples: [], otherForms: [] }],
      },
    });

    await service.fetchNextWord();

    expect(wordsService.save).toHaveBeenCalledWith(expect.objectContaining({ word_en: 'mice', base_word_en: 'mouse' }));
  });

  it('never runs two scrapes on the shared page at the same time', async () => {
    let active = 0;
    let maxActive = 0;
    (openPage as jest.Mock).mockImplementation(async (url: string) => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      return {
        url: () => url,
        evaluate: async () => {
          active--;
          return { words: [], toFetch: [] };
        },
      };
    });

    await Promise.all(['a', 'b', 'c'].map((w) => service.scrapeWord(w)));

    expect(maxActive).toBe(1);
  });
});
