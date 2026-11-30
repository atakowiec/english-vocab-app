import { useEffect, useRef } from "react";
import Toast from "react-native-toast-message";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { MAX_STREAK_FREEZES } from "@/constants/streak";
import { haptics } from "@/utils/haptics";
import { sounds } from "@/utils/sounds";

/** A toast when new progress data shows a freshly earned streak freeze. */
export function useFreezeToast() {
  const loaded = useUserDataStore(data => data.loaded);
  const freezes = useUserDataStore(data => data.streakFreezes);
  // The count from the previous update; only a rise seen while the app is open is announced.
  const previous = useRef<number | null>(null);

  useEffect(() => {
    if (!loaded) return;
    const before = previous.current;
    previous.current = freezes;
    if (before === null || freezes <= before) return;

    haptics.success();
    sounds.medal();
    Toast.show({
      type: "success",
      text1: "You earned a streak freeze ❄",
      text2: `It covers a day you miss. You have ${freezes}/${MAX_STREAK_FREEZES}.`,
      visibilityTime: 4000,
    });
  }, [loaded, freezes]);
}
