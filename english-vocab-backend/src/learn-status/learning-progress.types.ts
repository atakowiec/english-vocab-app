import { LearningSubMode } from '../app.types';

export type ModeStats = Partial<Record<LearningSubMode, { correct: number; wrong: number }>>;

/** Stored on the session after evaluation (plain data, so it can live in a JSON column). */
export type SessionSummary = {
  learnedWordIds: number[];
  struggledWordIds: number[];
  scheduled: { wordId: number; stage: number; nextReviewAt: string | null }[];
  correctAnswers: number;
  allAnswers: number;
  expGained: number;
};
