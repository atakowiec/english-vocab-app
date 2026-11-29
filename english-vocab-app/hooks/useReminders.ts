import { useEffect } from "react";
import { Href, useRouter } from "expo-router";
import * as Notifications from "expo-notifications";
import { usePreferences } from "@/context/PreferencesContext";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { DAILY_GOAL_PREFERENCE_KEY, toDailyGoal } from "@/constants/dailyGoal";
import {
  planReminders,
  REMINDER_TIMES_PREFERENCE_KEY,
  REMINDERS_ENABLED_PREFERENCE_KEY,
  REMINDERS_SUPPORTED,
  toReminderTimes
} from "@/utils/reminders";

/** Whether the user answered anything today (the streak counts any answer). */
export function usePlayedToday(): boolean {
  return useUserDataStore(data => data.playedToday);
}

/**
 * Keeps the scheduled reminders in line with the settings and the latest progress, and opens the
 * Learning Mode lobby when a reminder is tapped. Mounted once, for signed-in users.
 */
export function useReminders() {
  const router = useRouter();
  const { loaded, getPreference } = usePreferences();
  const enabled = getPreference<boolean>(REMINDERS_ENABLED_PREFERENCE_KEY, false) === true;
  const times = toReminderTimes(getPreference(REMINDER_TIMES_PREFERENCE_KEY));
  const timesKey = times.join(",");
  const dailyGoal = toDailyGoal(getPreference(DAILY_GOAL_PREFERENCE_KEY));
  const dataLoaded = useUserDataStore(data => data.loaded);
  const streak = useUserDataStore(data => data.streak);
  const learnedToday = useUserDataStore(data => data.learningStats.learnedToday);
  const dueToday = useUserDataStore(data => data.learningProgress.dueToday);
  const playedToday = usePlayedToday();

  useEffect(() => {
    // Wait for the stored settings, or the first run would cancel every reminder.
    if (!loaded || !REMINDERS_SUPPORTED) return;
    // Without progress data the texts would be wrong; the reminders already planned stay until it loads.
    if (enabled && !dataLoaded) return;

    const timeout = setTimeout(() => {
      void planReminders(enabled, timesKey ? timesKey.split(",") : [], { streak, playedToday, learnedToday, dueToday, dailyGoal });
    }, 500);
    return () => clearTimeout(timeout);
  }, [loaded, enabled, timesKey, dailyGoal, dataLoaded, streak, playedToday, learnedToday, dueToday]);

  useEffect(() => {
    if (!REMINDERS_SUPPORTED) return;

    function open(response: Notifications.NotificationResponse | null) {
      const url = response?.notification.request.content.data?.url;
      if (typeof url === "string") router.push(url as Href);
    }

    // The app was started by tapping a reminder.
    Notifications.getLastNotificationResponseAsync()
      .then(response => {
        open(response);
        if (response) return Notifications.clearLastNotificationResponseAsync();
      })
      .catch(error => console.warn("Could not read the tapped reminder:", error));

    let subscription: { remove: () => void } | null = null;
    try {
      subscription = Notifications.addNotificationResponseReceivedListener(open);
    } catch (error) {
      console.warn("Could not listen for reminder taps:", error);
    }
    return () => subscription?.remove();
  }, [router]);
}
