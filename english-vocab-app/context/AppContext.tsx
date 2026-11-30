import {createContext, ReactNode, useContext, useState} from "react";
import {useAuth} from "@/context/AuthContext";
import LoadingModal from "@/components/LoadingModal";
import {useReminders} from "@/hooks/useReminders";
import CelebrationOverlay from "@/components/celebration/CelebrationOverlay";
import OfflineBanner from "@/components/OfflineBanner";
import AchievementUnlockOverlay from "@/components/achievements/AchievementUnlockOverlay";
import {useOutboxSync} from "@/hooks/useOutboxSync";
import {useFreezeToast} from "@/hooks/useFreezeToast";

type AppContextType = {
  refreshUserData: () => Promise<void>,
  setLoadingVisible: (visible: boolean) => void
}

const AppContext = createContext<null | AppContextType>(null);

export default function AppContextProvider({children}: { children: ReactNode }) {
  const [loadingVisible, setLoadingVisible] = useState<boolean>(false)
  const {refreshUserData} = useAuth()
  useReminders()
  useFreezeToast()
  // Saved answers go out when the app starts or the connection is back; then refresh progress.
  useOutboxSync(() => {
    refreshUserData().catch(error => console.warn("Could not refresh progress after syncing:", error))
  })

  return (
    <AppContext.Provider value={{
      refreshUserData,
      setLoadingVisible
    }}>
      {children}
      {loadingVisible && <LoadingModal/>}
      <CelebrationOverlay/>
      <AchievementUnlockOverlay/>
      <OfflineBanner/>
    </AppContext.Provider>
  )
}

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useAppContext must be used within an AppContextProvider");
  }

  return context;
}