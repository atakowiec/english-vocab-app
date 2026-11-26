import {createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState} from "react";
import {AppState} from "react-native";
import {usePreferences} from "@/context/PreferencesContext";
import {useUserDataStore} from "@/hooks/store/userDataStore";
import ReportModal from "@/components/speed-mode/ReportModal";
import Toast from "react-native-toast-message";
import {
  GetNextWordsQuery,
  GivenAnswerInput,
  useGetNextWordsLazyQuery,
  useReportWordMutation,
  useSaveAnswersMutation
} from "@/graphql/gql-generated";

type GameStage = "counting" | "answering" | "show_answer" | "explaination_fade_in" | "swipe_next"
type ProgressData = { target: number, duration: number, stopped?: boolean }

export type WordType = GetNextWordsQuery["getNextWords"][0] & {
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
}

const SESSION_LENGTH = 10;

const SpeedModeContext = createContext<SpeedModeContextData | null>(null)

export const SpeedModeProvider = ({children}: { children: ReactNode }) => {
  const {getPreference} = usePreferences()
  const difficulty = getPreference("speed-test-difficulty", "medium");
  const [stage, setStage] = useState<GameStage>("counting")
  const [progressData, setProgressData] = useState<ProgressData>({target: 0, duration: 5000})
  const savedAnswersRef = useRef<GivenAnswerInput[]>([])
  const recordedWordIdsRef = useRef(new Set<number>())
  const inFlightRef = useRef<Promise<void> | null>(null)
  const [score, setScore] = useState({correct: 0, total: 0})
  const scoreRef = useRef({correct: 0, total: 0})
  const sessionIdRef = useRef(`${Date.now()}-${Math.random().toString(36).slice(2)}`)
  const [sessionComplete, setSessionComplete] = useState(false)
  const userData = useUserDataStore()
  const [reportWord] = useReportWordMutation()
  const [reportVisible, setReportVisible] = useState(false)

  const [wordsQueue, setWordsQueue] = useState<WordType[]>([])
  const [fetchWordsQuery] = useGetNextWordsLazyQuery({
    fetchPolicy: "network-only",
  })
  const [saveAnswers] = useSaveAnswersMutation({fetchPolicy: "network-only"})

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
    if (recordedWordIdsRef.current.has(word.word.id)) return;
    recordedWordIdsRef.current.add(word.word.id);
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

  const answerTime = {
    "hard": 3,
    "medium": 5,
    "easy": 10,
  }[difficulty]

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
    fetchWordsQuery({variables: {mode: "SPEED_MODE"}})
      .then(result => {
        if (!result.data?.getNextWords) {
          throw new Error(`No words found ${result.error}`);
        }

        const words = result.data!.getNextWords.map(word => {
          const isEnMode = Math.random() > 0.5
          return {
            ...word,
            wordText: isEnMode ? word.word.word_en : word.word.word_pl,
            correctAnswer: isEnMode ? word.word.word_pl : word.word.word_en,
            answers: [...new Set(isEnMode ? [word.word.word_pl, ...word.similarPlWords] : [word.word.word_en, ...word.similarEnWords])].sort(() => Math.random() - 0.5),
          } as WordType
        }).sort(() => Math.random() - 0.5)

        setWordsQueue(prev => [...prev, ...words])
      })
      .catch(error => {
        // handle error
        console.error("Error fetching words:", error);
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
    recordAnswer(answeredWord, answer === word.correctAnswer, answer);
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

    await reportWord({variables: {wordId: word.word.id, reason}})
    Toast.show({type: "info", text1: "Report submitted successfully", text2: "Thank you for your feedback!", visibilityTime: 2000})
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
