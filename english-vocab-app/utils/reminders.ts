import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";

export const REMINDERS_ENABLED_PREFERENCE_KEY = "reminders-enabled";
export const REMINDER_TIMES_PREFERENCE_KEY = "reminder-times";
export const DEFAULT_REMINDER_TIME = "19:00";
export const MAX_REMINDERS = 6;

/** Reminders only work in the iOS and Android apps. */
export const REMINDERS_SUPPORTED = Platform.OS === "ios" || Platform.OS === "android";

/**
 * Expo Go on Android: local notifications work, but creating a notification channel crashes in
 * its native code (NullPointerException in setNotificationChannelAsync). There the reminders use
 * the default channel instead of their own.
 */
const SKIP_CUSTOM_CHANNEL = Platform.OS === "android"
  && Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export type ReminderHealth = "ok" | "unavailable"

let health: ReminderHealth = "ok";
const healthListeners = new Set<(health: ReminderHealth) => void>();

/** Whether the last attempt to plan reminders worked (shown in Settings when it did not). */
export function getReminderHealth(): ReminderHealth {
  return health;
}

export function subscribeReminderHealth(listener: (health: ReminderHealth) => void): () => void {
  healthListeners.add(listener);
  return () => healthListeners.delete(listener);
}

function setHealth(next: ReminderHealth) {
  if (next === health) return;
  health = next;
  healthListeners.forEach(listener => listener(next));
}

/** The channel reminders are posted to, or undefined for the default one (iOS, Expo Go, failures). */
async function prepareChannel(): Promise<string | undefined> {
  if (Platform.OS !== "android" || SKIP_CUSTOM_CHANNEL) return undefined;
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Daily reminders",
      importance: AndroidImportance.DEFAULT,
      lightColor: "#5B8CFF",
    });
    return CHANNEL_ID;
  } catch (error) {
    console.warn("Could not create the reminders notification channel; using the default one:", error);
    return undefined;
  }
}

const CHANNEL_ID = "reminders";
const ID_PREFIX = "reminder-";
/** iOS keeps at most 64 pending notifications per app; stay below that. */
const MAX_PENDING = 60;
const MAX_DAYS = 14;
/** Where a tap on a reminder takes the user. */
export const REMINDER_URL = "/(app)/modes/learning-mode-lobby";

export type ReminderTime = { hour: number; minute: number }

export function parseTime(value: string): ReminderTime | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour < 24 && minute < 60 ? { hour, minute } : null;
}

export function formatTime({ hour, minute }: ReminderTime): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** The stored list of times, cleaned up: valid "HH:MM" values, no duplicates, sorted. */
export function toReminderTimes(value: unknown): string[] {
  if (!Array.isArray(value)) return [DEFAULT_REMINDER_TIME];
  const times = value
    .filter((item): item is string => typeof item === "string")
    .map(parseTime)
    .filter((time): time is ReminderTime => !!time)
    .map(formatTime);
  return [...new Set(times)].sort().slice(0, MAX_REMINDERS);
}

/** Asks for permission if it was not decided yet; true when notifications are allowed. */
export async function ensureNotificationPermission(): Promise<boolean> {
  if (!REMINDERS_SUPPORTED) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

export type ReminderContext = {
  streak: number
  playedToday: boolean
  learnedToday: number
  dueToday: number
  dailyGoal: number
}

type Message = { title: string; body: string }

/** What today's reminder says, from what the user has (not) done today. */
function todayMessage(context: ReminderContext, isLast: boolean): Message {
  const { streak, playedToday, learnedToday, dueToday, dailyGoal } = context;
  const left = Math.max(0, dailyGoal - learnedToday);

  if (streak > 0 && !playedToday) {
    return {
      title: isLast ? `🔥 Your ${streak}-day streak ends at midnight` : `🔥 Keep your ${streak}-day streak going`,
      body: dueToday > 0
        ? `${dueToday} ${dueToday === 1 ? "word is" : "words are"} waiting for review. A few minutes is enough.`
        : "A quick session keeps it alive.",
    };
  }
  if (dueToday > 0) {
    return {
      title: `${dueToday} ${dueToday === 1 ? "word" : "words"} to review`,
      body: "Review them now so they stick for good.",
    };
  }
  if (learnedToday > 0) {
    return { title: `${left} more to reach your daily goal`, body: "You're almost there, finish strong! 💪" };
  }
  return { title: "Time for some English 📚", body: `Your daily goal: ${dailyGoal} words. Let's go!` };
}

/** Later days: nothing is known about them yet, so friendly messages that change from day to day. */
const LATER_MESSAGES: Message[] = [
  { title: "Time for some English 📚", body: "A few new words a day add up fast." },
  { title: "Your words are waiting", body: "Reviews come back right when you're about to forget them." },
  { title: "Keep the streak alive 🔥", body: "One short session is all it takes today." },
  { title: "5 minutes, a few new words", body: "Open the app and learn something new." },
  { title: "Ready for a quick session?", body: "Your daily goal is waiting for you." },
];

function laterMessage(dayOffset: number, timeIndex: number): Message {
  return LATER_MESSAGES[(dayOffset + timeIndex) % LATER_MESSAGES.length];
}

/** Removes every planned reminder (on sign-out and account deletion). */
export async function cancelReminders(): Promise<void> {
  if (!REMINDERS_SUPPORTED) return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(scheduled
      .filter(request => request.identifier.startsWith(ID_PREFIX))
      .map(request => Notifications.cancelScheduledNotificationAsync(request.identifier)));
  } catch (error) {
    console.error("Could not cancel reminders:", error);
  }
}

let queue: Promise<void> = Promise.resolve();

/**
 * Re-plans every reminder. Instead of one repeating notification per time, each of the next days
 * gets its own, so today's text can use real numbers (streak, due reviews) and today's reminders
 * can be skipped once the daily goal is reached. Called on every app start and data refresh, which
 * keeps the plan two weeks ahead.
 */
export function planReminders(enabled: boolean, times: string[], context: ReminderContext): Promise<void> {
  // Calls can overlap (data refresh while a time is edited); run them one after another.
  queue = queue
    .then(() => schedule(enabled, times, context))
    .then(() => setHealth("ok"))
    .catch(error => {
      // Never let reminders break the app; Settings shows that they could not be set up.
      console.warn("Could not plan reminders:", error);
      setHealth("unavailable");
    });
  return queue;
}

async function schedule(enabled: boolean, times: string[], context: ReminderContext) {
  if (!REMINDERS_SUPPORTED) return;

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled
    .filter(request => request.identifier.startsWith(ID_PREFIX))
    .map(request => Notifications.cancelScheduledNotificationAsync(request.identifier)));

  const parsed = times.map(parseTime).filter((time): time is ReminderTime => !!time);
  if (!enabled || parsed.length === 0) return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;

  const channelId = await prepareChannel();

  const now = new Date();
  const goalReached = context.learnedToday >= context.dailyGoal;
  const days = Math.min(MAX_DAYS, Math.floor(MAX_PENDING / parsed.length));
  const requests: Promise<string>[] = [];

  for (let day = 0; day < days; day++) {
    // Done for today: no more nagging until tomorrow.
    if (day === 0 && goalReached) continue;

    const todayTimes = parsed
      .map(time => ({ time, date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, time.hour, time.minute) }))
      .filter(({ date }) => date.getTime() > now.getTime() + 30_000);

    todayTimes.forEach(({ time, date }, index) => {
      const message = day === 0
        ? todayMessage(context, index === todayTimes.length - 1)
        : laterMessage(day, index);
      requests.push(Notifications.scheduleNotificationAsync({
        identifier: `${ID_PREFIX}${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}-${formatTime(time)}`,
        content: { ...message, data: { url: REMINDER_URL }, sound: "default" },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, ...(channelId ? { channelId } : {}) },
      }));
    });
  }

  await Promise.all(requests);
}
