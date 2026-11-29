import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { ScoredAnswer } from '../learn-status/dto/given-answer.input';
import { User } from '../user/user.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import ExpDataDto from '../user/dto/exp-data.dto';
import ModeProgressDto from '../learn-status/dto/mode-progress.dto';
import LearnEntry from '../learn-status/entity/learn-entry.entity';
import { LearningMode, LearningSubMode } from '../app.types';
import { LearningProgressService } from '../learn-status/learning-progress.service';
import UserDataDto from '../user/dto/user-data.dto';
import { differenceInCalendarDays } from 'date-fns';
import LearningStatsDto from '../user/dto/learning-stats.dto';

@Injectable()
export class UserDataService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(LearnEntry)
    private readonly learnEntryRepository: Repository<LearnEntry>,
    private readonly learningProgressService: LearningProgressService,
  ) {
    // empty
  }

  @OnEvent('words.learned')
  async handleWordLearnedEvent(user: User, answers: ScoredAnswer[]) {
    // 1 XP for every correct answer given without lifebuoys.
    const correctAnswers = answers.filter((a) => a.strong).length;

    await this.giveExpToUser(user, correctAnswers);
  }

  async giveExpToUser(user: User, amount: number) {
    if (amount <= 0) return;

    // Atomic "exp = exp + amount" in SQL; a read-modify-write would lose XP when two
    // answer batches are processed at the same time.
    await this.userRepository.increment({ id: user.id }, 'exp', amount);
  }

  async getUserData(user: User): Promise<UserDataDto> {
    const [{ streak, playedToday }, lastPlayedMode, learningStats, speedModeProgress, learningProgress] =
      await Promise.all([
        this.getStreakInfo(user),
        this.getLastPlayedMode(user),
        this.getLearningStats(user),
        this.getUserProgress(LearningSubMode.SPEED_TEST, user),
        this.learningProgressService.getLearningProgress(user),
      ]);

    return {
      userId: user.id,
      streak,
      playedToday,
      lastPlayedMode,
      learningStats,
      speedModeProgress,
      learningProgress,
      expData: this.getExpData(user.exp),
    };
  }

  /**
   * Number of different words answered correctly today / this week (ISO week, Monday start) /
   * this month / this year. Repeating the same word does not count twice. One query.
   */
  async getLearningStats(user: User): Promise<LearningStatsDto> {
    const raw = await this.learnEntryRepository
      .createQueryBuilder('entry')
      .select('COUNT(DISTINCT CASE WHEN DATE(entry.date) = CURDATE() THEN entry.wordId END)', 'learnedToday')
      .addSelect(
        'COUNT(DISTINCT CASE WHEN YEARWEEK(entry.date, 3) = YEARWEEK(CURDATE(), 3) THEN entry.wordId END)',
        'learnedThisWeek',
      )
      .addSelect(
        'COUNT(DISTINCT CASE WHEN entry.date >= CURDATE() - INTERVAL (DAYOFMONTH(CURDATE()) - 1) DAY THEN entry.wordId END)',
        'learnedThisMonth',
      )
      .addSelect(
        'COUNT(DISTINCT CASE WHEN entry.date >= MAKEDATE(YEAR(CURDATE()), 1) THEN entry.wordId END)',
        'learnedThisYear',
      )
      .where('entry.userId = :userId', { userId: user.id })
      .andWhere('entry.correct = 1')
      // Only this year's rows are needed (minus a week: an ISO week can start in December).
      .andWhere('entry.date >= MAKEDATE(YEAR(CURDATE()), 1) - INTERVAL 7 DAY')
      .getRawOne<Record<keyof LearningStatsDto, string | number | null>>();

    return {
      learnedToday: Number(raw?.learnedToday ?? 0),
      learnedThisWeek: Number(raw?.learnedThisWeek ?? 0),
      learnedThisMonth: Number(raw?.learnedThisMonth ?? 0),
      learnedThisYear: Number(raw?.learnedThisYear ?? 0),
    };
  }

  /** Mode of the session the user's latest answer was given in. */
  async getLastPlayedMode(user: User): Promise<LearningMode | null> {
    const last = await this.learnEntryRepository
      .createQueryBuilder('entry')
      .innerJoin('entry.session', 'session')
      .select('session.mode', 'mode')
      .where('entry.userId = :userId', { userId: user.id })
      .orderBy('entry.date', 'DESC')
      .addOrderBy('entry.id', 'DESC')
      .limit(1)
      .getRawOne<{ mode: string }>();

    return (last?.mode as LearningMode | undefined) ?? null;
  }

  /** Consecutive days (ending today or yesterday) with at least one answer. */
  async getUserStreak(user: User): Promise<number> {
    return (await this.getStreakInfo(user)).streak;
  }

  /** The streak, and whether today already counts toward it. */
  async getStreakInfo(user: User): Promise<{ streak: number; playedToday: boolean }> {
    const rawDates = await this.learnEntryRepository
      .createQueryBuilder('entry')
      .select('DISTINCT DATE(entry.date)', 'day')
      .where('entry.userId = :userId', { userId: user.id })
      .orderBy('day', 'DESC')
      .getRawMany<{ day: string | Date }>();

    const dates = rawDates.map((row) => toLocalDay(row.day));
    if (dates.length === 0) return { streak: 0, playedToday: false };

    const sinceLast = differenceInCalendarDays(new Date(), dates[0]);
    const playedToday = sinceLast === 0;
    // If there was no activity today or yesterday, there is no active streak.
    if (sinceLast > 1) return { streak: 0, playedToday };

    let streak = 1;
    for (let i = 1; i < dates.length; i++) {
      if (differenceInCalendarDays(dates[i - 1], dates[i]) !== 1) break;
      streak++;
    }

    return { streak, playedToday };
  }

  getExpData(exp: number): ExpDataDto {
    let level = 1;
    let requiredExp = 10;
    let currentExp = exp;

    while (currentExp >= requiredExp) {
      level++;
      currentExp -= requiredExp;
      requiredExp = Math.floor(requiredExp * 1.2);
    }

    return {
      level,
      currentExp,
      requiredExp,
    };
  }

  async getUserProgress(learnMode: LearningSubMode, user: User): Promise<ModeProgressDto> {
    const [totals, streak] = await Promise.all([
      this.learnEntryRepository
        .createQueryBuilder('entry')
        .select('COUNT(*)', 'allAnswers')
        .addSelect('COALESCE(SUM(CASE WHEN entry.correct THEN 1 ELSE 0 END), 0)', 'correctAnswers')
        .where('entry.userId = :userId', { userId: user.id })
        .andWhere('entry.mode = :mode', { mode: learnMode })
        .getRawOne<{ allAnswers: string | number; correctAnswers: string | number }>(),
      this.getStreak(learnMode, user),
    ]);

    return {
      streak,
      allAnswers: Number(totals?.allAnswers ?? 0),
      correctAnswers: Number(totals?.correctAnswers ?? 0),
    };
  }

  /**
   * Correct answers in a row in this mode: the answers given after the latest wrong one.
   * Answers are inserted in the order they were given (dates are set by the server), so the
   * auto-increment id gives that order.
   */
  async getStreak(learnMode: LearningSubMode, user: User): Promise<number> {
    const lastWrong = this.learnEntryRepository
      .createQueryBuilder('wrong')
      .select('COALESCE(MAX(wrong.id), 0)')
      .where('wrong.userId = :userId')
      .andWhere('wrong.mode = :mode')
      .andWhere('wrong.correct = 0');

    const raw = await this.learnEntryRepository
      .createQueryBuilder('entry')
      .select('COUNT(*)', 'streak')
      .where('entry.userId = :userId', { userId: user.id })
      .andWhere('entry.mode = :mode', { mode: learnMode })
      .andWhere(`entry.id > (${lastWrong.getQuery()})`)
      .getRawOne<{ streak: string | number }>();

    return Number(raw?.streak ?? 0);
  }
}

/** MySQL DATE values arrive as a Date (local midnight) or a "YYYY-MM-DD" string; both -> local midnight. */
function toLocalDay(value: string | Date): Date {
  if (value instanceof Date) return value;
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}
