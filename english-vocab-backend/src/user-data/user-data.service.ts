import { Injectable, Logger } from '@nestjs/common';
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
import { addDays, localDay, longestStreak, periodStarts, safeTimezone, streakFromDays } from '../utils/timezone.util';
import { ActivityCalendarDto } from '../user/dto/activity-calendar.dto';
import { levelFromExp } from '../user/level.util';
import { applyStreakFreezes } from '../learn-status/streak-freeze';
import { AchievementsService } from '../achievements/achievements.service';
import LearningStatsDto from '../user/dto/learning-stats.dto';
import DailyActivity from '../learn-status/entity/daily-activity.entity';

@Injectable()
export class UserDataService {
  private readonly logger = new Logger(UserDataService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(LearnEntry)
    private readonly learnEntryRepository: Repository<LearnEntry>,
    @InjectRepository(DailyActivity)
    private readonly dailyActivityRepository: Repository<DailyActivity>,
    private readonly learningProgressService: LearningProgressService,
    private readonly achievementsService: AchievementsService,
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
    // Days missed since the last practice are covered with freezes when the progress is read, not
    // only when the user plays again, so the streak on screen is right after a missed day.
    await this.dailyActivityRepository.manager.transaction((manager) =>
      applyStreakFreezes(manager, user.id, safeTimezone(user.timezone)),
    );
    // Unlock anything newly earned first: its XP belongs in the level below.
    await this.achievementsService
      .sync(user.id)
      .catch((error: Error) => this.logger.error(`Could not sync achievements of user ${user.id}`, error));

    const [
      { streak, playedToday, lastFrozenDay },
      lastPlayedMode,
      learningStats,
      speedModeProgress,
      learningProgress,
      freshUser,
      newAchievements,
    ] = await Promise.all([
      this.getStreakInfo(user),
      this.getLastPlayedMode(user),
      this.getLearningStats(user),
      this.getUserProgress(LearningSubMode.SPEED_TEST, user),
      this.learningProgressService.getLearningProgress(user),
      this.userRepository.findOne({ where: { id: user.id }, select: { id: true, streakFreezes: true, exp: true } }),
      this.achievementsService.unseen(user.id),
    ]);

    return {
      userId: user.id,
      streak,
      playedToday,
      streakFreezes: freshUser?.streakFreezes ?? 0,
      lastFrozenDay,
      lastPlayedMode,
      learningStats,
      speedModeProgress,
      learningProgress,
      expData: this.getExpData(freshUser?.exp ?? user.exp),
      newAchievements,
    };
  }

  /**
   * Number of different words answered correctly today / this week (ISO week, Monday start) /
   * this month / this year, in the user's time zone. Repeating the same word does not count
   * twice. One query over an index range.
   */
  async getLearningStats(user: User, now: Date = new Date()): Promise<LearningStatsDto> {
    const starts = periodStarts(now, safeTimezone(user.timezone));
    // An ISO week can start in December of last year.
    const from = starts.week < starts.year ? starts.week : starts.year;

    const raw = await this.learnEntryRepository
      .createQueryBuilder('entry')
      .select('COUNT(DISTINCT CASE WHEN entry.date >= :today THEN entry.wordId END)', 'learnedToday')
      .addSelect('COUNT(DISTINCT CASE WHEN entry.date >= :week THEN entry.wordId END)', 'learnedThisWeek')
      .addSelect('COUNT(DISTINCT CASE WHEN entry.date >= :month THEN entry.wordId END)', 'learnedThisMonth')
      .addSelect('COUNT(DISTINCT CASE WHEN entry.date >= :year THEN entry.wordId END)', 'learnedThisYear')
      .where('entry.userId = :userId', { userId: user.id })
      .andWhere('entry.correct = 1')
      .andWhere('entry.date >= :from')
      .setParameters({ today: starts.today, week: starts.week, month: starts.month, year: starts.year, from })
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

  /**
   * The streak, and whether today already counts toward it, in the user's time zone. Reads the
   * daily activity rows (one per active day), newest first.
   */
  async getStreakInfo(
    user: User,
    now: Date = new Date(),
  ): Promise<{ streak: number; playedToday: boolean; lastFrozenDay: string | null }> {
    const rows = await this.dailyActivityRepository.find({
      where: { user: { id: user.id } },
      select: { day: true, frozen: true },
      order: { day: 'DESC' },
    });

    return {
      ...streakFromDays(rows, localDay(now, safeTimezone(user.timezone))),
      lastFrozenDay: rows.find((row) => row.frozen)?.day ?? null,
    };
  }

  /**
   * Practice days for the calendar: the last `days` local days (today included). One read of the
   * user's daily activity rows, which also gives the longest streak ever.
   */
  async getActivityCalendar(user: User, days: number, now: Date = new Date()): Promise<ActivityCalendarDto> {
    const rows = await this.dailyActivityRepository.find({
      where: { user: { id: user.id } },
      select: { day: true, answers: true, correctAnswers: true, frozen: true },
      order: { day: 'ASC' },
    });

    const from = addDays(localDay(now, safeTimezone(user.timezone)), -(days - 1));
    const inRange = rows
      .filter((row) => row.day >= from)
      .map(({ day, answers, correctAnswers, frozen }) => ({ day, answers, correctAnswers, frozen }));

    return {
      days: inRange,
      activeDays: inRange.filter((row) => !row.frozen).length,
      longestStreak: longestStreak(rows),
    };
  }

  getExpData(exp: number): ExpDataDto {
    return levelFromExp(exp);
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
