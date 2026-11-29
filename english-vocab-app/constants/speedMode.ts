export type Difficulty = "easy" | "medium" | "hard";

export const DIFFICULTY_PREFERENCE_KEY = "speed-test-difficulty";
export const DEFAULT_DIFFICULTY: Difficulty = "medium";

/** Seconds the player has to answer one question. */
export const ANSWER_TIME: Record<Difficulty, number> = {
  hard: 3,
  medium: 5,
  easy: 10,
};

/** Questions in one Speed Test run. */
export const SESSION_LENGTH = 10;

export const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

export const DIFFICULTY_INFO: Record<Difficulty, { label: string; tagline: string }> = {
  easy: { label: "Easy", tagline: "Time to think" },
  medium: { label: "Medium", tagline: "Keep it moving" },
  hard: { label: "Hard", tagline: "Pure reflex" },
};

/** Best score (correct answers of SESSION_LENGTH) per difficulty, kept on the device. */
export const BEST_SCORES_PREFERENCE_KEY = "speed-test-best-scores";
export type BestScores = Partial<Record<Difficulty, number>>;

export function toBestScores(value: unknown): BestScores {
  if (!value || typeof value !== "object") return {};
  const scores: BestScores = {};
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
