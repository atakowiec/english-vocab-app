import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BadRequestException, HttpException, Logger, NotFoundException } from '@nestjs/common';
import { LearnStatusService, MAX_ANSWERS_PER_MINUTE } from './learn-status.service';
import WordLearnEntry from './dto/word-learn-entry.entity';
import { GivenAnswerInput } from './dto/given-answer.input';
import { User } from '../user/user.entity';

describe('LearnStatusService', () => {
  let service: LearnStatusService;
  let emitter: { emit: jest.Mock };

  const user = {
    id: 42,
    email: 'x@y.com',
    name: 'john',
    password: 'p',
    wordLearnEntries: [],
    exp: 0,
  } as unknown as User;
  const words = [
    { id: 1, word_en: 'cat', word_pl: 'kot' },
    { id: 2, word_en: 'dog', word_pl: 'pies' },
  ];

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
  };
  const repo = {
    count: jest.fn(),
    manager: {
      find: jest.fn(),
      transaction: jest.fn(async (cb: (m: typeof txManager) => Promise<void>) => cb(txManager)),
    },
  };

  const answer = (overrides: Partial<GivenAnswerInput> = {}): GivenAnswerInput => ({
    word_id: 1,
    sessionId: 'session-1',
    questionIndex: 0,
    prompt: 'cat',
    answer: 'kot',
    ...overrides,
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    repo.count.mockResolvedValue(0);
    repo.manager.find.mockImplementation(async (_entity, { where }) =>
      words.filter((w) => (where.id.value as number[]).includes(w.id)),
    );
    txManager.find.mockResolvedValue([]);
    emitter = { emit: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LearnStatusService,
        { provide: getRepositoryToken(WordLearnEntry), useValue: repo },
        { provide: EventEmitter2, useValue: emitter },
      ],
    }).compile();

    service = module.get<LearnStatusService>(LearnStatusService);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('scores answers on the server, stores them and emits words.learned', async () => {
    await service.saveAnswers(user, [
      answer({ questionIndex: 0, prompt: 'cat', answer: ' KOT ' }),
      answer({ word_id: 2, questionIndex: 1, prompt: 'pies', answer: 'cat' }),
    ]);

    const stored = insertQb.values.mock.calls[0][0];
    expect(stored).toHaveLength(2);
    expect(stored[0]).toMatchObject({ correct: true, mode: 'SPEED_MODE', sessionId: 'session-1', questionIndex: 0 });
    expect(stored[1]).toMatchObject({ correct: false, questionIndex: 1 });
    expect(stored[0].date).toBeInstanceOf(Date);

    const [event, eventUser, scored] = emitter.emit.mock.calls[0];
    expect(event).toBe('words.learned');
    expect(eventUser).toBe(user);
    expect(scored.map((a) => a.correct)).toEqual([true, false]);
  });

  it('ignores a client-supplied "correct" flag', async () => {
    await service.saveAnswers(user, [{ ...answer({ answer: 'wrong' }), correct: true } as any]);

    expect(insertQb.values.mock.calls[0][0][0].correct).toBe(false);
    expect(emitter.emit.mock.calls[0][2][0].correct).toBe(false);
  });

  it('does nothing for an empty batch', async () => {
    await service.saveAnswers(user, []);

    expect(repo.manager.transaction).not.toHaveBeenCalled();
    expect(emitter.emit).not.toHaveBeenCalled();
  });

  it.each([
    ['missing session id', [answer({ sessionId: '' })]],
    ['negative question index', [answer({ questionIndex: -1 })]],
    ['non-integer word id', [answer({ word_id: 1.5 })]],
    ['huge answer text', [answer({ answer: 'x'.repeat(256) })]],
    ['duplicate question index', [answer(), answer({ word_id: 2, prompt: 'dog' })]],
    ['multiple sessions', [answer(), answer({ sessionId: 'session-2', questionIndex: 1 })]],
  ])('rejects malformed batches: %s', async (_name, batch) => {
    await expect(service.saveAnswers(user, batch)).rejects.toBeInstanceOf(BadRequestException);
    expect(emitter.emit).not.toHaveBeenCalled();
  });

  it('rejects batches larger than 50', async () => {
    const batch = Array.from({ length: 51 }, (_, i) => answer({ questionIndex: i }));

    await expect(service.saveAnswers(user, batch)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rate limits users who answer faster than a human could', async () => {
    repo.count.mockResolvedValue(MAX_ANSWERS_PER_MINUTE - 1);

    const error = await service
      .saveAnswers(user, [answer(), answer({ word_id: 2, questionIndex: 1, prompt: 'dog', answer: 'pies' })])
      .catch((e) => e);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
    expect(repo.manager.transaction).not.toHaveBeenCalled();
  });

  it('rejects answers for unknown words', async () => {
    await expect(service.saveAnswers(user, [answer({ word_id: 999 })])).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects prompts that do not belong to the word', async () => {
    await expect(service.saveAnswers(user, [answer({ prompt: 'dog' })])).rejects.toBeInstanceOf(BadRequestException);
  });

  it('does not store or reward an already-saved question again', async () => {
    txManager.find.mockResolvedValue([{ questionIndex: 0 }]);

    await service.saveAnswers(user, [answer()]);

    expect(insertQb.execute).not.toHaveBeenCalled();
    expect(emitter.emit).not.toHaveBeenCalled();
  });
});
