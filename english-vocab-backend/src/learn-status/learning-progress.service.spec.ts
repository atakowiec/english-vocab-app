import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, Logger } from '@nestjs/common';
import {
  evaluateWord,
  isStrong,
  LearningProgressService,
  nextReviewDate,
  REQUIRED_IN_A_ROW_REVIEW,
  REQUIRED_STRONG_NEW,
} from './learning-progress.service';
import WordProgress from './entity/word-progress.entity';
import LearningSession from './entity/learning-session.entity';
import LearnEntry from './entity/learn-entry.entity';
import { WordsService } from '../words/words.service';
import { WordPool } from '../words/word-pool';
import { LearningMode, LearningPhase, LearningSubMode } from '../app.types';
import { User } from '../user/user.entity';

type Entry = Pick<LearnEntry, 'correct' | 'hintsUsed' | 'revealed' | 'phase' | 'mode'>;
const e = (correct: boolean, phase = LearningPhase.PRACTICE, extra: Partial<Entry> = {}): Entry => ({
  correct,
  hintsUsed: 0,
  revealed: false,
  phase,
  mode: LearningSubMode.TEST,
  ...extra,
});
const speed = (correct: boolean) => e(correct, LearningPhase.SPEED_CHECK, { mode: LearningSubMode.SPEED_TEST });
const DAY = 24 * 60 * 60 * 1000;

describe('evaluateWord', () => {
  const opts = (stage: number, extra: Partial<{ known: boolean; completed: boolean }> = {}) => ({
    stage,
    known: false,
    completed: true,
    ...extra,
  });

  it(`learns a new word after ${REQUIRED_STRONG_NEW} strong answers and the speed check`, () => {
    const entries = [e(true, LearningPhase.INTRO), e(false), e(true), e(true), speed(true)];
    expect(evaluateWord(entries, opts(0))).toEqual({ outcome: 'learned', stage: 1, lapse: false });
  });

  it('does not count hinted or revealed answers towards the target', () => {
    const entries = [
      e(true),
      e(true, LearningPhase.PRACTICE, { hintsUsed: 1 }),
      e(true, LearningPhase.PRACTICE, { revealed: true }),
      speed(true),
    ];
    expect(evaluateWord(entries, opts(0)).outcome).toBe('struggled');
  });

  it('needs the speed check even when the target is met', () => {
    const entries = [e(true), e(true), e(true), speed(false)];
    expect(evaluateWord(entries, opts(0))).toEqual({ outcome: 'struggled', stage: 0, lapse: false });
  });

  it(`moves a review up after ${REQUIRED_IN_A_ROW_REVIEW} strong answers in a row`, () => {
    expect(evaluateWord([e(true), e(true), speed(true)], opts(2))).toEqual({
      outcome: 'learned',
      stage: 3,
      lapse: false,
    });
    expect(evaluateWord([e(true), e(false), e(true), speed(true)], opts(2)).outcome).toBe('struggled');
  });

  it('keeps mastered words at stage 4', () => {
    expect(evaluateWord([e(true), e(true), speed(true)], opts(4)).stage).toBe(4);
  });

  it('drops a failed review one stage (minimum 1) and counts a lapse', () => {
    expect(evaluateWord([e(false), speed(true)], opts(3))).toEqual({ outcome: 'struggled', stage: 2, lapse: true });
    expect(evaluateWord([e(false), speed(true)], opts(1))).toEqual({ outcome: 'struggled', stage: 1, lapse: true });
  });

  it('treats "already known" words like reviews and skips stage 1', () => {
    expect(evaluateWord([e(true), e(true), speed(true)], opts(0, { known: true }))).toEqual({
      outcome: 'learned',
      stage: 2,
      lapse: false,
    });
  });

  it('leaves words untouched in an abandoned session unless they were answered wrong', () => {
    expect(evaluateWord([e(true)], opts(2, { completed: false })).outcome).toBe('untouched');
    expect(evaluateWord([e(false)], opts(2, { completed: false })).outcome).toBe('struggled');
  });
});

describe('nextReviewDate', () => {
  const now = new Date('2026-01-01T12:00:00Z');

  it.each([
    [1, 1, 2],
    [2, 4, 7],
    [3, 14, 14],
    [4, 60, 60],
  ])('stage %i is due in %i-%i days', (stage, min, max) => {
    const low = nextReviewDate(stage, now, () => 0)!;
    const high = nextReviewDate(stage, now, () => 0.9999)!;
    expect((low.getTime() - now.getTime()) / DAY).toBe(min);
    expect((high.getTime() - now.getTime()) / DAY).toBe(max);
  });

  it('has no review date for stage 0', () => {
    expect(nextReviewDate(0, now)).toBeNull();
  });
});

describe('isStrong', () => {
  it('requires a correct answer without help', () => {
    expect(isStrong({ correct: true, hintsUsed: 0, revealed: false })).toBe(true);
    expect(isStrong({ correct: true, hintsUsed: 1, revealed: false })).toBe(false);
    expect(isStrong({ correct: true, hintsUsed: 0, revealed: true })).toBe(false);
    expect(isStrong({ correct: false, hintsUsed: 0, revealed: false })).toBe(false);
  });
});

describe('LearningProgressService', () => {
  let service: LearningProgressService;
  const user = { id: 42 } as User;

  const progressQb = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getRawMany: jest.fn(),
    getRawOne: jest.fn(),
  };
  const txManager = {
    findOne: jest.fn(),
    update: jest.fn(),
    find: jest.fn(),
    save: jest.fn(),
  };
  const progressRepo = {
    createQueryBuilder: jest.fn(() => progressQb),
    manager: {
      transaction: jest.fn(async (cb: (m: typeof txManager) => Promise<unknown>) => cb(txManager)),
      find: jest.fn(),
    },
  };
  const sessionRepo = { find: jest.fn() };
  const poolWords = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, word_en: `w${i + 1}`, word_pl: `p${i + 1}` }));
  const wordsService = {
    getReportedWordIds: jest.fn(),
    getWordPool: jest.fn(),
    buildGameWords: jest.fn(),
  };

  const row = (wordId: number, stage: number, nextReviewAt: Date | null, lastSeenAt: Date | null = null) => ({
    wordId: String(wordId),
    stage: String(stage),
    nextReviewAt,
    lastSeenAt,
    modeStats: null,
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    wordsService.getReportedWordIds.mockResolvedValue(new Set());
    wordsService.getWordPool.mockResolvedValue(new WordPool(poolWords));
    wordsService.buildGameWords.mockImplementation(async (_user, ids: number[]) =>
      ids.map((id) => ({ word: { id }, similarEnWords: [], similarPlWords: [], wordLearnStatus: {} })),
    );
    progressQb.getRawMany.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LearningProgressService,
        { provide: getRepositoryToken(WordProgress), useValue: progressRepo },
        { provide: getRepositoryToken(LearningSession), useValue: sessionRepo },
        { provide: WordsService, useValue: wordsService },
      ],
    }).compile();

    service = module.get(LearningProgressService);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('getLearningWords', () => {
    const past = new Date(Date.now() - DAY);
    const future = new Date(Date.now() + 3 * DAY);

    it('rejects session sizes other than 10, 15 and 20', async () => {
      await expect(service.getLearningWords(user, 12)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('puts due reviews first and fills the rest with new words', async () => {
      progressQb.getRawMany.mockResolvedValue([row(5, 2, past), row(6, 1, future)]);

      const words = await service.getLearningWords(user, 10);

      expect(words).toHaveLength(10);
      expect(words[0].word.id).toBe(5);
      expect(words[0].progress).toMatchObject({ stage: 2, isReview: true });
      const ids = words.map((w) => w.word.id);
      expect(ids).not.toContain(6); // learned and not due: not picked while new words are left
      expect(new Set(ids).size).toBe(10);
      expect(words.slice(1).every((w) => w.progress?.stage === 0 && !w.progress.isReview)).toBe(true);
    });

    it('caps reviews at 60% of the session', async () => {
      progressQb.getRawMany.mockResolvedValue(Array.from({ length: 10 }, (_, i) => row(i + 1, 1, past)));

      const words = await service.getLearningWords(user, 10);

      expect(words.filter((w) => w.progress?.isReview)).toHaveLength(6);
      expect(words).toHaveLength(10);
    });

    it('skips reported words', async () => {
      progressQb.getRawMany.mockResolvedValue([row(5, 2, past)]);
      wordsService.getReportedWordIds.mockResolvedValue(new Set([5, 7]));

      const ids = (await service.getLearningWords(user, 10)).map((w) => w.word.id);

      expect(ids).not.toContain(5);
      expect(ids).not.toContain(7);
    });

    it('fills a short pool with upcoming reviews', async () => {
      wordsService.getWordPool.mockResolvedValue(new WordPool(poolWords.slice(0, 3)));
      progressQb.getRawMany.mockResolvedValue([row(1, 1, future), row(2, 2, future), row(3, 1, future)]);

      const ids = (await service.getLearningWords(user, 10)).map((w) => w.word.id);

      expect(ids.sort()).toEqual([1, 2, 3]);
    });
  });

  describe('evaluateSession', () => {
    const session = { id: 7, mode: LearningMode.LEARNING, user, evaluated: false, knownWordIds: [2], summary: null };
    const entry = (wordId: number, correct: boolean, phase: LearningPhase) => ({
      id: Math.random(),
      word: { id: wordId },
      correct,
      hintsUsed: 0,
      revealed: false,
      phase,
      mode: phase === LearningPhase.SPEED_CHECK ? LearningSubMode.SPEED_TEST : LearningSubMode.TEST,
      date: new Date(),
    });

    it('updates word progress once and stores the summary', async () => {
      txManager.findOne.mockResolvedValue(session);
      txManager.update.mockResolvedValueOnce({ affected: 1 });
      txManager.find
        .mockResolvedValueOnce([
          // word 1: new, learned
          entry(1, true, LearningPhase.INTRO),
          entry(1, true, LearningPhase.PRACTICE),
          entry(1, true, LearningPhase.PRACTICE),
          entry(1, true, LearningPhase.SPEED_CHECK),
          // word 2: marked known, learned → stage 2
          entry(2, true, LearningPhase.PRACTICE),
          entry(2, true, LearningPhase.PRACTICE),
          entry(2, true, LearningPhase.SPEED_CHECK),
          // word 3: review at stage 2, failed
          entry(3, false, LearningPhase.PRACTICE),
          entry(3, true, LearningPhase.SPEED_CHECK),
        ])
        .mockResolvedValueOnce([{ id: 30, word: { id: 3 }, stage: 2, lapses: 0, modeStats: null }]);

      const summary = await service.evaluateSession(7, true, () => 0);

      expect(txManager.update).toHaveBeenNthCalledWith(
        1,
        LearningSession,
        { id: 7, evaluated: false },
        { evaluated: true },
      );
      const saved = txManager.save.mock.calls[0][1] as Partial<WordProgress>[];
      const byWord = Object.fromEntries(saved.map((p) => [p.word!.id, p]));
      expect(byWord[1]).toMatchObject({ stage: 1 });
      expect(byWord[2]).toMatchObject({ stage: 2 });
      expect(byWord[3]).toMatchObject({ id: 30, stage: 1, lapses: 1 });
      expect(byWord[1].modeStats).toEqual({ TEST: { correct: 3, wrong: 0 }, SPEED_TEST: { correct: 1, wrong: 0 } });

      expect(summary.learnedWordIds).toEqual([1, 2]);
      expect(summary.struggledWordIds).toEqual([3]);
      expect(summary.scheduled.map((s) => s.wordId)).toEqual([1, 2, 3]);
      expect(summary).toMatchObject({ allAnswers: 9, correctAnswers: 8, expGained: 8 });
      expect(txManager.update).toHaveBeenLastCalledWith(LearningSession, { id: 7 }, { summary, active: false });
    });

    it('returns the stored summary for an already evaluated session', async () => {
      const stored = {
        learnedWordIds: [1],
        struggledWordIds: [],
        scheduled: [],
        correctAnswers: 1,
        allAnswers: 1,
        expGained: 1,
      };
      txManager.findOne.mockResolvedValue({ ...session, evaluated: true, summary: stored });

      await expect(service.evaluateSession(7, true)).resolves.toBe(stored);
      expect(txManager.save).not.toHaveBeenCalled();
    });

    it('does not evaluate twice when another call claimed the session first', async () => {
      txManager.findOne.mockResolvedValueOnce(session).mockResolvedValueOnce({ ...session, summary: null });
      txManager.update.mockResolvedValueOnce({ affected: 0 });

      const summary = await service.evaluateSession(7, true);

      expect(txManager.save).not.toHaveBeenCalled();
      expect(summary.learnedWordIds).toEqual([]);
    });
  });

  it('evaluateAbandonedSessions evaluates every unevaluated learning session as not completed', async () => {
    sessionRepo.find.mockResolvedValue([{ id: 3 }, { id: 4 }]);
    const spy = jest.spyOn(service, 'evaluateSession').mockResolvedValue({} as never);

    await service.evaluateAbandonedSessions(user);

    expect(sessionRepo.find).toHaveBeenCalledWith({
      where: { user: { id: 42 }, evaluated: false, mode: LearningMode.LEARNING },
      select: { id: true },
    });
    expect(spy).toHaveBeenCalledWith(3, false);
    expect(spy).toHaveBeenCalledWith(4, false);
  });

  it('getLearningProgress counts stages and new words from the pool', async () => {
    progressQb.getRawOne.mockResolvedValue({ inReview: '5', mastered: '2', dueToday: '3' });

    await expect(service.getLearningProgress(user)).resolves.toEqual({
      inReview: 5,
      mastered: 2,
      dueToday: 3,
      newAvailable: 23,
    });
  });
});
