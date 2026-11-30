import {createContext, ReactNode, useCallback, useContext, useEffect, useState} from "react";
import {usePreferences} from "@/context/PreferencesContext";
import {useUserDataStore} from "@/hooks/store/userDataStore";
import {GameStage, ProgressData, toQuestion, useGlobalLearningContext, WordType} from "@/context/GlobalLearningContext";
import {useReportContext} from "@/context/ReportContext";
import {router} from "expo-router";
import {useOnline} from "@/hooks/useOnline";
import {haptics} from "@/utils/haptics";
import {sounds} from "@/utils/sounds";
import {
  ANSWER_TIME,
  BEST_STREAKS_PREFERENCE_KEY,
  Difficulty,
  DIFFICULTY_PREFERENCE_KEY,
  toBestStreaks,
  toDifficulty
} from "@/constants/speedMode";

export type {WordType} from "@/context/GlobalLearningContext";

type SpeedModeContextData = {
  answerTime: number;
  stage: GameStage;
  setStage: (stage: GameStage) => void;
  progressData: ProgressData;
  setProgressData: (data: ProgressData | ((data: ProgressData) => ProgressData)) => void;
  started: boolean;
  currentWord: WordType | undefined;
  nextWord: WordType | undefined;
  progressCallback: () => void;
  onAnswerClick: (answer: string) => void;
  sessionComplete: boolean;
  score: { correct: number; total: number };
  difficulty: Difficulty;
  /** Correct answers in a row in this run: right now, and the longest so far. */
  runStreak: number;
  bestRunStreak: number;
  /** The finished run beat the previous best streak on this difficulty. */
  newBest: boolean;
  /** The run ended because no more words could be loaded (connection lost). */
  endedByConnection: boolean;
  /** Ends the endless run: shows the results, or leaves when nothing was answered yet. */
  endRun: () => void;
  showReportModal: () => void;
  /** True when loading questions failed and nothing is left in the queue. */
  loadError: boolean;
  retryLoading: () => void;
}

const SpeedModeContext = createContext<SpeedModeContextData | null>(null)

export const SpeedModeProvider = ({children}: { children: ReactNode }) => {
  const {getPreference, setPreference} = usePreferences()
  const difficulty = toDifficulty(getPreference(DIFFICULTY_PREFERENCE_KEY));
  const answerTime = ANSWER_TIME[difficulty]
  const userData = useUserDataStore()
  const {showReportModal} = useReportContext()
  const {
    mode,
    stage,
    setStage,
    progressData,
    setProgressData,
    setAnswerTime,
    wordsQueue,
    loadError,
    nextWord,
    setSelectedAnswer,
    startSession,
    finishSession,
    flushAnswers,
    fetchNextWords,
    recordAnswer,
    score,
  } = useGlobalLearningContext()
  const online = useOnline()
  const [sessionComplete, setSessionComplete] = useState(false)
  const [newBest, setNewBest] = useState(false)
  const [endedByConnection, setEndedByConnection] = useState(false)
  const [runStreak, setRunStreak] = useState(0)
  const [bestRunStreak, setBestRunStreak] = useState(0)

  useEffect(() => {
    setAnswerTime(answerTime)
  }, [answerTime, setAnswerTime])

  // Normally the lobby starts the session; this covers opening the screen directly.
  useEffect(() => {
    if (mode !== "SPEED_TEST" || (!wordsQueue.length && !loadError)) void startSession("SPEED_TEST")

    return () => {
      void flushAnswers()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const record = useCallback((word: WordType, answer: string) => {
    const correct = recordAnswer(toQuestion(word), answer, "SPEED_TEST")
    haptics.result(correct)
    sounds.result(correct)
    const streak = correct ? runStreak + 1 : 0
    setRunStreak(streak)
    setBestRunStreak(best => Math.max(best, streak))
    userData.set({
      speedModeProgress: {
        ...userData.speedModeProgress,
        streak: correct ? userData.speedModeProgress.streak + 1 : 0,
      },
    });
  }, [recordAnswer, userData, runStreak]);

  const complete = useCallback(() => {
    const bestStreaks = toBestStreaks(getPreference(BEST_STREAKS_PREFERENCE_KEY));
    const previous = bestStreaks[difficulty] ?? 0;
    if (bestRunStreak > previous) {
      setPreference(BEST_STREAKS_PREFERENCE_KEY, {...bestStreaks, [difficulty]: bestRunStreak});
      // The first run on a difficulty sets the bar, it isn't a record yet.
      setNewBest(bestStreaks[difficulty] !== undefined);
    }
    setSessionComplete(true);
    setStage("counting");
    setProgressData(previousData => ({...previousData, stopped: true}));
    void finishSession();
  }, [setStage, setProgressData, finishSession, getPreference, setPreference, difficulty, bestRunStreak]);

  // Back online with only a few words left (refills failed meanwhile): load more right away.
  useEffect(() => {
    if (online && !sessionComplete && wordsQueue.length > 0 && wordsQueue.length <= 3) void fetchNextWords();
    // Only when the connection comes back, not on every answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const endRun = useCallback(() => {
    if (sessionComplete) return;
    if (score.total === 0) {
      // Nothing to show: just leave (the session is closed on the server).
      void finishSession();
      router.back();
      return;
    }
    complete();
  }, [sessionComplete, score.total, finishSession, complete]);

  const onProgressEnd = useCallback(() => {
    if (sessionComplete) return;
    if (stage === "answering") {
      const word = wordsQueue[0];
      // Time ran out: saved as an empty (wrong) answer.
      if (word && !word.selectedAnswer) record(word, "");
      setStage("show_answer")
      setProgressData({target: 0.0001, duration: 50})
    }
    if (stage === "show_answer") {
      setStage("explaination_fade_in")
      setProgressData({target: 1, duration: 3000})
    }
    if (stage === "explaination_fade_in") {
      // The run goes on until the player ends it. The queue refills in the background; it only
      // runs dry if refilling keeps failing, and then the run ends with what was played.
      if (wordsQueue.length <= 1) {
        setEndedByConnection(true);
        complete();
        return;
      }
      setStage("swipe_next")
      nextWord()
      setProgressData({target: 0.9999, duration: 500})
    }
    if (stage === "swipe_next") {
      setStage("answering")
      setProgressData({target: 0, duration: answerTime * 1000})
    }
  }, [stage, answerTime, wordsQueue, sessionComplete, record, complete, nextWord, setStage, setProgressData])

  const onAnswerClick = (answer: string) => {
    const word = wordsQueue[0];
    if (stage !== "answering" || !word || word.selectedAnswer) {
      return
    }

    setProgressData({target: 0.0001, duration: 500})
    record(word, answer);
    setSelectedAnswer(word.questionKey, answer);
  }

  return (
    <SpeedModeContext.Provider value={{
      answerTime,
      stage,
      setStage,
      progressData,
      setProgressData,
      started: stage !== "counting",
      currentWord: wordsQueue[0],
      nextWord: wordsQueue[1],
      progressCallback: onProgressEnd,
      onAnswerClick,
      sessionComplete,
      score,
      difficulty,
      runStreak,
      bestRunStreak,
      newBest,
      endedByConnection,
      endRun,
      showReportModal,
      loadError,
      retryLoading: () => void startSession("SPEED_TEST"),
    }}>
      {children}
    </SpeedModeContext.Provider>
  )
}

export const useSpeedModeData = () => {
  const context = useContext(SpeedModeContext)
  if (!context) {
    throw new Error("useSpeedModeData must be used within a SpeedModeProvider")
  }
  return context
}
