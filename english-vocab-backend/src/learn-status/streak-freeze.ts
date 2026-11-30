import { EntityManager } from 'typeorm';
import { User } from '../user/user.entity';
import DailyActivity from './entity/daily-activity.entity';
import { addDays, daysBetween, localDay, streakFromDays } from '../utils/timezone.util';

/** Unused freezes a user can hold. */
export const MAX_STREAK_FREEZES = 2;
/** A freeze is earned each time the streak reaches a multiple of this many days. */
export const FREEZE_EVERY_DAYS = 7;

type LockedUser = { streakFreezes: number; streakFreezeEarnedOn: string | null };

/** The user's freeze fields, with the row locked until the transaction ends (no double spending). */
async function lockUser(manager: EntityManager, userId: number): Promise<LockedUser | null> {
  return await manager
    .createQueryBuilder(User, 'user')
    .select(['user.id', 'user.streakFreezes', 'user.streakFreezeEarnedOn'])
    .where('user.id = :userId', { userId })
    .setLock('pessimistic_write')
    .getOne();
}

/**
 * Covers the days missed since the last active day with freezes, when there are enough for all
 * of them; otherwise the streak is over and the freezes are kept. Today is never covered (it can
 * still be played). Call in a transaction, before anything is recorded for today.
 */
export async function applyStreakFreezes(
  manager: EntityManager,
  userId: number,
  timeZone: string,
  now: Date = new Date(),
): Promise<void> {
  const user = await lockUser(manager, userId);
  if (!user || user.streakFreezes <= 0) return;

  const last = await manager.findOne(DailyActivity, {
    where: { user: { id: userId } },
    select: { day: true },
    order: { day: 'DESC' },
  });
  if (!last) return;

  const today = localDay(now, timeZone);
  const missed = daysBetween(last.day, today) - 1;
  if (missed < 1 || missed > user.streakFreezes) return;

  const days = Array.from({ length: missed }, (_, index) => addDays(last.day, index + 1));
  await manager
    .createQueryBuilder()
    .insert()
    .into(DailyActivity)
    .values(days.map((day) => ({ user: { id: userId } as User, day, frozen: true })))
    .orIgnore()
    .execute();
  await manager.update(User, { id: userId }, { streakFreezes: user.streakFreezes - missed });
}

/**
 * Gives a freeze when today's answers took the streak to a multiple of FREEZE_EVERY_DAYS, once
 * per day and up to MAX_STREAK_FREEZES. Call in a transaction, after today's activity was recorded.
 */
export async function awardStreakFreeze(
  manager: EntityManager,
  userId: number,
  timeZone: string,
  now: Date = new Date(),
): Promise<boolean> {
  const user = await lockUser(manager, userId);
  const today = localDay(now, timeZone);
  if (!user || user.streakFreezes >= MAX_STREAK_FREEZES || user.streakFreezeEarnedOn === today) return false;

  const rows = await manager.find(DailyActivity, {
    where: { user: { id: userId } },
    select: { day: true, frozen: true },
    order: { day: 'DESC' },
  });
  const { streak, playedToday } = streakFromDays(rows, today);
  if (!playedToday || streak === 0 || streak % FREEZE_EVERY_DAYS !== 0) return false;

  await manager.update(User, { id: userId }, { streakFreezes: user.streakFreezes + 1, streakFreezeEarnedOn: today });
  return true;
}
