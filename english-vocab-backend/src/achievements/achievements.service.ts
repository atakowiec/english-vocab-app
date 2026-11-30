import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User } from '../user/user.entity';
import DailyActivity from '../learn-status/entity/daily-activity.entity';
import WordProgress from '../learn-status/entity/word-progress.entity';
import LearningSession from '../learn-status/entity/learning-session.entity';
import LearnEntry from '../learn-status/entity/learn-entry.entity';
import { ScoredAnswer } from '../learn-status/dto/given-answer.input';
import { LearningMode, LearningSubMode } from '../app.types';
import { levelFromExp } from '../user/level.util';
import { localHour, longestStreak, safeTimezone } from '../utils/timezone.util';
import UserAchievement from './user-achievement.entity';
import {
  Moment,
  SPECIAL_XP,
  SPECIALS,
  TIER_NAMES,
  TIER_XP,
  tierId,
  TOTAL_ACHIEVEMENTS,
  trackDescription,
  TRACKS,
} from './achievement.catalog';
import { AchievementStats, hourMoments, isComeback, isWeekendWarrior, qualifyingIds } from './achievement-rules';
import { AchievementDto, AchievementsDto } from './dto/achievement.dto';

const ALL_SUB_MODES = Object.values(LearningSubMode).length;
const XP_BY_ID = new Map<string, number>([
  ...TRACKS.flatMap((track) => track.tiers.map((_, index) => [tierId(track.id, index + 1), TIER_XP[index]] as const)),
  ...SPECIALS.map((special) => [special.id, SPECIAL_XP] as const),
]);

@Injectable()
export class AchievementsService {
  private readonly logger = new Logger(AchievementsService.name);

  constructor(
    @InjectRepository(UserAchievement) private readonly achievements: Repository<UserAchievement>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(DailyActivity) private readonly activity: Repository<DailyActivity>,
    @InjectRepository(WordProgress) private readonly progress: Repository<WordProgress>,
    @InjectRepository(LearningSession) private readonly sessions: Repository<LearningSession>,
    @InjectRepository(LearnEntry) private readonly entries: Repository<LearnEntry>,
  ) {}

  /**
   * The numbers achievements are measured by. A few small queries; moments that are already
   * unlocked are not checked again.
   */
  async collectStats(userId: number, unlocked: Set<string>): Promise<AchievementStats> {
    const has = (id: string) => unlocked.has(id);
    const [user, days, words, perfectSessions, modes] = await Promise.all([
      this.users.findOne({ where: { id: userId }, select: { id: true, exp: true, bestSpeedStreak: true } }),
      this.activity.find({
        where: { user: { id: userId } },
        select: { day: true, answers: true, frozen: true },
        order: { day: 'ASC' },
      }),
      this.progress
        .createQueryBuilder('progress')
        .select('COALESCE(SUM(progress.stage >= 1), 0)', 'learned')
        .addSelect('COALESCE(SUM(progress.stage >= 4), 0)', 'mastered')
        .where('progress.userId = :userId', { userId })
        .getRawOne<{ learned: string | number; mastered: string | number }>(),
      this.sessions
        .createQueryBuilder('session')
        .where('session.userId = :userId', { userId })
        .andWhere('session.mode = :mode', { mode: LearningMode.LEARNING })
        .andWhere('session.evaluated = 1')
        .andWhere("CAST(JSON_EXTRACT(session.summary, '$.allAnswers') AS UNSIGNED) >= 10")
        .andWhere("JSON_EXTRACT(session.summary, '$.correctAnswers') = JSON_EXTRACT(session.summary, '$.allAnswers')")
        .getCount(),
      has('all-modes')
        ? Promise.resolve(ALL_SUB_MODES)
        : this.entries
            .createQueryBuilder('entry')
            .select('COUNT(DISTINCT entry.mode)', 'modes')
            .where('entry.userId = :userId', { userId })
            .getRawOne<{ modes: string | number }>()
            .then((row) => Number(row?.modes ?? 0)),
    ]);

    const moments = new Set<Moment>();
    if (days.some((day) => day.frozen)) moments.add('iceAge');
    if (!has('comeback-kid') && isComeback(days)) moments.add('comebackKid');
    if (!has('weekend-warrior') && isWeekendWarrior(days)) moments.add('weekendWarrior');
    if (modes >= ALL_SUB_MODES) moments.add('allModes');

    return {
      longestStreak: longestStreak(days),
      wordsLearned: Number(words?.learned ?? 0),
      wordsMastered: Number(words?.mastered ?? 0),
      totalAnswers: days.reduce((sum, day) => sum + day.answers, 0),
      bestSpeedStreak: user?.bestSpeedStreak ?? 0,
      perfectSessions,
      level: levelFromExp(user?.exp ?? 0).level,
      moments,
    };
  }

  /**
   * Unlocks everything the user qualifies for and adds the XP. Rewards can raise the level, which
   * can unlock a Level tier, so it repeats until nothing new comes (a few rounds at most).
   */
  async sync(userId: number): Promise<void> {
    for (let round = 0; round < 3; round++) {
      const unlocked = new Set((await this.unlockedRows(userId)).map((row) => row.achievementId));
      const stats = await this.collectStats(userId, unlocked);
      const fresh = qualifyingIds(stats).filter((id) => !unlocked.has(id));
      if (!fresh.length || !(await this.unlock(userId, fresh))) return;
    }
  }

  /**
   * Stores the achievements that are new and adds their XP, in one transaction with the user row
   * locked, so a concurrent sync can't award the same XP twice. Resolves true if anything was new.
   */
  async unlock(userId: number, ids: string[]): Promise<boolean> {
    return await this.achievements.manager.transaction(async (manager) => {
      await manager
        .createQueryBuilder(User, 'user')
        .select('user.id')
        .where('user.id = :userId', { userId })
        .setLock('pessimistic_write')
        .getOne();

      const existing = await manager.find(UserAchievement, {
        where: { user: { id: userId }, achievementId: In(ids) },
        select: { achievementId: true },
      });
      const known = new Set(existing.map((row) => row.achievementId));
      const fresh = ids.filter((id) => !known.has(id) && XP_BY_ID.has(id));
      if (!fresh.length) return false;

      const now = new Date();
      await manager.insert(
        UserAchievement,
        fresh.map((achievementId) => ({ user: { id: userId } as User, achievementId, unlockedAt: now })),
      );
      const xp = fresh.reduce((sum, id) => sum + (XP_BY_ID.get(id) ?? 0), 0);
      await manager.increment(User, { id: userId }, 'exp', xp);
      this.logger.log(`User ${userId} unlocked ${fresh.join(', ')} (+${xp} XP)`);
      return true;
    });
  }

  /** Time-of-day achievements and the best Speed Test streak, right after answers are saved. */
  @OnEvent('words.learned')
  async handleAnswers(user: User, answers: ScoredAnswer[]) {
    try {
      const timeZone = safeTimezone(user.timezone);
      const moments = new Set(answers.flatMap((answer) => hourMoments(localHour(answer.date, timeZone))));
      const ids = SPECIALS.filter((special) => moments.has(special.moment)).map((special) => special.id);
      if (ids.length) await this.unlock(user.id, ids);

      if (answers.some((answer) => answer.learnMode === LearningSubMode.SPEED_TEST)) {
        await this.updateBestSpeedStreak(user.id);
      }
    } catch (error) {
      // Achievements must never get in the way of saving answers.
      this.logger.error(`Could not update achievements of user ${user.id}`, error as Error);
    }
  }

  /** The current run of correct Speed Test answers, kept if it is the best so far. */
  private async updateBestSpeedStreak(userId: number) {
    const lastWrong = this.entries
      .createQueryBuilder('wrong')
      .select('COALESCE(MAX(wrong.id), 0)')
      .where('wrong.userId = :userId')
      .andWhere('wrong.mode = :mode')
      .andWhere('wrong.correct = 0');
    const row = await this.entries
      .createQueryBuilder('entry')
      .select('COUNT(*)', 'streak')
      .where('entry.userId = :userId', { userId })
      .andWhere('entry.mode = :mode', { mode: LearningSubMode.SPEED_TEST })
      .andWhere(`entry.id > (${lastWrong.getQuery()})`)
      .getRawOne<{ streak: string | number }>();

    await this.users
      .createQueryBuilder()
      .update(User)
      .set({ bestSpeedStreak: () => 'GREATEST(bestSpeedStreak, :streak)' })
      .where('id = :userId', { userId })
      .setParameter('streak', Number(row?.streak ?? 0))
      .execute();
  }

  /** Every achievement with the user's progress (after unlocking anything new). */
  async list(userId: number): Promise<AchievementsDto> {
    await this.sync(userId);
    const rows = await this.unlockedRows(userId);
    const stats = await this.collectStats(userId, new Set(rows.map((row) => row.achievementId)));
    const items = this.toDtos(rows, stats);
    const unlocked = items.filter((item) => item.unlocked);

    return {
      achievements: items,
      unlocked: unlocked.length,
      total: TOTAL_ACHIEVEMENTS,
      xpEarned: unlocked.reduce((sum, item) => sum + item.xp, 0),
    };
  }

  /** Unlocked achievements the app hasn't celebrated yet. */
  async unseen(userId: number): Promise<AchievementDto[]> {
    const rows = await this.unlockedRows(userId);
    const unseenIds = new Set(rows.filter((row) => !row.seen).map((row) => row.achievementId));
    if (!unseenIds.size) return [];
    return this.toDtos(rows, null).filter((item) => unseenIds.has(item.id));
  }

  async markSeen(userId: number, ids: string[]): Promise<boolean> {
    if (!ids.length) return true;
    await this.achievements.update({ user: { id: userId }, achievementId: In(ids.slice(0, 100)) }, { seen: true });
    return true;
  }

  private unlockedRows(userId: number) {
    return this.achievements.find({
      where: { user: { id: userId } },
      select: { achievementId: true, unlockedAt: true, seen: true },
    });
  }

  /** Catalog order: tracks tier by tier, then specials (locked ones masked). */
  private toDtos(rows: UserAchievement[], stats: AchievementStats | null): AchievementDto[] {
    const byId = new Map(rows.map((row) => [row.achievementId, row]));
    const items: AchievementDto[] = [];

    for (const track of TRACKS) {
      track.tiers.forEach((tier, index) => {
        const id = tierId(track.id, index + 1);
        const row = byId.get(id);
        items.push({
          id,
          trackId: track.id,
          trackName: track.name,
          tier: index + 1,
          tierName: TIER_NAMES[index],
          title: tier.title,
          description: trackDescription(track, tier.threshold),
          icon: track.icon,
          xp: TIER_XP[index],
          threshold: tier.threshold,
          progress: stats ? Math.min(stats[track.metric], tier.threshold) : row ? tier.threshold : 0,
          unit: track.unit,
          unlocked: !!row,
          unlockedAt: row?.unlockedAt ?? null,
          secret: false,
        });
      });
    }

    for (const special of SPECIALS) {
      const row = byId.get(special.id);
      items.push({
        id: special.id,
        trackId: null,
        trackName: null,
        tier: null,
        tierName: null,
        title: row ? special.title : '???',
        description: row ? special.description : special.hint,
        icon: row ? special.icon : 'help',
        xp: SPECIAL_XP,
        threshold: null,
        progress: row ? 1 : 0,
        unit: null,
        unlocked: !!row,
        unlockedAt: row?.unlockedAt ?? null,
        secret: !row,
      });
    }
    return items;
  }
}
