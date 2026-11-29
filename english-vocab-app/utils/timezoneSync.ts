import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "sent-timezone";

/** The device's IANA time zone, e.g. "Europe/Warsaw" (null if the platform can't tell). */
export function deviceTimezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** "userId:zone" last sent to the server; undefined until read from storage. */
let lastSent: string | null | undefined;

/**
 * Tells the server the device's time zone (it decides what "today" is for streaks, the daily goal
 * and due reviews). Only when it changed, or for another user, so not on every app start.
 */
export async function syncTimezone(userId: number, send: (timezone: string) => Promise<unknown>): Promise<void> {
  const timezone = deviceTimezone();
  if (!timezone) return;

  const marker = `${userId}:${timezone}`;
  lastSent ??= await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
  if (lastSent === marker) return;

  await send(timezone);
  lastSent = marker;
  await AsyncStorage.setItem(STORAGE_KEY, marker).catch(() => undefined);
}
