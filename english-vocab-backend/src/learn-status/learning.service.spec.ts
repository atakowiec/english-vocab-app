// Streak freezes have their own tests (streak-freeze.spec.ts).
jest.mock('./streak-freeze', () => ({
  applyStreakFreezes: jest.fn(),
  awardStreakFreeze: jest.fn(),
}));

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BadRequestException, HttpException, Logger, NotFoundException } from '@nestjs/common';
import { LearningService, MAX_ANSWERS_PER_MINUTE, SESSION_ANSWER_WINDOW_MS, scoreAnswer } from './learning.service';
import LearnEntry from './entity/learn-entry.entity';
import LearningSession from './entity/learning-session.entity';
import { GivenAnswerInput } from './dto/given-answer.input';
import { User } from '../user/user.entity';
import { WordsService } from '../words/words.service';
import { LearningMode, LearningPhase, LearningSubMode } from '../app.types';
import { LearningProgressService } from './learning-progress.service';

describe('LearningService', () => {
  let service: LearningService;
  let emitter: { emit: jest.Mock };

  const user = { id: 42, email: 'x@y.com', name: 'john', password: 'p', exp: 0 } as unknown as User;
  const words = [
    { id: 1, word_en: 'cat', word_pl: 'kot', definition_en: 'a small furry animal' },
    { id: 2, word_en: 'dog', word_pl: 'pies', definition_en: 'a loyal animal' },
  ];
  const session = (overrides: Partial<LearningSession> = {}) =>
    ({
      id: 7,
      mode: LearningMode.SPEED_TEST,
      session_start: new Date(),
      active: true,
      ...overrides,
    }) as LearningSession;

  const insertQb = {
    insert: jest.fn().mockReturnThis(),
    into: jest.fn().mockReturnThis(),
    values: jest.fn().mockReturnThis(),
    orIgnore: jest.fn().mockReturnThis(),
    execute: jest.fn(),
  };
  const txManager = {
    find: jest.fn(),
    createQueryBuilder: jest.fn(() => insertQb),
    // daily activity upsert
    query: jest.fn(),
  };
  const repo = {
    count: jest.fn(),
    manager: {
      find: jest.fn(),
      transaction: jest.fn(async (cb: (m: typeof txManager) => Promise<void>) => cb(txManager)),
    },
  };
  const sessionRepo = {
    findOne: jest.fn(),
    update: jest.fn(),
    save: jest.fn(),
  };
  const wordsService = { getNextWords: jest.fn() };
  const progressService = {
    evaluateAbandonedSessions: jest.fn(),
    evaluateSession: jest.fn(),
    toSummaryDto: jest.fn(),
    getLearningWords: jest.fn(),
  };

  const answer = (overrides: Partial<GivenAnswerInput> = {}): GivenAnswerInput => ({
    word_id: 1,
    questionIndex: 0,
    prompt: 'cat',
    answer: 'kot',
    learnMode: LearningSubMode.SPEED_TEST,
    distractors: ['pies'],
    hintsUsed: 0,
    revealed: false,
    ...overrides,
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    repo.count.mockResolvedValue(0);
    repo.manager.find.mockImplementation(async (_entity, { where }) =>
      words.filter((w) => (where.id.value as number[]).includes(w.id)),
    );
    txManager.find.mockResolvedValue([]);
    sessionRepo.findOne.mockResolvedValue(session());
    emitter = { emit: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LearningService,
        { provide: getRepositoryToken(LearnEntry), useValue: repo },
        { provide: getRepositoryToken(LearningSession), useValue: sessionRepo },
        { provide: EventEmitter2, useValue: emitter },
        { provide: WordsService, useValue: wordsService },
        { provide: LearningProgressService, useValue: progressService },
      ],
    }).compile();

    service = module.get<LearningService>(LearningService);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('saveAnswers', () => {
    it('scores answers on the server, stores them in the session and emits words.learned', async () => {
      await service.saveAnswers(user, 7, [
        answer({ questionIndex: 0, prompt: 'cat', answer: ' KOT ' }),
        answer({ word_id: 2, questionIndex: 1, prompt: 'pies', answer: 'cat' }),
      ]);

      expect(sessionRepo.findOne).toHaveBeenCalledWith({ where: { id: 7, user: { id: 42 } } });
      const stored = insertQb.values.mock.calls[0][0];
      expect(stored).toHaveLength(2);
      expect(stored[0]).toMatchObject({
        correct: true,
        mode: LearningSubMode.SPEED_TEST,
        questionIndex: 0,
        language: 'en',
        distractors: ['pies'],
      });
      expect(stored[0].session.id).toBe(7);
      expect(stored[0].user).toBe(user);
      expect(stored[1]).toMatchObject({ correct: false, questionIndex: 1, language: 'pl' });
      expect(stored[0].date).toBeInstanceOf(Date);

      const [event, eventUser, scored] = emitter.emit.mock.calls[0];
      expect(event).toBe('words.learned');
      expect(eventUser).toBe(user);
      expect(scored.map((a) => a.correct)).toEqual([true, false]);

      // Both answers land on today's daily activity row, in the same transaction.
      const [sql, params] = txManager.query.mock.calls.at(-1) as [string, unknown[]];
      expect(sql).toContain('daily_activity');
      expect(params.slice(2)).toEqual([2, 1]);
    });

    it('ignores client-supplied "correct" and "date" fields', async () => {
      await service.saveAnswers(user, 7, [
        { ...answer({ answer: 'wrong' }), correct: true, date: new Date(0) } as unknown as GivenAnswerInput,
      ]);

      const stored = insertQb.values.mock.calls[0][0][0];
      expect(stored.correct).toBe(false);
      expect(stored.date.getTime()).toBeGreaterThan(0);
      expect(emitter.emit.mock.calls[0][2][0].correct).toBe(false);
    });

    it('does nothing for an empty batch', async () => {
      await service.saveAnswers(user, 7, []);

      expect(repo.manager.transaction).not.toHaveBeenCalled();
      expect(emitter.emit).not.toHaveBeenCalled();
    });

    it.each([
      ['negative question index', [answer({ questionIndex: -1 })]],
      ['non-integer word id', [answer({ word_id: 1.5 })]],
      ['huge answer text', [answer({ answer: 'x'.repeat(256) })]],
      ['unknown sub-mode', [answer({ learnMode: 'CHEAT' as LearningSubMode })]],
      ['too many distractors', [answer({ distractors: Array.from({ length: 11 }, () => 'x') })]],
      ['duplicate question index', [answer(), answer({ word_id: 2, prompt: 'dog' })]],
    ])('rejects malformed batches: %s', async (_name, batch) => {
      await expect(service.saveAnswers(user, 7, batch)).rejects.toBeInstanceOf(BadRequestException);
      expect(emitter.emit).not.toHaveBeenCalled();
    });

    it('rejects batches larger than 50', async () => {
      const batch = Array.from({ length: 51 }, (_, i) => answer({ questionIndex: i }));

      await expect(service.saveAnswers(user, 7, batch)).rejects.toBeInstanceOf(BadRequestException);
    });

    it("rejects sessions that don't exist or belong to someone else", async () => {
      sessionRepo.findOne.mockResolvedValue(null);

      await expect(service.saveAnswers(user, 8, [answer()])).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rejects expired sessions', async () => {
      sessionRepo.findOne.mockResolvedValue(
        session({ session_start: new Date(Date.now() - SESSION_ANSWER_WINDOW_MS - 1000) }),
      );

      await expect(service.saveAnswers(user, 7, [answer()])).rejects.toBeInstanceOf(BadRequestException);
    });

    it('accepts late answers for a session that was already ended', async () => {
      sessionRepo.findOne.mockResolvedValue(session({ active: false }));

      await service.saveAnswers(user, 7, [answer()]);

      expect(insertQb.execute).toHaveBeenCalled();
    });

    it('rejects learning sub-modes in a speed test session', async () => {
      await expect(
        service.saveAnswers(user, 7, [answer({ learnMode: LearningSubMode.DEFINITION })]),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('accepts any sub-mode in a learning session', async () => {
      sessionRepo.findOne.mockResolvedValue(session({ mode: LearningMode.LEARNING }));

      await service.saveAnswers(user, 7, [
        answer({
          learnMode: LearningSubMode.DEFINITION,
          prompt: 'a small furry animal',
          answer: 'cat',
          phase: LearningPhase.INTRO,
        }),
      ]);

      expect(insertQb.values.mock.calls[0][0][0]).toMatchObject({
        correct: true,
        mode: LearningSubMode.DEFINITION,
        phase: LearningPhase.INTRO,
      });
    });

    it('stores lifebuoys and treats hinted answers as correct but not strong', async () => {
      sessionRepo.findOne.mockResolvedValue(session({ mode: LearningMode.LEARNING }));

      await service.saveAnswers(user, 7, [answer({ learnMode: LearningSubMode.TEST, hintsUsed: 2 })]);

      expect(insertQb.values.mock.calls[0][0][0]).toMatchObject({ correct: true, hintsUsed: 2, revealed: false });
      expect(emitter.emit.mock.calls[0][2][0]).toMatchObject({ correct: true, strong: false });
    });

    it('counts a revealed answer as wrong even if it matches', async () => {
      sessionRepo.findOne.mockResolvedValue(session({ mode: LearningMode.LEARNING }));

      await service.saveAnswers(user, 7, [answer({ learnMode: LearningSubMode.TEST, revealed: true })]);

      expect(insertQb.values.mock.calls[0][0][0]).toMatchObject({ correct: false, revealed: true });
    });

    it('does not store a phase for speed test sessions', async () => {
      await service.saveAnswers(user, 7, [answer({ phase: LearningPhase.PRACTICE })]);

      expect(insertQb.values.mock.calls[0][0][0].phase).toBeNull();
    });

    it.each([
      ['negative hints', { hintsUsed: -1 }],
      ['fractional hints', { hintsUsed: 1.5 }],
      ['too many hints', { hintsUsed: 21 }],
      ['unknown phase', { phase: 'LATER' as LearningPhase }],
    ])('rejects %s', async (_name, overrides) => {
      await expect(service.saveAnswers(user, 7, [answer(overrides)])).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rate limits users who answer faster than a human could', async () => {
      repo.count.mockResolvedValue(MAX_ANSWERS_PER_MINUTE - 1);

      const error = await service
        .saveAnswers(user, 7, [answer(), answer({ word_id: 2, questionIndex: 1, prompt: 'dog', answer: 'pies' })])
        .catch((e) => e);

      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
      expect(repo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rejects answers for unknown words', async () => {
      await expect(service.saveAnswers(user, 7, [answer({ word_id: 999 })])).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects prompts that do not belong to the word', async () => {
      await expect(service.saveAnswers(user, 7, [answer({ prompt: 'dog' })])).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('does not store or reward an already-saved question again', async () => {
      txManager.find.mockResolvedValue([{ questionIndex: 0 }]);

      await service.saveAnswers(user, 7, [answer()]);

      expect(insertQb.execute).not.toHaveBeenCalled();
      expect(emitter.emit).not.toHaveBeenCalled();
    });
  });

  describe('scoreAnswer', () => {
    const word = words[0];

    it('expects the translation of an English or Polish prompt', () => {
      expect(scoreAnswer(word, answer({ prompt: 'cat', answer: 'kot' }))).toEqual({ correct: true, language: 'en' });
      expect(scoreAnswer(word, answer({ prompt: 'kot', answer: 'Cat' }))).toEqual({ correct: true, language: 'pl' });
      expect(scoreAnswer(word, answer({ prompt: 'kot', answer: 'cap' })).correct).toBe(false);
    });

    it('expects the English word for a definition prompt', () => {
      expect(scoreAnswer(word, answer({ prompt: word.definition_en, answer: 'cat' }))).toEqual({
        correct: true,
        language: 'en',
      });
      expect(scoreAnswer(word, answer({ prompt: word.definition_en, answer: 'kot' })).correct).toBe(false);
    });

    it('tolerates one misplaced pair in Word Building for longer words only', () => {
      const long = { word_en: 'garden', word_pl: 'ogród', definition_en: undefined };
      const building = (prompt: string, given: string) =>
        scoreAnswer(long, answer({ prompt, answer: given, learnMode: LearningSubMode.BUILDING })).correct;
      expect(building('ogród', 'gadren')).toBe(true);
      expect(building('ogród', 'gdaner')).toBe(false);
      expect(building('garden', 'ogórd')).toBe(true);
      expect(
        scoreAnswer(word, answer({ prompt: 'kot', answer: 'cta', learnMode: LearningSubMode.BUILDING })).correct,
      ).toBe(false);
      expect(building('ogród', '')).toBe(false);
    });

    it('tolerates small typos only in Input Mode', () => {
      const typo = { prompt: 'kot', answer: 'catt' };
      expect(scoreAnswer(word, answer({ ...typo, learnMode: LearningSubMode.INPUT })).correct).toBe(true);
      expect(scoreAnswer(word, answer({ ...typo, learnMode: LearningSubMode.SPEED_TEST })).correct).toBe(false);
      expect(scoreAnswer(word, answer({ prompt: 'kot', answer: '', learnMode: LearningSubMode.INPUT })).correct).toBe(
        false,
      );
    });
  });

  describe('sessions', () => {
    it('startSession ends the active sessions of the user and creates a new one', async () => {
      sessionRepo.save.mockImplementation(async (s) => ({ id: 9, ...s }));

      const created = await service.startSession(user, LearningMode.LEARNING);

      expect(sessionRepo.update).toHaveBeenCalledWith(
        { user: { id: 42 }, active: true },
        { active: false, endedAt: expect.any(Date) },
      );
      expect(sessionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ user: { id: 42 }, mode: LearningMode.LEARNING, active: true }),
      );
      expect(created.id).toBe(9);
      expect(progressService.evaluateAbandonedSessions).toHaveBeenCalledWith(user);
    });

    it('startSession rejects unknown modes', async () => {
      await expect(service.startSession(user, 'NOPE' as LearningMode)).rejects.toBeInstanceOf(BadRequestException);
    });

    it("endSession only looks up the user's own session", async () => {
      sessionRepo.findOne.mockResolvedValue(null);

      await expect(service.endSession(user, 7)).rejects.toBeInstanceOf(NotFoundException);
      expect(sessionRepo.findOne).toHaveBeenCalledWith({ where: { id: 7, user: { id: 42 } } });
    });

    it('endSession evaluates a learning session and returns the recap', async () => {
      sessionRepo.findOne.mockResolvedValue(session({ mode: LearningMode.LEARNING }));
      progressService.evaluateSession.mockResolvedValue({ stored: true });
      progressService.toSummaryDto.mockResolvedValue({ recap: true });

      await expect(service.endSession(user, 7)).resolves.toEqual({ recap: true });
      expect(progressService.evaluateSession).toHaveBeenCalledWith(7, true);
      expect(progressService.toSummaryDto).toHaveBeenCalledWith({ stored: true });
    });

    it('endSession of a speed test session returns only the score', async () => {
      const entryRepo = repo as unknown as { find: jest.Mock };
      entryRepo.find = jest.fn().mockResolvedValue([
        { correct: true, hintsUsed: 0, revealed: false },
        { correct: false, hintsUsed: 0, revealed: false },
      ]);

      const result = await service.endSession(user, 7);

      expect(sessionRepo.update).toHaveBeenCalledWith({ id: 7 }, { active: false, endedAt: expect.any(Date) });
      expect(progressService.evaluateSession).not.toHaveBeenCalled();
      expect(result).toMatchObject({ learned: [], allAnswers: 2, correctAnswers: 1, expGained: 1 });
    });

    it('markWordKnown adds the word to a learning session once', async () => {
      sessionRepo.findOne.mockResolvedValue(session({ mode: LearningMode.LEARNING, knownWordIds: [3] }));

      await service.markWordKnown(user, 7, 5);
      await service.markWordKnown(user, 7, 3);

      expect(sessionRepo.update).toHaveBeenCalledTimes(1);
      expect(sessionRepo.update).toHaveBeenCalledWith({ id: 7 }, { knownWordIds: [3, 5] });
    });

    it('markWordKnown rejects speed test and evaluated sessions', async () => {
      await expect(service.markWordKnown(user, 7, 5)).rejects.toBeInstanceOf(BadRequestException);

      sessionRepo.findOne.mockResolvedValue(session({ mode: LearningMode.LEARNING, evaluated: true }));
      await expect(service.markWordKnown(user, 7, 5)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('getWords', () => {
    it('returns random words for speed test', async () => {
      wordsService.getNextWords.mockResolvedValue(['w']);

      await expect(service.getWords(LearningMode.SPEED_TEST, user)).resolves.toEqual(['w']);
      expect(wordsService.getNextWords).toHaveBeenCalledWith(user);
    });

    it('returns progress-based words for learning, with the session size', async () => {
      progressService.getLearningWords.mockResolvedValue(['l']);

      await expect(service.getWords(LearningMode.LEARNING, user, 15)).resolves.toEqual(['l']);
      expect(progressService.getLearningWords).toHaveBeenCalledWith(user, 15);
    });

    it('rejects unknown modes', async () => {
      await expect(service.getWords('NOPE' as LearningMode, user)).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
