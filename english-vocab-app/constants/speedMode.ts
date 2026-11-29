export type Difficulty = "easy" | "medium" | "hard";

export const DIFFICULTY_PREFERENCE_KEY = "speed-test-difficulty";
export const DEFAULT_DIFFICULTY: Difficulty = "medium";

/** Seconds the player has to answer one question. */
export const ANSWER_TIME: Record<Difficulty, number> = {
  hard: 3,
  medium: 5,
  easy: 10,
};

export const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

export const DIFFICULTY_INFO: Record<Difficulty, { label: string; tagline: string }> = {
  easy: { label: "Easy", tagline: "Time to think" },
  medium: { label: "Medium", tagline: "Keep it moving" },
  hard: { label: "Hard", tagline: "Pure reflex" },
};

/**
 * Best run per difficulty, kept on the device: the most correct answers in a row in one run (a
 * run is endless, so a total would only measure how long someone played).
 */
export const BEST_STREAKS_PREFERENCE_KEY = "speed-test-best-streaks";
export type BestStreaks = Partial<Record<Difficulty, number>>;

export function toBestStreaks(value: unknown): BestStreaks {
  if (!value || typeof value !== "object") return {};
  const scores: BestStreaks = {};
  for (const difficulty of DIFFICULTIES) {
    const score = (value as Record<string, unknown>)[difficulty];
    if (typeof score === "number" && Number.isFinite(score)) scores[difficulty] = score;
  }
  return scores;
}

/** Stored preferences can be missing or stale; never let an unknown value turn into a NaN timer. */
export function toDifficulty(value: unknown): Difficulty {
  return typeof value === "string" && value in ANSWER_TIME ? (value as Difficulty) : DEFAULT_DIFFICULTY;
}

/** Same normalization the server uses to check answers (trim + lowercase). */
export function normalizeAnswer(text: string | null | undefined): string {
  return (text ?? "").trim().toLocaleLowerCase();
}
