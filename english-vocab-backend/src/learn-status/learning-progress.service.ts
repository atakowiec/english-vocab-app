import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { User } from '../user/user.entity';
import WordEntity from '../words/dto/word.entity';
import GameWord from '../words/dto/game-word.dto';
import { WordsService } from '../words/words.service';
import { LearningMode, LearningPhase, LearningSubMode } from '../app.types';
import LearnEntry from './entity/learn-entry.entity';
import LearningSession from './entity/learning-session.entity';
import WordProgress from './entity/word-progress.entity';
import SessionSummaryDto from './dto/session-summary.dto';
import LearningProgressDto from './dto/learning-progress.dto';
import { ModeStatDto } from './dto/word-progress.dto';
import type { ModeStats, SessionSummary } from './learning-progress.types';
import { periodStarts, safeTimezone } from '../utils/timezone.util';

/** Session lengths the user can pick in the lobby. */
export const SESSION_SIZES = [10, 15, 20] as const;
export const DEFAULT_SESSION_SIZE = 20;
/** At most this share of a session is reviews, so there are always some new words. */
export const MAX_REVIEW_SHARE = 0.6;
/** At most this share of a session is new words that were struggled with before. */
export const MAX_RETRY_SHARE = 0.25;

/**
 * Practice slots every word has to pass with a strong answer in one session (mirrors the app's
 * engine): slot A in one of the first modes, slot B in one of the second, as two separate answers.
 */
export const PRACTICE_SLOT_MODES: [LearningSubMode[], LearningSubMode[]] = [
  [LearningSubMode.TEST, LearningSubMode.DEFINITION],
  [LearningSubMode.DEFINITION, LearningSubMode.INPUT, LearningSubMode.BUILDING],
];
/** Stage 1–3: waiting for review 1–3. Stage 4: mastered, never reviewed again. */
export const MAX_STAGE = 4;
/** Days from the session that reached a stage until that stage's review: [min, max]. */
export const REVIEW_INTERVAL_DAYS: Record<number, [number, number]> = {
  1: [3, 7],
  2: [14, 21],
  3: [60, 60],
};
const DAY_MS = 24 * 60 * 60 * 1000;

type EntryLike = Pick<LearnEntry, 'correct' | 'hintsUsed' | 'revealed' | 'phase' | 'mode'>;

export type WordOutcome = 'learned' | 'struggled' | 'untouched';

export type WordEvaluation = {
  outcome: WordOutcome;
  stage: number;
  /** A review was failed. */
  lapse: boolean;
};

/** Correct without lifebuoys or "Show answer". */
export function isStrong(entry: Pick<EntryLike, 'correct' | 'hintsUsed' | 'revealed'>): boolean {
  return entry.correct && !entry.hintsUsed && !entry.revealed;
}

/** When a word at `stage` is due again; null for a new (stage 0) or mastered (stage 4) word. */
export function nextReviewDate(stage: number, now: Date, rng: () => number = Math.random): Date | null {
  const interval = REVIEW_INTERVAL_DAYS[stage];
  if (!interval) return null;
  const [min, max] = interval;
  const days = min + Math.floor(rng() * (max - min + 1));
  return new Date(now.getTime() + days * DAY_MS);
}

/** Did these answers pass both practice slots (one strong answer for each, two different answers)? */
export function passedPracticeSlots(entries: EntryLike[]): boolean {
  const strong = entries.filter((entry) => entry.phase === LearningPhase.PRACTICE && isStrong(entry));
  const [slotA, slotB] = PRACTICE_SLOT_MODES;
  const forA = strong.filter((entry) => slotA.includes(entry.mode)).length;
  const forB = strong.filter((entry) => slotB.includes(entry.mode)).length;
  const forEither = strong.filter((entry) => slotA.includes(entry.mode) || slotB.includes(entry.mode)).length;
  return forA >= 1 && forB >= 1 && forEither >= 2;
}

/**
 * Decides what one session did to a word, from that word's answers in the session (in order).
 *
 * Learned = both practice slots passed (see PRACTICE_SLOT_MODES) and a strong answer in the speed check.
 * - New word: learned → stage 1 (or 2 if the user marked it "already known"); otherwise stays new.
 * - Review: learned → next stage (stage 4 = mastered); failed → one stage back (min. 1).
 * - An abandoned session only counts a failure if the word was actually answered wrong.
 */
export function evaluateWord(
  entries: EntryLike[],
  { stage, known, completed }: { stage: number; known: boolean; completed: boolean },
): WordEvaluation {
  const isNew = stage === 0;
  const targetMet = passedPracticeSlots(entries);
  const speedPassed = entries.some((entry) => entry.phase === LearningPhase.SPEED_CHECK && isStrong(entry));
  if (targetMet && speedPassed) {
    const next = isNew ? (known ? 2 : 1) : Math.min(stage + 1, MAX_STAGE);
    return { outcome: 'learned', stage: next, lapse: false };
  }

  const answeredWrong = entries.some((entry) => !entry.correct || entry.revealed);
  if (!completed && !answeredWrong) return { outcome: 'untouched', stage, lapse: false };

  if (isNew) return { outcome: 'struggled', stage: 0, lapse: false };
  return { outcome: 'struggled', stage: Math.max(1, stage - 1), lapse: true };
}

function addModeStats(stats: ModeStats | null, entries: EntryLike[]): ModeStats {
  const next: ModeStats = { ...(stats ?? {}) };
  for (const entry of entries) {
    const current = next[entry.mode] ?? { correct: 0, wrong: 0 };
    next[entry.mode] = isStrong(entry)
      ? { ...current, correct: current.correct + 1 }
      : { ...current, wrong: current.wrong + 1 };
  }
  return next;
}

export function toModeStatDtos(stats: ModeStats | null | undefined): ModeStatDto[] {
  return Object.entries(stats ?? {}).map(([mode, value]) => ({
    mode: mode as LearningSubMode,
    correct: value?.correct ?? 0,
    wrong: value?.wrong ?? 0,
  }));
}

type ProgressRow = {
  wordId: number;
  stage: number;
  nextReviewAt: Date | null;
  lastSeenAt: Date | null;
  modeStats: ModeStats | null;
};

@Injectable()
export class LearningProgressService {
  private readonly logger = new Logger(LearningProgressService.name);

  constructor(
    @InjectRepository(WordProgress)
    private readonly progressRepository: Repository<WordProgress>,
    @InjectRepository(LearningSession)
    private readonly sessionRepository: Repository<LearningSession>,
    private readonly wordsService: WordsService,
  ) {
    // empty
  }

  /**
   * Updates word progress from a learning session's answers, once. Repeated calls (or a call
   * after the session was evaluated as abandoned) return the stored summary.
   */
  async evaluateSession(
    sessionId: number,
    completed: boolean,
    rng: () => number = Math.random,
  ): Promise<SessionSummary> {
    const summary = await this.progressRepository.manager.transaction(async (manager) => {
      const session = await manager.findOne(LearningSession, {
        where: { id: sessionId },
        relations: { user: true },
      });
      if (!session) throw new BadRequestException('Learning session not found');
      if (session.evaluated && session.summary) return session.summary;

      // Claim the evaluation; a concurrent call that loses the race returns the stored result.
      const claimed = await manager.update(LearningSession, { id: sessionId, evaluated: false }, { evaluated: true });
      if (!claimed.affected) {
        const stored = await manager.findOne(LearningSession, { where: { id: sessionId } });
        return stored?.summary ?? emptySummary();
      }

      const result = await this.applySession(manager, session, completed, rng);
      await manager.update(
        LearningSession,
        { id: sessionId },
        { summary: result, active: false, endedAt: session.endedAt ?? new Date() },
      );
      return result;
    });

    this.logger.log(
      `Evaluated session ${sessionId}: ${summary.learnedWordIds.length} learned, ${summary.struggledWordIds.length} struggled`,
    );
    return summary;
  }

  private async applySession(
    manager: EntityManager,
    session: LearningSession,
    completed: boolean,
    rng: () => number,
  ): Promise<SessionSummary> {
    const entries = await manager.find(LearnEntry, {
      where: { session: { id: session.id } },
      relations: { word: true },
      order: { id: 'ASC' },
    });

    const byWord = new Map<number, LearnEntry[]>();
    for (const entry of entries) {
      byWord.set(entry.word.id, [...(byWord.get(entry.word.id) ?? []), entry]);
    }

    const summary = emptySummary();
    summary.allAnswers = entries.length;
    summary.correctAnswers = entries.filter((entry) => entry.correct).length;
    summary.expGained = entries.filter(isStrong).length;
    if (!byWord.size) return summary;

    const wordIds = [...byWord.keys()];
    const existing = await manager.find(WordProgress, {
      where: { user: { id: session.user.id }, word: { id: In(wordIds) } },
      relations: { word: true },
    });
    const progressByWord = new Map(existing.map((progress) => [progress.word.id, progress]));
    const known = new Set(session.knownWordIds ?? []);
    const now = new Date();

    const toSave: Partial<WordProgress>[] = [];
    for (const [wordId, wordEntries] of byWord) {
      const progress = progressByWord.get(wordId);
      const stage = progress?.stage ?? 0;
      const evaluation = evaluateWord(wordEntries, { stage, known: known.has(wordId), completed });
      const lastSeenAt = wordEntries.reduce(
        (latest, entry) => (entry.date > latest ? entry.date : latest),
        new Date(0),
      );

      let nextReviewAt = progress?.nextReviewAt ?? null;
      if (evaluation.outcome === 'learned') nextReviewAt = nextReviewDate(evaluation.stage, now, rng);
      else if (evaluation.outcome === 'struggled') {
        nextReviewAt = evaluation.stage === 0 ? null : new Date(now.getTime() + DAY_MS);
      }

      toSave.push({
        ...(progress ? { id: progress.id } : {}),
        user: { id: session.user.id } as User,
        word: { id: wordId } as WordEntity,
        stage: evaluation.stage,
        nextReviewAt,
        lastSeenAt,
        modeStats: addModeStats(progress?.modeStats ?? null, wordEntries),
        lapses: (progress?.lapses ?? 0) + (evaluation.lapse ? 1 : 0),
      });

      if (evaluation.outcome === 'learned') summary.learnedWordIds.push(wordId);
      if (evaluation.outcome === 'struggled') summary.struggledWordIds.push(wordId);
      if (evaluation.outcome !== 'untouched' && nextReviewAt) {
        summary.scheduled.push({ wordId, stage: evaluation.stage, nextReviewAt: nextReviewAt.toISOString() });
      }
    }

    await manager.save(WordProgress, toSave);
    return summary;
  }

  /** Evaluates the user's older learning sessions that were never ended (app closed mid-session). */
  async evaluateAbandonedSessions(user: User): Promise<void> {
    const stale = await this.sessionRepository.find({
      where: { user: { id: user.id }, evaluated: false, mode: LearningMode.LEARNING },
      select: { id: true },
    });
    for (const session of stale) {
      await this.evaluateSession(session.id, false);
    }
  }

  /** Turns a stored summary into the GraphQL recap (loads the words). */
  async toSummaryDto(summary: SessionSummary): Promise<SessionSummaryDto> {
    const ids = [
      ...new Set([...summary.learnedWordIds, ...summary.struggledWordIds, ...summary.scheduled.map((s) => s.wordId)]),
    ];
    const words = ids.length ? await this.progressRepository.manager.find(WordEntity, { where: { id: In(ids) } }) : [];
    const byId = new Map(words.map((word) => [word.id, word]));
    const pick = (wordIds: number[]) => wordIds.map((id) => byId.get(id)).filter((word): word is WordEntity => !!word);

    return {
      learned: pick(summary.learnedWordIds),
      struggled: pick(summary.struggledWordIds),
      scheduled: summary.scheduled
        .filter((item) => byId.has(item.wordId))
        .map((item) => ({
          word: byId.get(item.wordId)!,
          stage: item.stage,
          nextReviewAt: item.nextReviewAt ? new Date(item.nextReviewAt) : null,
        })),
      correctAnswers: summary.correctAnswers,
      allAnswers: summary.allAnswers,
      expGained: summary.expGained,
    };
  }

  /**
   * Words for a learning session: due reviews first (capped), then new words the user struggled
   * with before, then fresh new words; gaps are filled with more reviews and upcoming words.
   */
  async getLearningWords(user: User, count: number = DEFAULT_SESSION_SIZE): Promise<GameWord[]> {
    if (!(SESSION_SIZES as readonly number[]).includes(count)) {
      throw new BadRequestException(`Session size must be one of ${SESSION_SIZES.join(', ')}`);
    }

    const [rows, reported, pool] = await Promise.all([
      this.getProgressRows(user),
      this.wordsService.getReportedWordIds(user),
      this.wordsService.getWordPool(),
    ]);
    const now = Date.now();
    const usable = rows.filter((row) => !reported.has(row.wordId));
    const byNextReview = (a: ProgressRow, b: ProgressRow) =>
      (a.nextReviewAt?.getTime() ?? 0) - (b.nextReviewAt?.getTime() ?? 0);

    const due = usable
      .filter((row) => row.stage >= 1 && row.nextReviewAt && row.nextReviewAt.getTime() <= now)
      .sort(byNextReview);
    const retry = usable
      .filter((row) => row.stage === 0)
      .sort((a, b) => (a.lastSeenAt?.getTime() ?? 0) - (b.lastSeenAt?.getTime() ?? 0));
    const upcoming = usable
      .filter((row) => row.stage >= 1 && row.stage < MAX_STAGE && row.nextReviewAt && row.nextReviewAt.getTime() > now)
      .sort(byNextReview);

    const picked: number[] = [];
    const take = (candidates: ProgressRow[], limit: number) => {
      for (const row of candidates) {
        if (picked.length >= count || limit <= 0) break;
        if (picked.includes(row.wordId)) continue;
        picked.push(row.wordId);
        limit--;
      }
    };

    take(due, Math.ceil(count * MAX_REVIEW_SHARE));
    take(retry, Math.ceil(count * MAX_RETRY_SHARE));

    const learnedIds = rows.filter((row) => row.stage >= 1).map((row) => row.wordId);
    const excluded = new Set<number>([...reported, ...learnedIds, ...picked]);
    picked.push(...pool.pickQuestions(count - picked.length, excluded).map((word) => word.id));

    // Not enough new words left: more reviews, then older retries, then words that are not due yet.
    take(due, count);
    take(retry, count);
    take(upcoming, count);

    const progressByWord = new Map(rows.map((row) => [row.wordId, row]));
    const words = await this.wordsService.buildGameWords(user, picked);
    return words.map((gameWord) => {
      const row = progressByWord.get(gameWord.word.id);
      return {
        ...gameWord,
        progress: {
          stage: row?.stage ?? 0,
          isReview: (row?.stage ?? 0) >= 1,
          nextReviewAt: row?.nextReviewAt ?? null,
          modeStats: toModeStatDtos(row?.modeStats),
        },
      };
    });
  }

  private async getProgressRows(user: User): Promise<ProgressRow[]> {
    const raw = await this.progressRepository
      .createQueryBuilder('progress')
      .select('progress.wordId', 'wordId')
      .addSelect('progress.stage', 'stage')
      .addSelect('progress.nextReviewAt', 'nextReviewAt')
      .addSelect('progress.lastSeenAt', 'lastSeenAt')
      .addSelect('progress.modeStats', 'modeStats')
      .where('progress.userId = :userId', { userId: user.id })
      .getRawMany<{
        wordId: number | string;
        stage: number | string;
        nextReviewAt: Date | string | null;
        lastSeenAt: Date | string | null;
        modeStats: ModeStats | string | null;
      }>();

    const toDate = (value: Date | string | null) => (value ? new Date(value) : null);
    return raw.map((row) => ({
      wordId: Number(row.wordId),
      stage: Number(row.stage),
      nextReviewAt: toDate(row.nextReviewAt),
      lastSeenAt: toDate(row.lastSeenAt),
      modeStats: typeof row.modeStats === 'string' ? (JSON.parse(row.modeStats) as ModeStats) : row.modeStats,
    }));
  }

  /** Counts for the lobby / home screen. One query plus the cached pool size. */
  async getLearningProgress(user: User): Promise<LearningProgressDto> {
    const [raw, pool] = await Promise.all([
      this.progressRepository
        .createQueryBuilder('progress')
        .select('COALESCE(SUM(CASE WHEN progress.stage BETWEEN 1 AND 3 THEN 1 ELSE 0 END), 0)', 'inReview')
        .addSelect('COALESCE(SUM(CASE WHEN progress.stage >= 4 THEN 1 ELSE 0 END), 0)', 'mastered')
        .addSelect(
          'COALESCE(SUM(CASE WHEN progress.stage >= 1 AND progress.nextReviewAt < :tomorrow THEN 1 ELSE 0 END), 0)',
          'dueToday',
        )
        // Due by the end of the user's today.
        .setParameter('tomorrow', periodStarts(new Date(), safeTimezone(user.timezone)).tomorrow)
        .where('progress.userId = :userId', { userId: user.id })
        .getRawOne<{ inReview: string | number; mastered: string | number; dueToday: string | number }>(),
      this.wordsService.getWordPool(),
    ]);

    const inReview = Number(raw?.inReview ?? 0);
    const mastered = Number(raw?.mastered ?? 0);
    return {
      inReview,
      mastered,
      dueToday: Number(raw?.dueToday ?? 0),
      newAvailable: Math.max(0, pool.playable.length - inReview - mastered),
    };
  }
}

function emptySummary(): SessionSummary {
  return { learnedWordIds: [], struggledWordIds: [], scheduled: [], correctAnswers: 0, allAnswers: 0, expGained: 0 };
}
