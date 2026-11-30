import { hourMoments, isComeback, isWeekendWarrior, qualifyingIds } from './achievement-rules';
import { SPECIALS, TIER_NAMES, tierId, TOTAL_ACHIEVEMENTS, TRACKS } from './achievement.catalog';

const days = (...list: string[]) => list.map((day) => ({ day }));

/** Consecutive days from `start` ("YYYY-MM-DD"). */
function run(start: string, length: number) {
  const [y, m, d] = start.split('-').map(Number);
  return Array.from({ length }, (_, i) => ({ day: new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10) }));
}

const zero = {
  longestStreak: 0,
  wordsLearned: 0,
  wordsMastered: 0,
  totalAnswers: 0,
  bestSpeedStreak: 0,
  perfectSessions: 0,
  level: 1,
  moments: new Set<never>(),
};

describe('achievement catalog', () => {
  it('has unique ids, five tiers per track and rising thresholds', () => {
    const ids = [
      ...TRACKS.flatMap((track) => track.tiers.map((_, i) => tierId(track.id, i + 1))),
      ...SPECIALS.map((special) => special.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(TOTAL_ACHIEVEMENTS);
    for (const track of TRACKS) {
      expect(track.tiers).toHaveLength(TIER_NAMES.length);
      const thresholds = track.tiers.map((tier) => tier.threshold);
      expect([...thresholds].sort((a, b) => a - b)).toEqual(thresholds);
      expect(new Set(thresholds).size).toBe(thresholds.length);
    }
  });
});

describe('achievement rules', () => {
  it('unlocks every tier whose threshold is reached', () => {
    const ids = qualifyingIds({ ...zero, longestStreak: 30, wordsLearned: 9, level: 5 });
    expect(ids).toEqual(['streak-1', 'streak-2', 'streak-3', 'level-1']);
  });

  it('adds special achievements for the moments that happened', () => {
    expect(qualifyingIds({ ...zero, moments: new Set(['iceAge', 'allModes'] as const) })).toEqual([
      'ice-age',
      'all-modes',
    ]);
  });

  it('detects a comeback after losing a long streak', () => {
    // 7 days, a gap, then 3 days.
    expect(isComeback([...run('2026-01-01', 7), ...run('2026-01-10', 3)])).toBe(true);
    // The second run is too short, or the long run is still the current one.
    expect(isComeback([...run('2026-01-01', 7), ...run('2026-01-10', 2)])).toBe(false);
    expect(isComeback([...run('2026-01-01', 3), ...run('2026-01-10', 8)])).toBe(false);
    // A frozen day bridges, so this is one run, not a comeback.
    expect(isComeback([...run('2026-01-01', 7), { day: '2026-01-08', frozen: true }, ...run('2026-01-09', 3)])).toBe(
      false,
    );
  });

  it('detects a weekend with both days played', () => {
    // 3 Jan 2026 is a Saturday.
    expect(isWeekendWarrior(days('2026-01-03', '2026-01-04'))).toBe(true);
    expect(isWeekendWarrior(days('2026-01-04', '2026-01-05'))).toBe(false); // Sunday + Monday
    expect(isWeekendWarrior([{ day: '2026-01-03' }, { day: '2026-01-04', frozen: true }])).toBe(false);
  });

  it('maps the hour of an answer to time-of-day moments', () => {
    expect(hourMoments(2)).toEqual(['nightOwl']);
    expect(hourMoments(6)).toEqual(['earlyBird']);
    expect(hourMoments(4)).toEqual([]);
    expect(hourMoments(12)).toEqual([]);
  });
});
