import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { BadRequestException, HttpException, Logger } from '@nestjs/common';
import WordEntity from './word.entity';
import { MAX_REPORTS_PER_USER_PER_DAY, REPORTS_NEEDED_TO_BAN, WordsService } from './words.service';
import { WordReport } from './word-report.entity';

describe('WordsService', () => {
  let service: WordsService;
  let repository: jest.Mocked<Repository<WordEntity>>;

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
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<WordsService>(WordsService);
    repository = module.get(getRepositoryToken(WordEntity));
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('save() should delegate to repository.save', async () => {
    const word: Omit<WordEntity, 'id'> = {
      word_en: 'test',
      word_pl: 'test-pl',
      base_word_en: 'test',
      definition_en: 'def',
      type: 'noun',
      tags: [],
      examples: [],
      other_forms: [],
      learnStatuses: [],
    };

    const saved: WordEntity = { id: 1, ...word, learnStatuses: undefined } as any;
    repository.save.mockResolvedValue(saved);

    await expect(service.save(word)).resolves.toBe(saved);
    expect(repository.save).toHaveBeenCalledWith(word);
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

  it('findSimilarEnWords() excludes correct answers, NULL-safe filters and unique texts', async () => {
    const word = { id: 123, word_en: 'apple', word_pl: 'jablko', base_word_en: 'apple', type: 'noun' } as WordEntity;
    const qb = mockQb();
    qb.getMany.mockResolvedValue([
      { id: 2, word_en: 'maple' },
      { id: 3, word_en: 'Maple ' }, // duplicate text (case/whitespace)
      { id: 4, word_en: 'ample' },
      { id: 5, word_en: 'angle' },
    ] as any);

    const result = await service.findSimilarEnWords(word);

    expect(qb.where).toHaveBeenCalledWith('word.id != :id', { id: 123 });
    expect(qb.andWhere).toHaveBeenCalledWith('word.banned = false');
    expect(qb.andWhere).toHaveBeenCalledWith('LOWER(TRIM(word.word_en)) != LOWER(TRIM(:answer))', { answer: 'apple' });
    // an English word with the same Polish translation would also be a correct answer
    expect(qb.andWhere).toHaveBeenCalledWith('LOWER(TRIM(word.word_pl)) != LOWER(TRIM(:prompt))', { prompt: 'jablko' });
    expect(qb.andWhere).toHaveBeenCalledWith('CHAR_LENGTH(word.word_en) BETWEEN :length_min AND :length_max', {
      length_min: 4,
      length_max: 6,
    });
    expect(qb.andWhere).toHaveBeenCalledWith('(word.base_word_en IS NULL OR word.base_word_en != :baseWord)', {
      baseWord: 'apple',
    });
    expect(qb.andWhere).toHaveBeenCalledWith('word.type = :type', { type: 'noun' });
    expect(result.map((w) => w.id)).toEqual([2, 4, 5]);
  });

  it('findSimilarPlWords() skips base word/type filters when they are NULL and falls back to any words', async () => {
    const word = { id: 1, word_en: 'cat', word_pl: 'kot', base_word_en: null, type: null } as any as WordEntity;
    const qb = mockQb();
    qb.getMany
      .mockResolvedValueOnce([{ id: 5, word_pl: 'pies' }] as any)
      .mockResolvedValueOnce([{ id: 5, word_pl: 'pies' }, { id: 6, word_pl: 'krowa' }, { id: 7, word_pl: 'koń' }] as any);

    const result = await service.findSimilarPlWords(word);

    const filters = qb.andWhere.mock.calls.map((call) => call[0]);
    expect(filters).not.toContain('(word.base_word_en IS NULL OR word.base_word_en != :baseWord)');
    expect(filters).not.toContain('word.type = :type');
    expect(result.map((w) => w.word_pl)).toEqual(['pies', 'krowa', 'koń']);
  });

  it('getNextWords() picks 20 random ids without joins, then loads them with learn statuses', async () => {
    const idQb = { ...mockQb(), select: jest.fn().mockReturnThis(), getRawMany: jest.fn() } as any;
    const loadQb = { ...mockQb(), leftJoinAndSelect: jest.fn().mockReturnThis(), whereInIds: jest.fn().mockReturnThis() } as any;
    (repository.createQueryBuilder as jest.Mock).mockReturnValueOnce(idQb).mockReturnValueOnce(loadQb);
    idQb.getRawMany.mockResolvedValue([{ id: '2' }, { id: '1' }]);
    loadQb.getMany.mockResolvedValue([
      { id: 1, word_en: 'cat', word_pl: 'kot', learnStatuses: [{ correct: true }, { correct: false }] },
      { id: 2, word_en: 'dog', word_pl: 'pies', learnStatuses: [] },
    ]);
    jest.spyOn(service, 'findSimilarEnWords').mockResolvedValue([]);
    jest.spyOn(service, 'findSimilarPlWords').mockResolvedValue([]);

    const result = await service.getNextWords('SPEED_MODE', { id: 9 } as any);

    expect(idQb.limit).toHaveBeenCalledWith(20);
    expect(idQb.leftJoinAndSelect).toBeUndefined();
    expect(loadQb.whereInIds).toHaveBeenCalledWith([2, 1]);
    expect(result.map((r) => r.word.id)).toEqual([2, 1]); // random order kept
    expect(result[1].wordLearnStatus).toEqual({ allAnswers: 2, correctAnswers: 1, incorrectAnswers: 1 });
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
