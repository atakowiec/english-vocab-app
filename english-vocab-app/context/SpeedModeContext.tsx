import {createContext, ReactNode, useCallback, useContext, useEffect, useState} from "react";
import {usePreferences} from "@/context/PreferencesContext";
import {useUserDataStore} from "@/hooks/store/userDataStore";
import {GameStage, ProgressData, toQuestion, useGlobalLearningContext, WordType} from "@/context/GlobalLearningContext";
import {useReportContext} from "@/context/ReportContext";
import {ANSWER_TIME, DIFFICULTY_PREFERENCE_KEY, toDifficulty} from "@/constants/speedMode";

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
  showReportModal: () => void;
  /** True when loading questions failed and nothing is left in the queue. */
  loadError: boolean;
  retryLoading: () => void;
}

const SESSION_LENGTH = 10;

const SpeedModeContext = createContext<SpeedModeContextData | null>(null)

export const SpeedModeProvider = ({children}: { children: ReactNode }) => {
  const {getPreference} = usePreferences()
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
    recordAnswer,
    score,
  } = useGlobalLearningContext()
  const [sessionComplete, setSessionComplete] = useState(false)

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
    userData.set({
      speedModeProgress: {
        ...userData.speedModeProgress,
        streak: correct ? userData.speedModeProgress.streak + 1 : 0,
      },
    });
  }, [recordAnswer, userData]);

  const complete = useCallback(() => {
    setSessionComplete(true);
    setStage("counting");
    void finishSession();
  }, [setStage, finishSession]);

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
      if (score.total >= SESSION_LENGTH) {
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
  }, [stage, answerTime, wordsQueue, sessionComplete, score.total, record, complete, nextWord, setStage, setProgressData])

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
