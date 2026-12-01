import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import * as Updates from "expo-updates";
import Toast from "react-native-toast-message";

/** Don't ask the update server more often than this. */
const CHECK_EVERY_MS = 10 * 60 * 1000;

/**
 * Over-the-air updates (EAS Update): when the app starts or comes back to the foreground, it
 * checks for a new version of the JavaScript, downloads it, and offers a restart to apply it
 * (otherwise it applies on the next launch by itself). Does nothing in Expo Go or development.
 */
export function useAppUpdates() {
  const lastCheck = useRef(0);
  const offered = useRef(false);

  useEffect(() => {
    if (!Updates.isEnabled || __DEV__) return;

    async function check() {
      if (offered.current || Date.now() - lastCheck.current < CHECK_EVERY_MS) return;
      lastCheck.current = Date.now();
      try {
        const result = await Updates.checkForUpdateAsync();
        if (!result.isAvailable) return;
        await Updates.fetchUpdateAsync();
        offered.current = true;
        Toast.show({
          type: "info",
          text1: "Update ready",
          text2: "Tap to restart and get the latest version.",
          autoHide: false,
          onPress: () => {
            Toast.hide();
            Updates.reloadAsync().catch(error => console.warn("Could not restart for the update:", error));
          },
        });
      } catch (error) {
        // Offline or the update server is unreachable: the next launch tries again.
        console.warn("Could not check for updates:", error);
      }
    }

    void check();
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void check();
    });
    return () => subscription.remove();
  }, []);
}
