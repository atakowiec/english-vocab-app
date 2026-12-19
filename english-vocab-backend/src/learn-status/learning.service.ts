import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { addDailyActivity } from './daily-activity';
import { applyStreakFreezes, awardStreakFreeze } from './streak-freeze';
import { safeTimezone } from '../utils/timezone.util';
import { User } from '../user/user.entity';
import { InjectRepository } from '@nestjs/typeorm';
import LearnEntry from './entity/learn-entry.entity';
import { In, MoreThan, Repository } from 'typeorm';
import { GivenAnswerInput, ScoredAnswer } from './dto/given-answer.input';
import { EventEmitter2 } from '@nestjs/event-emitter';
import LearningSession from './entity/learning-session.entity';
import { normalizeAnswer, WordsService } from '../words/words.service';
import GameWord from '../words/dto/game-word.dto';
import WordEntity from '../words/dto/word.entity';
import { Language, LearningMode, LearningPhase, LearningSubMode } from '../app.types';
import { levenshtein } from '../utils/levenshtein.util';
import { DEFAULT_SESSION_SIZE, isStrong, LearningProgressService } from './learning-progress.service';
import SessionSummaryDto from './dto/session-summary.dto';
import { learningSessions } from '../metrics/metrics';

export const MAX_ANSWERS_PER_BATCH = 50;
/**
 * Upper bound on answers a user can submit per minute. A Speed Test question takes at least
 * ~4 seconds and a Pair Mode board of four pairs several seconds, so a real player stays below this.
 */
export const MAX_ANSWERS_PER_MINUTE = 40;
/** Answers can still be flushed to a session for this long after it started (e.g. after a crash). */
export const SESSION_ANSWER_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Typed answers (Input Mode) are accepted with this many typos, the same tolerance the app uses. */
export const INPUT_MODE_MAX_TYPOS = 2;
/**
 * Word Building answers of at least this many characters may have {@link BUILDING_MODE_MAX_TYPOS}
 * typos. The tiles are the right letters, so a mistake is a misplaced pair (distance 2); shorter
 * words must be exact, since one swap there is most of the word.
 */
export const BUILDING_MODE_TYPO_MIN_LENGTH = 5;
export const BUILDING_MODE_MAX_TYPOS = 2;

/** How many typos an answer of this mode may have, the same rule the app uses. */
export function maxTypos(learnMode: LearningSubMode, target: string): number {
  if (learnMode === LearningSubMode.INPUT) return INPUT_MODE_MAX_TYPOS;
  if (learnMode === LearningSubMode.BUILDING && target.length >= BUILDING_MODE_TYPO_MIN_LENGTH) {
    return BUILDING_MODE_MAX_TYPOS;
  }
  return 0;
}
const MAX_QUESTION_INDEX = 1000;
const MAX_TEXT_LENGTH = 255;
const MAX_DISTRACTORS = 10;
const MAX_HINTS = 20;
/** A session can't have more known words than the largest session size. */
const MAX_KNOWN_WORDS = 20;

/** Which sub-modes may be answered inside a session of each mode. */
const ALLOWED_SUB_MODES: Record<LearningMode, LearningSubMode[]> = {
  [LearningMode.SPEED_TEST]: [LearningSubMode.SPEED_TEST],
  [LearningMode.LEARNING]: Object.values(LearningSubMode),
};

@Injectable()
export class LearningService {
  private readonly logger = new Logger(LearningService.name);

  constructor(
    @InjectRepository(LearnEntry)
    private readonly learnEntryRepository: Repository<LearnEntry>,
    @InjectRepository(LearningSession)
    private readonly sessionRepository: Repository<LearningSession>,
    private readonly eventEmitter: EventEmitter2,
    private readonly wordsService: WordsService,
    private readonly progressService: LearningProgressService,
  ) {
    // empty
  }

  async saveAnswers(user: User, sessionId: number, answers: GivenAnswerInput[]) {
    this.logger.log(`Saving ${answers.length} answers for user ${user.id} in session ${sessionId}`);

    if (!answers.length) return;
    if (answers.length > MAX_ANSWERS_PER_BATCH) {
      throw new BadRequestException(`Answer batches cannot exceed ${MAX_ANSWERS_PER_BATCH} entries`);
    }

    this.validateBatch(answers);

    const session = await this.getAnswerableSession(user, sessionId);
    const allowed = ALLOWED_SUB_MODES[session.mode] ?? [];
    if (answers.some((answer) => !allowed.includes(answer.learnMode))) {
      throw new BadRequestException(`These answers cannot be saved in a ${session.mode} session`);
    }

    const recentAnswers = await this.learnEntryRepository.count({
      where: { user: { id: user.id }, date: MoreThan(new Date(Date.now() - 60_000)) },
    });
    if (recentAnswers + answers.length > MAX_ANSWERS_PER_MINUTE) {
      this.logger.warn(`Answer rate limit hit for user ${user.id} (${recentAnswers} in the last minute)`);
      throw new HttpException('Too many answers, slow down', HttpStatus.TOO_MANY_REQUESTS);
    }

    const wordIds = [...new Set(answers.map((answer) => answer.word_id))];
    const words = await this.learnEntryRepository.manager.find(WordEntity, { where: { id: In(wordIds) } });
    const wordsById = new Map(words.map((word) => [word.id, word]));
    if (words.length !== wordIds.length) throw new NotFoundException('One or more answer words do not exist');

    const acceptedAnswers: ScoredAnswer[] = [];
    await this.learnEntryRepository.manager.transaction(async (manager) => {
      const indexes = answers.map((answer) => answer.questionIndex);
      const existing = await manager.find(LearnEntry, {
        where: { session: { id: session.id }, questionIndex: In(indexes) },
      });
      const existingIndexes = new Set(existing.map((entry) => entry.questionIndex));
      const entries: Partial<LearnEntry>[] = [];

      for (const answer of answers) {
        const word = wordsById.get(answer.word_id)!;
        const { correct: matches, language } = scoreAnswer(word, answer);
        const revealed = answer.revealed === true;
        const hintsUsed = answer.hintsUsed ?? 0;
        // "Show answer" always counts as wrong, whatever was submitted.
        const correct = matches && !revealed;
        const scored: ScoredAnswer = {
          ...answer,
          hintsUsed,
          revealed,
          correct,
          strong: isStrong({ correct, hintsUsed, revealed }),
          language,
          date: new Date(),
        };

        // Already saved by an earlier (retried) batch.
        if (existingIndexes.has(answer.questionIndex)) continue;

        acceptedAnswers.push(scored);
        entries.push({
          user,
          session,
          word,
          correct: scored.correct,
          date: scored.date,
          mode: scored.learnMode,
          questionIndex: answer.questionIndex,
          language: scored.language,
          distractors: answer.distractors,
          hintsUsed: scored.hintsUsed,
          revealed: scored.revealed,
          phase: session.mode === LearningMode.LEARNING ? (answer.phase ?? null) : null,
        });
      }

      if (entries.length) {
        const timeZone = safeTimezone(user.timezone);
        await manager.createQueryBuilder().insert().into(LearnEntry).values(entries).orIgnore().execute();
        // Cover days missed since the last practice first, so today's answers continue the streak.
        await applyStreakFreezes(manager, user.id, timeZone);
        const firstToday = await addDailyActivity(manager, user.id, timeZone, acceptedAnswers);
        if (firstToday) await awardStreakFreeze(manager, user.id, timeZone);
      }
    });

    if (acceptedAnswers.length) this.eventEmitter.emit('words.learned', user, acceptedAnswers);
  }

  /** A batch must contain complete, well-formed answers with unique question indexes. */
  private validateBatch(answers: GivenAnswerInput[]) {
    const badText = (text: unknown) => typeof text !== 'string' || text.length > MAX_TEXT_LENGTH;
    const invalid = answers.some(
      (answer) =>
        !Number.isInteger(answer.word_id) ||
        answer.word_id <= 0 ||
        !Number.isInteger(answer.questionIndex) ||
        answer.questionIndex < 0 ||
        answer.questionIndex >= MAX_QUESTION_INDEX ||
        badText(answer.prompt) ||
        badText(answer.answer) ||
        !Object.values(LearningSubMode).includes(answer.learnMode) ||
        !Array.isArray(answer.distractors) ||
        answer.distractors.length > MAX_DISTRACTORS ||
        answer.distractors.some(badText) ||
        (answer.hintsUsed != null &&
          (!Number.isInteger(answer.hintsUsed) || answer.hintsUsed < 0 || answer.hintsUsed > MAX_HINTS)) ||
        (answer.revealed != null && typeof answer.revealed !== 'boolean') ||
        (answer.phase != null && !Object.values(LearningPhase).includes(answer.phase)),
    );
    const duplicateIndexes = new Set(answers.map((answer) => answer.questionIndex)).size !== answers.length;

    if (invalid || duplicateIndexes) {
      throw new BadRequestException('A session batch must contain complete answers with unique question indexes');
    }
  }

  /** The user's own session, recent enough to still take answers (it may already be ended). */
  private async getAnswerableSession(user: User, sessionId: number): Promise<LearningSession> {
    if (!Number.isInteger(sessionId) || sessionId <= 0) throw new BadRequestException('Invalid session id');

    const session = await this.sessionRepository.findOne({
      where: { id: sessionId, user: { id: user.id } },
    });
    if (!session) throw new NotFoundException('Learning session not found');
    if (Date.now() - session.session_start.getTime() > SESSION_ANSWER_WINDOW_MS) {
      throw new BadRequestException('This learning session has expired');
    }

    return session;
  }

  /**
   * Starts a new learning session for the user and mode, ending any other active one.
   * A learning session is a single "opening" of any learning mode.
   */
  async startSession(user: User, mode: LearningMode): Promise<LearningSession> {
    if (!Object.values(LearningMode).includes(mode)) throw new BadRequestException('Unknown learning mode');

    await this.sessionRepository.update(
      { user: { id: user.id }, active: true },
      { active: false, endedAt: new Date() },
    );
    // Learning sessions that were left without ending (app closed) still move word progress.
    await this.progressService.evaluateAbandonedSessions(user);

    const session = await this.sessionRepository.save({
      user: { id: user.id },
      session_start: new Date(),
      mode,
      active: true,
    });
    learningSessions.inc({ mode, event: 'started' });
    return session;
  }

  /**
   * Ends the user's session after it was played to the end. Learning sessions are evaluated
   * (word progress moves) and return the recap; Speed Test sessions only return the score.
   */
  async endSession(user: User, sessionId: number): Promise<SessionSummaryDto> {
    if (!Number.isInteger(sessionId) || sessionId <= 0) throw new BadRequestException('Invalid session id');

    const session = await this.sessionRepository.findOne({ where: { id: sessionId, user: { id: user.id } } });
    if (!session) throw new NotFoundException('Learning session not found');
    learningSessions.inc({ mode: session.mode, event: 'ended' });

    if (session.mode === LearningMode.LEARNING) {
      const summary = await this.progressService.evaluateSession(session.id, true);
      return await this.progressService.toSummaryDto(summary);
    }

    await this.sessionRepository.update({ id: session.id }, { active: false, endedAt: session.endedAt ?? new Date() });
    const entries = await this.learnEntryRepository.find({
      where: { session: { id: session.id } },
      select: { id: true, correct: true, hintsUsed: true, revealed: true },
    });
    return {
      learned: [],
      struggled: [],
      scheduled: [],
      allAnswers: entries.length,
      correctAnswers: entries.filter((entry) => entry.correct).length,
      expGained: entries.filter(isStrong).length,
    };
  }

  /**
   * "I already know this" for a new word: it then only needs two correct answers in a row and
   * skips the first review interval when learned.
   */
  async markWordKnown(user: User, sessionId: number, wordId: number): Promise<void> {
    if (!Number.isInteger(wordId) || wordId <= 0) throw new BadRequestException('Invalid word id');

    const session = await this.getAnswerableSession(user, sessionId);
    if (session.mode !== LearningMode.LEARNING)
      throw new BadRequestException('Only learning sessions have known words');
    if (session.evaluated) throw new BadRequestException('This learning session has already ended');

    const known = new Set(session.knownWordIds ?? []);
    if (known.has(wordId)) return;
    if (known.size >= MAX_KNOWN_WORDS) throw new BadRequestException('Too many known words in one session');

    known.add(wordId);
    await this.sessionRepository.update({ id: session.id }, { knownWordIds: [...known] });
  }

  async getWords(mode: LearningMode, user: User, count: number = DEFAULT_SESSION_SIZE): Promise<GameWord[]> {
    switch (mode) {
      case LearningMode.SPEED_TEST:
        return await this.wordsService.getNextWords(user);
      case LearningMode.LEARNING:
        return await this.progressService.getLearningWords(user, count);
      default:
        throw new BadRequestException(`Unknown learning mode: ${String(mode)}`);
    }
  }
}

/**
 * Scores an answer from what the user was shown. The prompt must be the word's English word,
 * Polish word or English definition; the expected answer is the translation (for a definition:
 * the English word).
 */
export function scoreAnswer(
  word: Pick<WordEntity, 'word_en' | 'word_pl' | 'definition_en'>,
  answer: Pick<GivenAnswerInput, 'prompt' | 'answer' | 'learnMode'>,
): { correct: boolean; language: Language } {
  let expected: string;
  let language: Language;

  if (answer.prompt === word.word_en) {
    expected = word.word_pl;
    language = Language.EN;
  } else if (answer.prompt === word.word_pl) {
    expected = word.word_en;
    language = Language.PL;
  } else if (word.definition_en && answer.prompt === word.definition_en) {
    expected = word.word_en;
    language = Language.EN;
  } else {
    throw new BadRequestException('Prompt does not match the referenced word');
  }

  const given = normalizeAnswer(answer.answer);
  const target = normalizeAnswer(expected);
  const typos = maxTypos(answer.learnMode, target);
  const correct = typos > 0 ? given.length > 0 && levenshtein(given, target) <= typos : given === target;

  return { correct, language };
}
