export type Difficulty = "easy" | "medium" | "hard";

export const DIFFICULTY_PREFERENCE_KEY = "speed-test-difficulty";
export const DEFAULT_DIFFICULTY: Difficulty = "medium";

/** Seconds the player has to answer one question. */
export const ANSWER_TIME: Record<Difficulty, number> = {
  hard: 3,
  medium: 5,
  easy: 10,
};

/** Stored preferences can be missing or stale; never let an unknown value turn into a NaN timer. */
export function toDifficulty(value: unknown): Difficulty {
  return typeof value === "string" && value in ANSWER_TIME ? (value as Difficulty) : DEFAULT_DIFFICULTY;
}

/** Same normalization the server uses to check answers (trim + lowercase). */
export function normalizeAnswer(text: string | null | undefined): string {
  return (text ?? "").trim().toLocaleLowerCase();
}
