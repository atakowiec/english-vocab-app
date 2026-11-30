import {
  addDays,
  daysBetween,
  longestStreak,
  isValidTimezone,
  localDay,
  periodStarts,
  safeTimezone,
  startOfLocalDay,
  streakFromDays,
  zonedTimeToUtc,
} from './timezone.util';

describe('timezone utils', () => {
  it('validates IANA zones', () => {
    expect(isValidTimezone('Europe/Warsaw')).toBe(true);
    expect(isValidTimezone('America/New_York')).toBe(true);
    expect(isValidTimezone('Mars/Olympus')).toBe(false);
    expect(isValidTimezone('')).toBe(false);
    expect(safeTimezone('nope')).toBe('Europe/Warsaw');
  });

  it('finds the local day around midnight', () => {
    // 23:30 UTC on 31 Dec is already 1 Jan in Warsaw (UTC+1 in winter).
    const instant = new Date('2026-12-31T23:30:00Z');
    expect(localDay(instant, 'UTC')).toBe('2026-12-31');
    expect(localDay(instant, 'Europe/Warsaw')).toBe('2027-01-01');
    expect(localDay(instant, 'America/New_York')).toBe('2026-12-31');
  });

  it('converts local times to UTC with daylight saving time', () => {
    expect(zonedTimeToUtc('Europe/Warsaw', 2026, 1, 15, 12).toISOString()).toBe('2026-01-15T11:00:00.000Z');
    expect(zonedTimeToUtc('Europe/Warsaw', 2026, 7, 15, 12).toISOString()).toBe('2026-07-15T10:00:00.000Z');
    // The night clocks move forward (29 Mar 2026): midnight is still UTC+1.
    expect(startOfLocalDay('2026-03-29', 'Europe/Warsaw').toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(startOfLocalDay('2026-03-30', 'Europe/Warsaw').toISOString()).toBe('2026-03-29T22:00:00.000Z');
  });

  it('computes period starts in the user zone', () => {
    // Wednesday 1 Jul 2026, 00:30 in Warsaw (22:30 UTC on 30 Jun).
    const starts = periodStarts(new Date('2026-06-30T22:30:00Z'), 'Europe/Warsaw');
    expect(starts.today.toISOString()).toBe('2026-06-30T22:00:00.000Z');
    expect(starts.tomorrow.toISOString()).toBe('2026-07-01T22:00:00.000Z');
    expect(starts.week.toISOString()).toBe('2026-06-28T22:00:00.000Z'); // Monday 29 Jun
    expect(starts.month.toISOString()).toBe('2026-06-30T22:00:00.000Z'); // 1 Jul
    expect(starts.year.toISOString()).toBe('2025-12-31T23:00:00.000Z');
  });

  it('finds the longest run of consecutive days', () => {
    const days = (...list: string[]) => list.map((day) => ({ day }));
    expect(longestStreak([])).toBe(0);
    expect(longestStreak(days('2026-01-01'))).toBe(1);
    expect(longestStreak(days('2026-01-01', '2026-01-02', '2026-01-04', '2026-01-05', '2026-01-06'))).toBe(3);
    expect(longestStreak(days('2026-02-27', '2026-02-28', '2026-03-01'))).toBe(3);
    // A frozen day bridges the gap without counting.
    expect(longestStreak([{ day: '2026-01-01' }, { day: '2026-01-02', frozen: true }, { day: '2026-01-03' }])).toBe(2);
  });

  it('counts the current streak, with frozen days bridging gaps', () => {
    const today = '2026-07-10';
    expect(streakFromDays([], today)).toEqual({ streak: 0, playedToday: false });
    expect(streakFromDays([{ day: '2026-07-10' }, { day: '2026-07-09' }], today)).toEqual({
      streak: 2,
      playedToday: true,
    });
    // Yesterday was frozen: the streak lives on, today is still open.
    expect(
      streakFromDays([{ day: '2026-07-09', frozen: true }, { day: '2026-07-08' }, { day: '2026-07-07' }], today),
    ).toEqual({ streak: 2, playedToday: false });
    expect(streakFromDays([{ day: '2026-07-07' }], today)).toEqual({ streak: 0, playedToday: false });
  });

  it('does day arithmetic on calendar days', () => {
    expect(daysBetween('2026-02-27', '2026-03-02')).toBe(3);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});
