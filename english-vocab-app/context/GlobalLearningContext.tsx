import {createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState} from "react";
import {AppState} from "react-native";
import {useLazyQuery, useMutation} from "@apollo/client/react";
import {
  EndSessionDocument,
  GetWordsDocument,
  GetWordsQuery,
  GivenAnswerInput,
  LearningMode,
  LearningSubMode,
  SaveAnswersDocument,
  StartSessionDocument
} from "@/graphql/gql-generated";
import {normalizeAnswer} from "@/constants/speedMode";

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

type AnswerOptions = {
  /** What the user was shown; defaults to the word's `wordText`. */
  prompt?: string
  /** Wrong options shown next to the correct one; defaults to the word's other `answers`. */
  distractors?: string[]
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
  startSession: (mode: LearnMode) => Promise<boolean>;
  /** Saves what is left and ends the session on the server. */
  finishSession: () => Promise<void>;
  /** Saves pending answers now (e.g. when leaving a screen); the session stays open. */
  flushAnswers: () => Promise<void>;
  /**
   * Queues an answer for saving (the server decides if it is correct) and returns the
   * client-side guess for immediate feedback. Each question is recorded at most once.
   */
  recordAnswer: (word: WordType, answer: string, learnMode: LearningSubMode, options?: AnswerOptions) => boolean;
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
      const result = await fetchWordsQuery({variables: {mode: modeRef.current}});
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

  const finishSession = useCallback(async () => {
    const sessionId = sessionIdRef.current;
    sessionIdRef.current = null;
    await sendAnswers();
    if (sessionId === null) return;

    try {
      await endSessionMutation({variables: {sessionId}});
    } catch (error) {
      // Not critical: the server ends it anyway when the next session starts.
      console.error("Could not end the learning session:", error);
    }
  }, [sendAnswers, endSessionMutation]);

  const startSession = useCallback(async (newMode: LearnMode) => {
    if (sessionIdRef.current !== null) void finishSession();

    modeRef.current = newMode;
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

  const recordAnswer = useCallback((word: WordType, answer: string, learnMode: LearningSubMode, options: AnswerOptions = {}) => {
    const correct = normalizeAnswer(answer) === normalizeAnswer(word.correctAnswer);
    const sessionId = sessionIdRef.current;
    if (sessionId === null || recordedQuestionsRef.current.has(word.questionKey)) return correct;
    recordedQuestionsRef.current.add(word.questionKey);

    const pending = pendingRef.current.get(sessionId) ?? [];
    pending.push({
      word_id: word.word.id,
      questionIndex: scoreRef.current.total,
      prompt: options.prompt ?? word.wordText,
      answer,
      learnMode,
      distractors: options.distractors ?? word.answers.filter(option => option !== word.correctAnswer),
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
