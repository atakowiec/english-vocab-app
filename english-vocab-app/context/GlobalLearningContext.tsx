import {createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState} from "react";
import {AppState} from "react-native";
import {useLazyQuery, useMutation} from "@apollo/client/react";
import {
  EndSessionDocument,
  EndSessionMutation,
  GetWordsDocument,
  GetWordsQuery,
  GivenAnswerInput,
  LearningMode,
  LearningPhase,
  LearningSubMode,
  MarkWordKnownDocument,
  SaveAnswersDocument,
  StartSessionDocument
} from "@/graphql/gql-generated";
import {normalizeAnswer} from "@/constants/speedMode";
import {levenshtein} from "@/utils/utils";

export type GameStage = "counting" | "answering" | "show_answer" | "explaination_fade_in" | "swipe_next"
export type ProgressData = { target: number, duration: number, stopped?: boolean }
export type LearnMode = LearningMode

export type WordType = GetWordsQuery["getWords"][0] & {
  /** Unique per queued question (the same word can come back in a later batch). */
  questionKey: number
  answers: string[]
  wordText: string
  selectedAnswer?: string
  correctAnswer?: string
  language: "en" | "pl"
}

export type SessionSummary = EndSessionMutation["endSession"]

/** One question as it is saved: what was shown and what the right answer was. */
export type Question = {
  /** Unique per question in the session; an answer is recorded at most once per key. */
  key: number
  wordId: number
  prompt: string
  correctAnswer: string
  /** Wrong options shown next to the correct one (empty for typed answers). */
  distractors: string[]
}

export type AnswerOptions = {
  hintsUsed?: number
  revealed?: boolean
  phase?: LearningPhase
}

/** Typed answers (Input mode) allow this many typos, the same as the server. */
export const INPUT_MAX_TYPOS = 2
/**
 * Word building answers of at least this many characters allow {@link BUILDING_MAX_TYPOS} typos,
 * the same as the server. The tiles are the right letters, so a mistake is a misplaced pair
 * (distance 2); shorter words must be exact, since one swap there is most of the word.
 */
export const BUILDING_TYPO_MIN_LENGTH = 5
export const BUILDING_MAX_TYPOS = 2

function maxTypos(learnMode: LearningSubMode, target: string): number {
  if (learnMode === "INPUT") return INPUT_MAX_TYPOS
  if (learnMode === "BUILDING" && target.length >= BUILDING_TYPO_MIN_LENGTH) return BUILDING_MAX_TYPOS
  return 0
}

/** Client-side guess of what the server will decide, for instant feedback. */
export function isAnswerCorrect(question: Pick<Question, "correctAnswer">, answer: string, learnMode: LearningSubMode, revealed = false): boolean {
  if (revealed) return false
  const given = normalizeAnswer(answer)
  const target = normalizeAnswer(question.correctAnswer)
  const typos = maxTypos(learnMode, target)
  if (typos > 0) return given.length > 0 && levenshtein(given, target) <= typos
  return given === target
}

/** The question a queued Speed Test word stands for. */
export function toQuestion(word: WordType): Question {
  return {
    key: word.questionKey,
    wordId: word.word.id,
    prompt: word.wordText,
    correctAnswer: word.correctAnswer ?? "",
    distractors: word.answers.filter(option => option !== word.correctAnswer),
  }
}

export type GlobalLearningContextType = {
  mode: LearnMode;
  stage: GameStage;
  setStage: (stage: GameStage) => void;
  progressData: ProgressData;
  setProgressData: (data: ProgressData | ((data: ProgressData) => ProgressData)) => void;
  answerTime: number;
  setAnswerTime: (time: number) => void;

  wordsQueue: WordType[];
  /** True when loading questions failed and nothing is left in the queue. */
  loadError: boolean;
  fetchNextWords: () => Promise<void>;
  nextWord: () => void;
  /** Marks the current (first) word as answered so the UI can show the result. */
  setSelectedAnswer: (questionKey: number, answer: string) => void;

  /** Starts a server session of the given mode with a fresh queue. Resolves false if it failed. */
  startSession: (mode: LearnMode, options?: { count?: number }) => Promise<boolean>;
  /** Saves what is left and ends the session on the server; resolves with the recap (null if it failed). */
  finishSession: () => Promise<SessionSummary | null>;
  /** "I already know this" for a new word in the current learning session. */
  markWordKnown: (wordId: number) => Promise<void>;
  /** A fresh question key for questions built outside the word queue. */
  newQuestionKey: () => number;
  /** Saves pending answers now (e.g. when leaving a screen); the session stays open. */
  flushAnswers: () => Promise<void>;
  /**
   * Queues an answer for saving (the server decides if it is correct) and returns the
   * client-side guess for immediate feedback. Each question is recorded at most once.
   */
  recordAnswer: (question: Question, answer: string, learnMode: LearningSubMode, options?: AnswerOptions) => boolean;
  score: { correct: number; total: number };
}

const SAVE_BATCH_SIZE = 5;

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Correct answer + distractors without visually duplicate options (case/whitespace). */
function buildAnswers(correct: string, distractors: string[]): string[] {
  const seen = new Set<string>();
  const unique = [correct, ...distractors].filter(answer => {
    const key = normalizeAnswer(answer);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return shuffle(unique);
}

const GlobalLearningContext = createContext<GlobalLearningContextType | undefined>(undefined);

export default function GlobalLearningContextProvider({children}: { children: ReactNode }) {
  const [mode, setMode] = useState<LearnMode>("LEARNING")
  const modeRef = useRef<LearnMode>("LEARNING")
  const countRef = useRef<number | undefined>(undefined)
  const [stage, setStage] = useState<GameStage>("counting")
  const [progressData, setProgressData] = useState<ProgressData>({target: 0, duration: 5000})
  const [answerTime, setAnswerTime] = useState(0)

  const [wordsQueue, setWordsQueue] = useState<WordType[]>([])
  const wordsQueueRef = useRef(wordsQueue)
  useEffect(() => {
    wordsQueueRef.current = wordsQueue
  }, [wordsQueue])
  const [loadError, setLoadError] = useState(false)
  const fetchingRef = useRef(false)
  const queuedWordIdsRef = useRef(new Set<number>())
  const questionKeyRef = useRef(0)

  const sessionIdRef = useRef<number | null>(null)
  /** Answers not saved yet, per session (a retry can still be pending after a new session started). */
  const pendingRef = useRef(new Map<number, GivenAnswerInput[]>())
  const inFlightRef = useRef<Promise<void> | null>(null)
  const recordedQuestionsRef = useRef(new Set<number>())
  const scoreRef = useRef({correct: 0, total: 0})
  const [score, setScore] = useState({correct: 0, total: 0})

  const [fetchWordsQuery] = useLazyQuery(GetWordsDocument, {fetchPolicy: "network-only"})
  const [startSessionMutation] = useMutation(StartSessionDocument)
  const [endSessionMutation] = useMutation(EndSessionDocument)
  const [saveAnswersMutation] = useMutation(SaveAnswersDocument)
  const [markWordKnownMutation] = useMutation(MarkWordKnownDocument)

  const sendAnswers = useCallback(async () => {
    if (inFlightRef.current) await inFlightRef.current;

    const batches = [...pendingRef.current.entries()].filter(([, answers]) => answers.length);
    pendingRef.current = new Map();
    if (!batches.length) return;

    const request = Promise.all(batches.map(([sessionId, answers]) =>
      saveAnswersMutation({variables: {sessionId, answers}})
        .then(result => {
          if (result.error) throw result.error;
        })
        .catch(error => {
          // Put them back in front; question indexes make the retry safe.
          pendingRef.current.set(sessionId, [...answers, ...(pendingRef.current.get(sessionId) ?? [])]);
          console.error("Could not save answers; they will be retried:", error);
        })
    )).then(() => undefined).finally(() => {
      inFlightRef.current = null;
    });
    inFlightRef.current = request;
    await request;
  }, [saveAnswersMutation]);

  const fetchNextWords = useCallback(async () => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    setLoadError(false);

    try {
      const result = await fetchWordsQuery({variables: {mode: modeRef.current, count: countRef.current}});
      if (!result.data?.getWords) {
        throw result.error ?? new Error("No words returned");
      }

      // A random batch can repeat words already used in this session; skip those.
      const fresh = result.data.getWords.filter(word => !queuedWordIdsRef.current.has(word.word.id))
      fresh.forEach(word => queuedWordIdsRef.current.add(word.word.id))

      const words = shuffle(fresh.map(word => {
        const isEnMode = Math.random() > 0.5
        const correctAnswer = isEnMode ? word.word.word_pl : word.word.word_en
        return {
          ...word,
          questionKey: questionKeyRef.current++,
          wordText: isEnMode ? word.word.word_en : word.word.word_pl,
          correctAnswer,
          answers: buildAnswers(correctAnswer, isEnMode ? word.similarPlWords : word.similarEnWords),
          language: isEnMode ? "en" : "pl",
        } as WordType
      }))

      if (!words.length && !wordsQueueRef.current.length) setLoadError(true) // nothing to play
      setWordsQueue(prev => [...prev, ...words])
    } catch (error) {
      console.error("Error fetching words:", error);
      // Only block the game if there is nothing left to play; otherwise the next refill retries.
      if (!wordsQueueRef.current.length) setLoadError(true)
    } finally {
      fetchingRef.current = false;
    }
  }, [fetchWordsQuery]);

  const finishSession = useCallback(async (): Promise<SessionSummary | null> => {
    const sessionId = sessionIdRef.current;
    sessionIdRef.current = null;
    await sendAnswers();
    if (sessionId === null) return null;

    try {
      const result = await endSessionMutation({variables: {sessionId}});
      if (result.error) throw result.error;
      return result.data?.endSession ?? null;
    } catch (error) {
      // Not critical: the server evaluates it anyway when the next session starts.
      console.error("Could not end the learning session:", error);
      return null;
    }
  }, [sendAnswers, endSessionMutation]);

  const markWordKnown = useCallback(async (wordId: number) => {
    const sessionId = sessionIdRef.current;
    if (sessionId === null) return;
    try {
      const result = await markWordKnownMutation({variables: {sessionId, wordId}});
      if (result.error) throw result.error;
    } catch (error) {
      console.error("Could not mark the word as known:", error);
    }
  }, [markWordKnownMutation]);

  const newQuestionKey = useCallback(() => questionKeyRef.current++, []);

  const startSession = useCallback(async (newMode: LearnMode, options: { count?: number } = {}) => {
    if (sessionIdRef.current !== null) void finishSession();

    modeRef.current = newMode;
    countRef.current = options.count;
    setMode(newMode);
    setStage("counting");
    setWordsQueue([]);
    wordsQueueRef.current = [];
    queuedWordIdsRef.current = new Set();
    recordedQuestionsRef.current = new Set();
    scoreRef.current = {correct: 0, total: 0};
    setScore(scoreRef.current);

    try {
      const result = await startSessionMutation({variables: {mode: newMode}});
      if (!result.data?.startSession) throw result.error ?? new Error("No session id returned");
      sessionIdRef.current = result.data.startSession;
    } catch (error) {
      console.error("Could not start a learning session:", error);
      setLoadError(true);
      return false;
    }

    await fetchNextWords();
    return true;
  }, [finishSession, startSessionMutation, fetchNextWords]);

  const recordAnswer = useCallback((question: Question, answer: string, learnMode: LearningSubMode, options: AnswerOptions = {}) => {
    const correct = isAnswerCorrect(question, answer, learnMode, options.revealed);
    const sessionId = sessionIdRef.current;
    if (sessionId === null || recordedQuestionsRef.current.has(question.key)) return correct;
    recordedQuestionsRef.current.add(question.key);

    const pending = pendingRef.current.get(sessionId) ?? [];
    pending.push({
      word_id: question.wordId,
      questionIndex: scoreRef.current.total,
      prompt: question.prompt,
      answer,
      learnMode,
      distractors: question.distractors.slice(0, 10),
      hintsUsed: options.hintsUsed ?? 0,
      revealed: options.revealed ?? false,
      phase: options.phase ?? null,
    });
    pendingRef.current.set(sessionId, pending);

    scoreRef.current = {total: scoreRef.current.total + 1, correct: scoreRef.current.correct + (correct ? 1 : 0)};
    setScore(scoreRef.current);

    if (pending.length >= SAVE_BATCH_SIZE) void sendAnswers();
    return correct;
  }, [sendAnswers]);

  const setSelectedAnswer = useCallback((questionKey: number, answer: string) => {
    setWordsQueue(prev => prev.map(word => word.questionKey === questionKey ? {...word, selectedAnswer: answer} : word))
  }, []);

  const nextWord = useCallback(() => {
    setWordsQueue(prev => prev.slice(1))

    if (wordsQueueRef.current.length <= 3) {
      void fetchNextWords()
    }
  }, [fetchNextWords]);

  // Save answers when the app goes to the background and when leaving the learning screens.
  // Only flush here, never end the session: an effect cleanup can also run while the screen stays
  // (e.g. React StrictMode). The server ends a stale session when the next one starts.
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => {
      if (state !== "active") void sendAnswers();
    });
    return () => {
      sub.remove();
      void sendAnswers();
    };
  }, [sendAnswers]);

  return (
    <GlobalLearningContext.Provider value={{
      mode,
      stage,
      setStage,
      progressData,
      setProgressData,
      answerTime,
      setAnswerTime,
      wordsQueue,
      loadError,
      fetchNextWords,
      nextWord,
      setSelectedAnswer,
      startSession,
      finishSession,
      markWordKnown,
      newQuestionKey,
      flushAnswers: sendAnswers,
      recordAnswer,
      score,
    }}>
      {children}
    </GlobalLearningContext.Provider>
  )
}

export const useGlobalLearningContext = () => {
  const ctx = useContext(GlobalLearningContext);

  if (!ctx) {
    throw new Error("useGlobalLearningContext must be used within a GlobalLearningContextProvider");
  }

  return ctx;
}
