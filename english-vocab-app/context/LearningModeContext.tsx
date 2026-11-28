import {createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState} from "react";
import {SessionSummary, useGlobalLearningContext, WordType} from "@/context/GlobalLearningContext";
import {usePreferences} from "@/context/PreferencesContext";
import {useAuth} from "@/context/AuthContext";
import {LearningEngine, Phase, Task, WordStatus} from "@/learning/engine";
import type {LearningSubMode} from "@/graphql/gql-generated";

export const SESSION_SIZES = [10, 15, 20] as const;
export type SessionSize = typeof SESSION_SIZES[number];
export const SESSION_SIZE_PREFERENCE_KEY = "learning-session-size";
export const DEFAULT_SESSION_SIZE: SessionSize = 20;

export function toSessionSize(value: unknown): SessionSize {
  return SESSION_SIZES.includes(value as SessionSize) ? value as SessionSize : DEFAULT_SESSION_SIZE;
}

/** One answered word of a task, as a screen reports it. */
export type AnswerInput = {
  wordId: number
  prompt: string
  correctAnswer: string
  distractors: string[]
  answer: string
  hintsUsed?: number
  revealed?: boolean
}

export type AnswerFeedback = {
  wordId: number
  correct: boolean
  answer: string
  correctAnswer: string
}

type Status = "loading" | "error" | "playing" | "finishing" | "finished"

type LearningModeContextType = {
  status: Status
  phase: Phase
  task: Task | null
  /** Words of the session by id. */
  words: Map<number, WordType>
  wordStatuses: { wordId: number; status: WordStatus; current: boolean }[]
  progress: number
  /** Set after the current task was answered, until `next()`. */
  feedback: AnswerFeedback[] | null
  summary: SessionSummary | null
  /** Records the answers for the current task and shows feedback. */
  submit: (answers: AnswerInput[]) => AnswerFeedback[]
  /** Moves on to the next task (or finishes the session). */
  next: () => void
  /** Can "I already know this" be offered for this task? */
  canMarkKnown: boolean
  markKnown: () => void
  /** Starts a new session (after an error, or "another session" on the recap screen). */
  restart: () => void
}

const EMPTY_WORDS = new Map<number, WordType>();

const LearningModeContext = createContext<LearningModeContextType | undefined>(undefined);

function toEngineWords(words: WordType[]) {
  return words.map(word => ({
    id: word.word.id,
    word_en: word.word.word_en,
    word_pl: word.word.word_pl,
    definition_en: word.word.definition_en,
    isReview: word.progress?.isReview ?? false,
    modeStats: Object.fromEntries((word.progress?.modeStats ?? []).map(stat => [stat.mode, stat.correct])),
  }));
}

export default function LearningModeContextProvider({children}: { children: ReactNode }) {
  const {mode, wordsQueue, loadError, startSession, finishSession, flushAnswers, recordAnswer, newQuestionKey, markWordKnown} = useGlobalLearningContext()
  const {getPreference} = usePreferences()
  const {refreshUserData} = useAuth()
  const sessionSize = toSessionSize(getPreference(SESSION_SIZE_PREFERENCE_KEY))

  const [session, setSession] = useState<{ engine: LearningEngine; words: Map<number, WordType> } | null>(null)
  /** The word queue a finished / restarted session was built from; never rebuild from it. */
  const [usedQueue, setUsedQueue] = useState<WordType[] | null>(null)
  const [ending, setEnding] = useState<null | "finishing" | "finished">(null)
  const [feedback, setFeedback] = useState<AnswerFeedback[] | null>(null)
  const [summary, setSummary] = useState<SessionSummary | null>(null)
  /** Results of the answered task, applied to the engine on "Continue" so the task stays on screen. */
  const pendingResultsRef = useRef<{ wordId: number; correct: boolean; strong: boolean }[] | null>(null)
  // Bumped on every engine change so derived values (task, statuses, progress) re-render.
  const [, setVersion] = useState(0)
  const bump = () => setVersion(version => version + 1)

  // Build the engine as soon as the session's words are there (state derived during render).
  if (!session && !ending && mode === "LEARNING" && wordsQueue.length && wordsQueue !== usedQueue) {
    const engine = new LearningEngine(toEngineWords(wordsQueue));
    engine.nextTask();
    setSession({engine, words: new Map(wordsQueue.map(word => [word.word.id, word]))});
    setUsedQueue(wordsQueue);
  }

  // Normally the lobby starts the session; this covers opening the screen directly.
  useEffect(() => {
    if (mode !== "LEARNING" || (!wordsQueue.length && !loadError)) void startSession("LEARNING", {count: sessionSize})

    return () => {
      void flushAnswers()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const engine = session?.engine ?? null
  const task = engine?.currentTask ?? null
  const status: Status = ending ?? (session ? "playing" : loadError ? "error" : "loading")

  const finish = useCallback(async () => {
    setEnding("finishing");
    const result = await finishSession();
    setSummary(result);
    setEnding("finished");
    void refreshUserData();
  }, [finishSession, refreshUserData]);

  const submit = useCallback((answers: AnswerInput[]) => {
    if (!engine || !task || feedback) return feedback ?? [];

    const learnMode = task.kind as LearningSubMode;
    const results = answers.map(input => {
      const correct = recordAnswer(
        {key: newQuestionKey(), wordId: input.wordId, prompt: input.prompt, correctAnswer: input.correctAnswer, distractors: input.distractors},
        input.answer,
        learnMode,
        {hintsUsed: input.hintsUsed ?? 0, revealed: input.revealed ?? false, phase: task.phase},
      );
      const strong = correct && !input.hintsUsed && !input.revealed;
      return {wordId: input.wordId, correct, strong, answer: input.answer, correctAnswer: input.correctAnswer};
    });

    // Keep the task on screen with its feedback until "Continue".
    const shown = results.map(({wordId, correct, answer, correctAnswer}) => ({wordId, correct, answer, correctAnswer}));
    setFeedback(shown);
    pendingResultsRef.current = results.map(({wordId, correct, strong}) => ({wordId, correct, strong}));
    return shown;
  }, [engine, task, feedback, recordAnswer, newQuestionKey]);

  const next = useCallback(() => {
    if (!engine || !task) return;
    if (pendingResultsRef.current) engine.applyResult(task, pendingResultsRef.current);
    pendingResultsRef.current = null;
    setFeedback(null);
    const upcoming = engine.nextTask();
    bump();
    if (!upcoming) void finish();
  }, [engine, task, finish]);

  const canMarkKnown = !!engine && !!task && !feedback && task.phase === "INTRO" && task.kind !== "PAIR"
    && engine.isNewWord(task.wordId);

  const markKnown = useCallback(() => {
    if (!engine || !task || task.kind === "PAIR") return;
    const wordId = task.wordId;
    if (!engine.markKnown(wordId)) return;
    void markWordKnown(wordId);
    const upcoming = engine.nextTask();
    bump();
    if (!upcoming) void finish();
  }, [engine, task, markWordKnown, finish]);

  const restart = useCallback(() => {
    setUsedQueue(wordsQueue);
    setSession(null);
    setFeedback(null);
    setSummary(null);
    setEnding(null);
    pendingResultsRef.current = null;
    void startSession("LEARNING", {count: sessionSize});
  }, [startSession, sessionSize, wordsQueue]);

  return (
    <LearningModeContext.Provider value={{
      status,
      phase: engine?.currentPhase ?? "INTRO",
      task,
      words: session?.words ?? EMPTY_WORDS,
      wordStatuses: engine?.statuses() ?? [],
      progress: engine?.progress() ?? 0,
      feedback,
      summary,
      submit,
      next,
      canMarkKnown,
      markKnown,
      restart,
    }}>
      {children}
    </LearningModeContext.Provider>
  )
}

export const useLearningModeContext = () => {
  const ctx = useContext(LearningModeContext);

  if (!ctx) {
    throw new Error("useLearningModeContext must be used within a LearningModeProvider");
  }

  return ctx;
}
