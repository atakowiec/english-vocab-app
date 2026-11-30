/**
 * Calendar days in the user's time zone. Instants are stored in UTC; "today", "this week" and
 * "due today" depend on where the user is, so they are computed here, not by the database
 * (whose clock may be anywhere, and which may not have time zone tables loaded).
 * Uses only Intl, which knows every IANA zone and its daylight saving rules.
 */

/** Time zone of users who never sent theirs (the app's audience is Polish). */
export const DEFAULT_TIMEZONE = 'Europe/Warsaw';

const DAY_MS = 86_400_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, format);
  }
  return format;
}

export function isValidTimezone(timeZone: unknown): timeZone is string {
  if (typeof timeZone !== 'string' || !timeZone || timeZone.length > 64) return false;
  try {
    formatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** A stored time zone, or the default when it is missing or unknown. */
export function safeTimezone(timeZone: string | null | undefined): string {
  return isValidTimezone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
}

type WallClock = { year: number; month: number; day: number; hour: number; minute: number; second: number };

/** What a clock on the wall in `timeZone` shows at `date`. */
function wallClock(date: Date, timeZone: string): WallClock {
  const values: Record<string, number> = {};
  for (const part of formatter(timeZone).formatToParts(date)) {
    if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  };
}

/** How far `timeZone` is ahead of UTC at `date`, in ms (e.g. +2h in Warsaw in summer). */
export function offsetMs(date: Date, timeZone: string): number {
  const clock = wallClock(date, timeZone);
  const asUtc = Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute, clock.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * The instant at which the wall clock in `timeZone` shows the given local time. Two passes, so
 * the offset is the one in force at that moment (daylight saving changes in between).
 */
export function zonedTimeToUtc(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): Date {
  const local = Date.UTC(year, month - 1, day, hour, minute, second);
  let utc = local - offsetMs(new Date(local), timeZone);
  utc = local - offsetMs(new Date(utc), timeZone);
  return new Date(utc);
}

/** The zone's offset at `date` as MySQL accepts it in CONVERT_TZ, e.g. "+02:00" or "-05:00". */
export function utcOffsetString(date: Date, timeZone: string): string {
  const minutes = Math.round(offsetMs(date, timeZone) / 60_000);
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}

/** A day with activity; `frozen` days (covered by a streak freeze) keep a streak going but don't count. */
export type ActivityDay = { day: string; frozen?: boolean };

/**
 * Consecutive days with activity, ending today or yesterday (an unplayed today doesn't break it
 * yet). `days` are newest first, without duplicates. Frozen days bridge the run but aren't counted.
 */
export function streakFromDays(days: ActivityDay[], today: string): { streak: number; playedToday: boolean } {
  if (!days.length) return { streak: 0, playedToday: false };
  const sinceLast = daysBetween(days[0].day, today);
  const playedToday = sinceLast === 0 && !days[0].frozen;
  if (sinceLast > 1) return { streak: 0, playedToday };

  let streak = days[0].frozen ? 0 : 1;
  for (let i = 1; i < days.length && daysBetween(days[i].day, days[i - 1].day) === 1; i++) {
    if (!days[i].frozen) streak++;
  }
  return { streak, playedToday };
}

/** The longest streak ever. `days` are oldest first, without duplicates; frozen days bridge but don't count. */
export function longestStreak(days: ActivityDay[]): number {
  let longest = 0;
  let current = 0;
  for (let i = 0; i < days.length; i++) {
    const continues = i > 0 && daysBetween(days[i - 1].day, days[i].day) === 1;
    current = (continues ? current : 0) + (days[i].frozen ? 0 : 1);
    longest = Math.max(longest, current);
  }
  return longest;
}

/** The hour (0–23) the wall clock in `timeZone` shows at `date`. */
export function localHour(date: Date, timeZone: string): number {
  return wallClock(date, timeZone).hour;
}

/** The local calendar day of `date` in `timeZone`, as "YYYY-MM-DD". */
export function localDay(date: Date, timeZone: string): string {
  const { year, month, day } = wallClock(date, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDay(day: string): [number, number, number] {
  const [year, month, date] = day.slice(0, 10).split('-').map(Number);
  return [year, month, date];
}

/** Calendar days from `earlier` to `later` ("YYYY-MM-DD" each). */
export function daysBetween(earlier: string, later: string): number {
  const [y1, m1, d1] = parseDay(earlier);
  const [y2, m2, d2] = parseDay(later);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / DAY_MS);
}

/** "YYYY-MM-DD" plus `days` (negative goes back). */
export function addDays(day: string, days: number): string {
  const [year, month, date] = parseDay(day);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

/** The instant the local day ("YYYY-MM-DD") starts in `timeZone`. */
export function startOfLocalDay(day: string, timeZone: string): Date {
  const [year, month, date] = parseDay(day);
  return zonedTimeToUtc(timeZone, year, month, date);
}

export type PeriodStarts = {
  today: Date;
  tomorrow: Date;
  /** Monday of the current ISO week. */
  week: Date;
  month: Date;
  year: Date;
};

/** When today, tomorrow, this week, this month and this year start for a user in `timeZone`. */
export function periodStarts(now: Date, timeZone: string): PeriodStarts {
  const today = localDay(now, timeZone);
  const [year, month, date] = parseDay(today);
  const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay(); // 0 = Sunday
  const sinceMonday = (weekday + 6) % 7;

  return {
    today: startOfLocalDay(today, timeZone),
    tomorrow: startOfLocalDay(addDays(today, 1), timeZone),
    week: startOfLocalDay(addDays(today, -sinceMonday), timeZone),
    month: zonedTimeToUtc(timeZone, year, month, 1),
    year: zonedTimeToUtc(timeZone, year, 1, 1),
  };
}
