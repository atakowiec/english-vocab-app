/** Same rules as the backend (learn-status/streak-freeze.ts). */
export const MAX_STREAK_FREEZES = 2;
export const FREEZE_EVERY_DAYS = 7;

/** Color of everything freeze-related (snowflake, frozen calendar days). */
export const ICE = "#7FD3FF";

/** "YYYY-MM-DD" of the local day `offset` days from today. */
export function localDayKey(offset = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
