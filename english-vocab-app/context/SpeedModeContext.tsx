import {createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState} from "react";
import {AppState} from "react-native";
import {usePreferences} from "@/context/PreferencesContext";
import {useUserDataStore} from "@/hooks/store/userDataStore";
import ReportModal from "@/components/speed-mode/ReportModal";
import Toast from "react-native-toast-message";
import {
  GetNextWordsQuery,
  GetNextWordsDocument,
  GivenAnswerInput,
  ReportWordDocument,
  SaveAnswersDocument
} from "@/graphql/gql-generated";
import { useLazyQuery, useMutation } from "@apollo/client/react";
import { ANSWER_TIME, DIFFICULTY_PREFERENCE_KEY, normalizeAnswer, toDifficulty } from "@/constants/speedMode";

type GameStage = "counting" | "answering" | "show_answer" | "explaination_fade_in" | "swipe_next"
type ProgressData = { target: number, duration: number, stopped?: boolean }

export type WordType = GetNextWordsQuery["getNextWords"][0] & {
  /** Unique per queued question (the same word can come back in a later batch). */
  questionKey: number
  answers: string[]
  wordText: string
  selectedAnswer?: string
  correctAnswer?: string
}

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

const SpeedModeContext = createContext<SpeedModeContextData | null>(null)

export const SpeedModeProvider = ({children}: { children: ReactNode }) => {
  const {getPreference} = usePreferences()
  const difficulty = toDifficulty(getPreference(DIFFICULTY_PREFERENCE_KEY));
  const [stage, setStage] = useState<GameStage>("counting")
  const [progressData, setProgressData] = useState<ProgressData>({target: 0, duration: 5000})
  const savedAnswersRef = useRef<GivenAnswerInput[]>([])
  const recordedQuestionsRef = useRef(new Set<number>())
  const queuedWordIdsRef = useRef(new Set<number>())
  const questionKeyRef = useRef(0)
  const fetchingRef = useRef(false)
  const [loadError, setLoadError] = useState(false)
  const inFlightRef = useRef<Promise<void> | null>(null)
  const [score, setScore] = useState({correct: 0, total: 0})
  const scoreRef = useRef({correct: 0, total: 0})
  const sessionIdRef = useRef(`${Date.now()}-${Math.random().toString(36).slice(2)}`)
  const [sessionComplete, setSessionComplete] = useState(false)
  const userData = useUserDataStore()
  const [reportWord] = useMutation(ReportWordDocument)
  const [reportVisible, setReportVisible] = useState(false)

  const [wordsQueue, setWordsQueue] = useState<WordType[]>([])
  const wordsQueueRef = useRef(wordsQueue)
  useEffect(() => {
    wordsQueueRef.current = wordsQueue
  }, [wordsQueue])
  const [fetchWordsQuery] = useLazyQuery(GetNextWordsDocument, {
    fetchPolicy: "network-only",
  })
  const [saveAnswers] = useMutation(SaveAnswersDocument)

  const sendAnswers = useCallback(async () => {
    if (inFlightRef.current) await inFlightRef.current;
    const batch = savedAnswersRef.current.splice(0);
    if (!batch.length) return;
    const request = saveAnswers({variables: {input: batch}}).then(result => {
      if (result.error) throw result.error;
    }).catch(error => {
      savedAnswersRef.current.unshift(...batch);
      console.error("Could not save Speed Test answers; they will be retried:", error);
    }).finally(() => {
      inFlightRef.current = null;
    });
    inFlightRef.current = request;
    await request;
  }, [saveAnswers]);

  const finishSession = useCallback(() => {
    setSessionComplete(true);
    setStage("counting");
    void sendAnswers();
  }, [sendAnswers]);

  const recordAnswer = useCallback((word: WordType, correct: boolean, answer: string) => {
    if (recordedQuestionsRef.current.has(word.questionKey)) return;
    recordedQuestionsRef.current.add(word.questionKey);
    savedAnswersRef.current.push({
      word_id: word.word.id,
      sessionId: sessionIdRef.current,
      questionIndex: scoreRef.current.total,
      prompt: word.wordText,
      answer
    });
    scoreRef.current = {total: scoreRef.current.total + 1, correct: scoreRef.current.correct + (correct ? 1 : 0)};
    setScore(scoreRef.current);
    userData.set({
      speedModeProgress: {
        ...userData.speedModeProgress,
        streak: correct ? userData.speedModeProgress.streak + 1 : 0,
      },
    });
    if (savedAnswersRef.current.length >= 5 || scoreRef.current.total >= SESSION_LENGTH) void sendAnswers();
  }, [sendAnswers, userData]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", state => {
      if (state !== "active") void sendAnswers();
    });
    return () => {
      sub.remove();
      void sendAnswers();
    };
  }, [sendAnswers]);

  const answerTime = ANSWER_TIME[difficulty]

  const onProgressEnd = useCallback(() => {
    if (sessionComplete) return;
    if (stage === "answering") {
      const word = wordsQueue[0];
      if (word && !word.selectedAnswer) recordAnswer(word, false, "");
      setStage("show_answer")
      setProgressData({target: 0.0001, duration: 50})
    }
    if (stage === "show_answer") {
      setStage("explaination_fade_in")
      setProgressData({target: 1, duration: 3000})
    }
    if (stage === "explaination_fade_in") {
      if (scoreRef.current.total >= SESSION_LENGTH) {
        finishSession();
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
  }, [stage, answerTime, wordsQueue, sessionComplete, recordAnswer, finishSession])

  useEffect(() => {
    fetchNextWords()

    return () => {
      sendAnswers()
    }
  }, [])

  const fetchNextWords = () => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    setLoadError(false);

    fetchWordsQuery({variables: {mode: "SPEED_MODE"}})
      .then(result => {
        if (!result.data?.getNextWords) {
          throw result.error ?? new Error("No words returned");
        }

        // A random batch can repeat words already used in this session; skip those.
        const fresh = result.data.getNextWords.filter(word => !queuedWordIdsRef.current.has(word.word.id))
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
          } as WordType
        }))

        if (!words.length && !wordsQueueRef.current.length) setLoadError(true) // nothing to play
        setWordsQueue(prev => [...prev, ...words])
      })
      .catch(error => {
        console.error("Error fetching words:", error);
        // Only block the game if there is nothing left to play; otherwise the next refill retries.
        if (!wordsQueueRef.current.length) setLoadError(true)
      })
      .finally(() => {
        fetchingRef.current = false;
      })
  }

  const nextWord = () => {
    setWordsQueue(prev => prev.slice(1))

    if (wordsQueue.length <= 3) {
      fetchNextWords()
    }
  }

  const onAnswerClick = (answer: string) => {
    if (stage !== "answering" || !wordsQueue[0] || wordsQueue[0].selectedAnswer) {
      return
    }

    setProgressData({target: 0.0001, duration: 500})
    const word = wordsQueue[0];
    if (!word) return;
    const answeredWord = {...word, selectedAnswer: answer};
    recordAnswer(answeredWord, normalizeAnswer(answer) === normalizeAnswer(word.correctAnswer), answer);
    setWordsQueue(prev => {
      const newWords = [...prev]
      newWords[0] = answeredWord

      return newWords
    })

  }

  const showReportModal = () => {
    setReportVisible(true)
    setProgressData((current) => ({...current, stopped: true}))
  }

  const onReportModalClose = () => {
    setReportVisible(false)
    setStage("swipe_next")
    nextWord()
    setProgressData({target: 0.9999, duration: 500})
  }

  const onReportModalSubmit = async (reason: string) => {
    const word = wordsQueue[0]
    if (!word?.word?.id) {
      Toast.show({type: "error", text1: "Error", text2: "No word to report", visibilityTime: 2000})
      return
    }

    try {
      await reportWord({variables: {wordId: word.word.id, reason}})
      Toast.show({type: "info", text1: "Report submitted successfully", text2: "Thank you for your feedback!", visibilityTime: 2000})
    } catch (error) {
      console.error("Could not submit word report:", error)
      Toast.show({type: "error", text1: "Report not submitted", text2: "Please try again later.", visibilityTime: 2000})
    }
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
      retryLoading: fetchNextWords,
    }}>
      <ReportModal
        isVisible={reportVisible}
        onClose={onReportModalClose}
        onSubmit={onReportModalSubmit}
        setVisible={setReportVisible}
      />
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
