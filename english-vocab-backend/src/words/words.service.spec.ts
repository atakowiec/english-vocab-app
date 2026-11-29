import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { BadRequestException, HttpException, Logger } from '@nestjs/common';
import WordEntity from './dto/word.entity';
import { MAX_REPORTS_PER_USER_PER_DAY, REPORTS_NEEDED_TO_BAN, WORD_POOL_TTL_MS, WordsService } from './words.service';
import { WordReport } from './dto/word-report.entity';
import { wordContentKey } from './word-content-key';

describe('WordsService', () => {
  let service: WordsService;
  let repository: jest.Mocked<Repository<WordEntity>>;
  let reportRepository: jest.Mocked<Repository<WordReport>>;

  beforeEach(async () => {
    const repositoryMock: Partial<jest.Mocked<Repository<WordEntity>>> = {
      save: jest.fn(),
      find: jest.fn(),
      count: jest.fn(),
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
      manager: { transaction: jest.fn() } as any,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WordsService,
        {
          provide: getRepositoryToken(WordEntity),
          useValue: repositoryMock,
        },
        {
          provide: getRepositoryToken(WordReport),
          useValue: { createQueryBuilder: jest.fn() },
        },
      ],
    }).compile();

    service = module.get<WordsService>(WordsService);
    repository = module.get(getRepositoryToken(WordEntity));
    reportRepository = module.get(getRepositoryToken(WordReport));
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('save', () => {
    const word = {
      word_en: 'test',
      word_pl: 'test-pl',
      base_word_en: 'test',
      definition_en: 'def',
      type: 'noun',
      tags: [],
      examples: [],
      other_forms: [],
      learnEntries: [],
    };
    const key = wordContentKey(word);

    it('stores a new word with its content key', async () => {
      const saved = { id: 1, ...word, contentKey: key } as unknown as WordEntity;
      repository.findOne.mockResolvedValue(null);
      repository.save.mockResolvedValue(saved);

      await expect(service.save(word)).resolves.toBe(saved);
      expect(repository.findOne).toHaveBeenCalledWith({ where: { contentKey: key } });
      expect(repository.save).toHaveBeenCalledWith({ ...word, contentKey: key });
    });

    it('returns the existing row instead of storing a duplicate', async () => {
      const existing = { id: 7, ...word, contentKey: key } as unknown as WordEntity;
      repository.findOne.mockResolvedValue(existing);

      await expect(service.save(word)).resolves.toBe(existing);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('updates an existing word by id and recomputes its key', async () => {
      const changed = { ...word, id: 3, definition_en: 'new definition' };
      repository.save.mockResolvedValue(changed as unknown as WordEntity);

      await service.save(changed);

      expect(repository.findOne).not.toHaveBeenCalled();
      expect(repository.save).toHaveBeenCalledWith({ ...changed, contentKey: wordContentKey(changed) });
    });
  });

  it('wordContentKey is a SHA-1 hex string that changes with the content and treats null like undefined', () => {
    expect(wordContentKey(word())).toMatch(/^[0-9a-f]{40}$/);
    expect(wordContentKey(word())).not.toBe(wordContentKey({ ...word(), definition_en: 'other' }));
    expect(wordContentKey({ ...word(), type: null, definition_en: null })).toBe(
      wordContentKey({ ...word(), type: undefined, definition_en: undefined }),
    );

    function word() {
      return { word_en: 'cat', word_pl: 'kot', type: 'noun', definition_en: 'an animal' };
    }
  });

  function mockQb() {
    const qb: Partial<jest.Mocked<SelectQueryBuilder<WordEntity>>> = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      offset: jest.fn().mockReturnThis(),
      getOne: jest.fn(),
      getMany: jest.fn(),
    };
    (repository.createQueryBuilder as jest.Mock).mockReturnValue(qb);
    return qb as jest.Mocked<SelectQueryBuilder<WordEntity>>;
  }

  describe('getNextWords', () => {
    const poolRows = [
      { id: 1, word_en: 'cat', word_pl: 'kot', base_word_en: 'cat', type: 'noun' },
      { id: 2, word_en: 'dog', word_pl: 'pies', base_word_en: 'dog', type: 'noun' },
      { id: 3, word_en: 'cow', word_pl: 'krowa', base_word_en: 'cow', type: 'noun' },
      { id: 4, word_en: 'pig', word_pl: 'świnia', base_word_en: 'pig', type: 'noun' },
      { id: 5, word_en: 'hen', word_pl: 'kura', base_word_en: 'hen', type: 'noun' },
    ];
    let reportQb: any;
    let countQb: any;
    let poolQb: any;

    beforeEach(() => {
      poolQb = {
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue(poolRows),
      };
      reportQb = {
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([{ wordId: '5' }]),
      };
      countQb = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([{ wordId: '1', allAnswers: '4', correctAnswers: '3' }]),
      };
      (repository.createQueryBuilder as jest.Mock).mockReturnValue(poolQb);
      (reportRepository.createQueryBuilder as jest.Mock).mockReturnValue(reportQb);
      (repository.manager as any).createQueryBuilder = jest.fn().mockReturnValue(countQb);
      (repository.find as jest.Mock).mockImplementation(async ({ where }) =>
        poolRows
          .filter((w) => (where.id.value as number[]).includes(w.id))
          .map((w) => ({ ...w, examples: [], tags: [] })),
      );
    });

    it('uses the cached pool: no ORDER BY RAND(), 3 small queries per call', async () => {
      const result = await service.getNextWords({ id: 9 } as any);

      const ids = result.map((r) => r.word.id).sort();
      expect(ids).toEqual([1, 2, 3, 4]); // 5 was reported by this user
      expect(poolQb.getMany).toHaveBeenCalledTimes(1);
      expect(repository.find).toHaveBeenCalledTimes(1);
      expect(countQb.getRawMany).toHaveBeenCalledTimes(1);
      expect(reportQb.getRawMany).toHaveBeenCalledTimes(1);

      const cat = result.find((r) => r.word.id === 1)!;
      expect(cat.wordLearnStatus).toEqual({ allAnswers: 4, correctAnswers: 3, incorrectAnswers: 1 });
      expect(cat.similarPlWords).toHaveLength(3);
      expect(cat.similarPlWords).not.toContain('kot');

      // a second call within the TTL does not reload the pool
      await service.getNextWords({ id: 9 } as any);
      expect(poolQb.getMany).toHaveBeenCalledTimes(1);
    });

    it('reloads the pool after invalidation and after the TTL', async () => {
      await service.getWordPool();
      service.invalidateWordPool();
      await service.getWordPool();
      expect(poolQb.getMany).toHaveBeenCalledTimes(2);

      jest.useFakeTimers().setSystemTime(Date.now() + WORD_POOL_TTL_MS + 1);
      await service.getWordPool();
      expect(poolQb.getMany).toHaveBeenCalledTimes(3);
      jest.useRealTimers();
    });

    it('concurrent calls share a single pool load', async () => {
      await Promise.all([service.getWordPool(), service.getWordPool(), service.getWordPool()]);
      expect(poolQb.getMany).toHaveBeenCalledTimes(1);
    });
  });

  it('getAll() should call repository.find', async () => {
    const expected: WordEntity[] = [{ id: 1 } as any, { id: 2 } as any];
    repository.find.mockResolvedValue(expected);

    await expect(service.getAll()).resolves.toBe(expected);
    expect(repository.find).toHaveBeenCalled();
  });

  it('getWordOfTheDay() should compute deterministic offset and return one word', async () => {
    const qb = mockQb();
    repository.count.mockResolvedValue(10);

    const word: WordEntity = { id: 7 } as any;
    qb.getOne.mockResolvedValue(word);

    // Freeze time to a known instant; service uses new Date() and local timezone adjustment
    jest.useFakeTimers().setSystemTime(new Date('2025-01-04T12:00:00.000Z'));

    const result = await service.getWordOfTheDay();

    expect(repository.createQueryBuilder).toHaveBeenCalledWith('word');
    expect(repository.count).toHaveBeenCalledWith({ where: { banned: false } });
    expect(qb.where).toHaveBeenCalledWith('word.banned = false');
    expect(qb.orderBy).toHaveBeenCalledWith('word.id');

    // Compute expected offset the same way as the service
    const now = new Date();
    const localMillis = now.getTime() - now.getTimezoneOffset() * 60_000;
    const dayOfTheCentury = Math.floor(localMillis / 86_400_000) * 69;
    const expectedOffset = dayOfTheCentury % 10;
    expect(qb.offset).toHaveBeenCalledWith(expectedOffset);

    expect(qb.limit).toHaveBeenCalledWith(1);
    expect(qb.getOne).toHaveBeenCalled();
    expect(result).toBe(word);

    jest.useRealTimers();
  });

  it('getWordOfTheDay() should throw a clear error when there are no words (no NaN offset)', async () => {
    const qb = mockQb();
    repository.count.mockResolvedValue(0);

    await expect(service.getWordOfTheDay()).rejects.toThrow('No words in the database');
    expect(qb.offset).not.toHaveBeenCalled();
  });

  it('getWordOfTheDay() should throw when repository returns no word', async () => {
    const qb = mockQb();
    repository.count.mockResolvedValue(5);
    // @ts-ignore
    qb.getOne.mockResolvedValue(undefined);

    await expect(service.getWordOfTheDay()).rejects.toThrow('No words in the database');
    expect(repository.createQueryBuilder).toHaveBeenCalledWith('word');
  });
  describe('saveWordReport', () => {
    const user = { id: 7 } as any;
    let reports: { exists: jest.Mock; count: jest.Mock; save: jest.Mock; createQueryBuilder: jest.Mock };
    let manager: { getRepository: jest.Mock; update: jest.Mock };
    let reporters: number;

    beforeEach(() => {
      jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      reporters = 1;
      reports = {
        exists: jest.fn().mockResolvedValue(false),
        count: jest.fn().mockResolvedValue(0),
        save: jest.fn(),
        createQueryBuilder: jest.fn(() => ({
          select: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          getRawOne: jest.fn(async () => ({ reporters: String(reporters) })),
        })),
      };
      manager = { getRepository: jest.fn(() => reports), update: jest.fn() };
      (repository.manager.transaction as jest.Mock).mockImplementation(async (cb) => cb(manager));
      (repository.findOne as jest.Mock).mockResolvedValue({ id: 3, banned: false });
    });

    it('stores the report but does not ban the word after a single report', async () => {
      await service.saveWordReport(3, 'Spam', user);

      expect(reports.save).toHaveBeenCalledWith({ word: { id: 3 }, user: { id: 7 }, reason: 'Spam' });
      expect(manager.update).not.toHaveBeenCalled();
    });

    it(`bans the word once ${REPORTS_NEEDED_TO_BAN} different users reported it`, async () => {
      reporters = REPORTS_NEEDED_TO_BAN;

      await service.saveWordReport(3, 'Incorrect information', user);

      expect(manager.update).toHaveBeenCalledWith(WordEntity, { id: 3 }, { banned: true });
    });

    it('ignores repeated reports of the same word by the same user', async () => {
      reports.exists.mockResolvedValue(true);

      await service.saveWordReport(3, 'Spam', user);

      expect(reports.save).not.toHaveBeenCalled();
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('limits how many reports a user can send per day', async () => {
      reports.count.mockResolvedValue(MAX_REPORTS_PER_USER_PER_DAY);

      const error = await service.saveWordReport(3, 'Spam', user).catch((e) => e);

      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
      expect(reports.save).not.toHaveBeenCalled();
    });

    it('rejects unknown reasons and invalid ids', async () => {
      await expect(service.saveWordReport(3, 'x'.repeat(300), user)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.saveWordReport(-1, 'Spam', user)).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.manager.transaction).not.toHaveBeenCalled();
    });

    it('silently ignores reports for words that do not exist', async () => {
      (repository.findOne as jest.Mock).mockResolvedValue(null);

      await expect(service.saveWordReport(3, 'Spam', user)).resolves.toBeUndefined();
      expect(repository.manager.transaction).not.toHaveBeenCalled();
    });
  });
});
