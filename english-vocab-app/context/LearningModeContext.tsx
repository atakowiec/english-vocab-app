import {createContext, ReactNode, useContext, useEffect} from "react";
import {GlobalLearningContextType, useGlobalLearningContext} from "@/context/GlobalLearningContext";

type LearningModeContextType = GlobalLearningContextType & {}

const LearningModeContext = createContext<LearningModeContextType | undefined>(undefined);

export default function LearningModeContextProvider({children}: { children: ReactNode }) {
  const globalLearningContext = useGlobalLearningContext()
  const {mode, wordsQueue, loadError, startSession, flushAnswers} = globalLearningContext

  // Normally the lobby starts the session; this covers opening the screen directly.
  useEffect(() => {
    if (mode !== "LEARNING" || (!wordsQueue.length && !loadError)) void startSession("LEARNING")

    return () => {
      void flushAnswers()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <LearningModeContext.Provider value={{
      ...globalLearningContext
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
