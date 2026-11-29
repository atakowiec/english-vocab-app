/** Words to answer correctly per day (new and review words both count, each word once). */
export const DAILY_GOALS = [5, 10, 20, 30] as const;
export type DailyGoal = typeof DAILY_GOALS[number];
export const DAILY_GOAL_PREFERENCE_KEY = "daily-goal";
export const DEFAULT_DAILY_GOAL: DailyGoal = 10;

export function toDailyGoal(value: unknown): DailyGoal {
  return DAILY_GOALS.includes(value as DailyGoal) ? value as DailyGoal : DEFAULT_DAILY_GOAL;
}
