import * as Haptics from "expo-haptics";

/** Preference key of the "Haptics" switch in Settings (on by default). */
export const HAPTICS_PREFERENCE_KEY = "haptics-enabled";

let enabled = true;

/** Called by PreferencesProvider whenever the stored preference changes. */
export function setHapticsEnabled(value: boolean) {
  enabled = value;
}

/**
 * Every vibration in the app goes through here, so the Settings switch turns them all off.
 * Failures are ignored: haptics are a nice-to-have (and missing on web and some devices).
 */
export const haptics = {
  selection() {
    if (enabled) Haptics.selectionAsync().catch(() => undefined);
  },
  light() {
    if (enabled) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  },
  result(correct: boolean) {
    if (!enabled) return;
    Haptics.notificationAsync(correct ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error)
      .catch(() => undefined);
  },
  success() {
    if (enabled) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  },
};
