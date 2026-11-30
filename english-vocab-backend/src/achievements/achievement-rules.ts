import { Metric, Moment, SPECIALS, tierId, TRACKS } from './achievement.catalog';
import { ActivityDay, daysBetween } from '../utils/timezone.util';

export type AchievementStats = Record<Metric, number> & {
  /** Moments already known to have happened (time-of-day ones are recorded when answers come in). */
  moments: Set<Moment>;
};

/** Ids of every achievement the stats qualify for. */
export function qualifyingIds(stats: AchievementStats): string[] {
  const ids: string[] = [];
  for (const track of TRACKS) {
    track.tiers.forEach((tier, index) => {
      if (stats[track.metric] >= tier.threshold) ids.push(tierId(track.id, index + 1));
    });
  }
  for (const special of SPECIALS) {
    if (stats.moments.has(special.moment)) ids.push(special.id);
  }
  return ids;
}

/** Streak runs in the user's history: counted days per run, oldest first. Frozen days bridge. */
function runs(days: ActivityDay[]): number[] {
  const result: number[] = [];
  let current = 0;
  for (let i = 0; i < days.length; i++) {
    const continues = i > 0 && daysBetween(days[i - 1].day, days[i].day) === 1;
    if (!continues && i > 0) {
      result.push(current);
      current = 0;
    }
    if (!days[i].frozen) current++;
  }
  if (days.length) result.push(current);
  return result;
}

/** A run of 7+ days was lost and a later run reached 3 days. `days` oldest first. */
export function isComeback(days: ActivityDay[]): boolean {
  const lengths = runs(days);
  const firstLongLost = lengths.findIndex((length, index) => length >= 7 && index < lengths.length - 1);
  return firstLongLost >= 0 && lengths.slice(firstLongLost + 1).some((length) => length >= 3);
}

/** Practised on a Saturday and the Sunday right after it (frozen days don't count). */
export function isWeekendWarrior(days: ActivityDay[]): boolean {
  const played = new Set(days.filter((day) => !day.frozen).map((day) => day.day));
  for (const day of played) {
    const [year, month, date] = day.split('-').map(Number);
    const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay();
    if (weekday !== 6) continue;
    const sunday = new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
    if (played.has(sunday)) return true;
  }
  return false;
}

/** Time-of-day moments for an answer given at `hour` (local, 0–23). */
export function hourMoments(hour: number): Moment[] {
  if (hour < 4) return ['nightOwl'];
  if (hour >= 5 && hour < 7) return ['earlyBird'];
  return [];
}
