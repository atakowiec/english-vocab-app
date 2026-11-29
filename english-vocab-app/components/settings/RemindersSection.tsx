import { useCallback, useEffect, useState } from "react";
import { Alert, AppState, Linking, TouchableOpacity } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Notifications from "expo-notifications";
import { SettingsRow, SettingsSection, SettingsSwitchRow } from "@/components/settings/SettingsUI";
import TimePickerModal from "@/components/settings/TimePickerModal";
import { usePreferences } from "@/context/PreferencesContext";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { haptics } from "@/utils/haptics";
import {
  DEFAULT_REMINDER_TIME,
  ensureNotificationPermission,
  formatTime,
  getReminderHealth,
  MAX_REMINDERS,
  parseTime,
  REMINDER_TIMES_PREFERENCE_KEY,
  REMINDERS_ENABLED_PREFERENCE_KEY,
  REMINDERS_SUPPORTED,
  ReminderTime,
  subscribeReminderHealth,
  toReminderTimes
} from "@/utils/reminders";

/** Which time is being edited: an existing one, or a new one ("add"). */
type Editing = { original: string | null; value: ReminderTime; key: number }

/** A time for a new reminder that is not taken yet: 9:00, 13:00, 19:00, … */
function suggestTime(taken: string[]): ReminderTime {
  const free = ["09:00", "13:00", "19:00", "21:00", "07:30", "17:00"].find(time => !taken.includes(time));
  return parseTime(free ?? "12:00")!;
}

export default function RemindersSection() {
  const colors = useThemeColors();
  const { getPreference, setPreference } = usePreferences();
  const enabled = getPreference<boolean>(REMINDERS_ENABLED_PREFERENCE_KEY, false) === true;
  const times = toReminderTimes(getPreference(REMINDER_TIMES_PREFERENCE_KEY));
  const [editing, setEditing] = useState<Editing | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [health, setHealth] = useState(getReminderHealth);

  useEffect(() => subscribeReminderHealth(setHealth), []);

  // Notifications can be turned off in the system settings at any time; check when coming back.
  const checkPermission = useCallback(() => {
    if (!REMINDERS_SUPPORTED) return;
    Notifications.getPermissionsAsync()
      .then(status => setBlocked(!status.granted))
      .catch(error => console.warn("Could not read the notification permission:", error));
  }, []);

  useEffect(() => {
    checkPermission();
    const subscription = AppState.addEventListener("change", state => state === "active" && checkPermission());
    return () => subscription.remove();
  }, [checkPermission]);

  if (!REMINDERS_SUPPORTED) {
    return (
      <SettingsSection title="Reminders">
        <SettingsRow icon="notifications-off-outline" label="Reminders" description="Available in the mobile app" disabled/>
      </SettingsSection>
    );
  }

  async function toggle(value: boolean) {
    if (!value) {
      setPreference(REMINDERS_ENABLED_PREFERENCE_KEY, false);
      return;
    }

    let granted = false;
    try {
      granted = await ensureNotificationPermission();
    } catch (error) {
      console.warn("Could not ask for notification permission:", error);
    }
    setBlocked(!granted);
    if (!granted) {
      Alert.alert("Notifications are off", "Allow notifications for this app in the system settings to get reminders.", [
        { text: "Not now", style: "cancel" },
        { text: "Open settings", onPress: () => void Linking.openSettings() },
      ]);
      return;
    }
    setPreference(REMINDERS_ENABLED_PREFERENCE_KEY, true);
    if (times.length === 0) setPreference(REMINDER_TIMES_PREFERENCE_KEY, [DEFAULT_REMINDER_TIME]);
  }

  function save(value: ReminderTime) {
    const formatted = formatTime(value);
    const others = times.filter(time => time !== editing?.original);
    setPreference(REMINDER_TIMES_PREFERENCE_KEY, toReminderTimes([...others, formatted]));
    setEditing(null);
  }

  function remove(time: string) {
    haptics.selection();
    setPreference(REMINDER_TIMES_PREFERENCE_KEY, times.filter(item => item !== time));
  }

  return (
    <>
      <SettingsSection title="Reminders"
                       footer={enabled ? "Reminders for the rest of the day are skipped once you reach your daily goal." : undefined}>
        <SettingsSwitchRow icon="notifications-outline" label="Daily reminders" description="A nudge to keep your streak"
                           value={enabled} onValueChange={value => void toggle(value)}/>
        {enabled && blocked && (
          <SettingsRow icon="warning-outline" iconColor={colors.red} label="Notifications are blocked"
                       description="Tap to allow them in the system settings" onPress={() => void Linking.openSettings()}/>
        )}
        {enabled && !blocked && health === "unavailable" && (
          <SettingsRow icon="warning-outline" iconColor={colors.red} label="Reminders couldn't be set up"
                       description="This device or app build doesn't support them right now."/>
        )}
        {enabled && times.map(time => (
          <SettingsRow key={time} icon="alarm-outline" label={time} description="Every day"
                       onPress={() => setEditing({ original: time, value: parseTime(time)!, key: Date.now() })}
                       right={
                         <TouchableOpacity hitSlop={10} onPress={() => remove(time)} accessibilityLabel={`Remove ${time} reminder`}>
                           <Ionicons name="close-circle" size={22} color={colors.text_secondary}/>
                         </TouchableOpacity>
                       }/>
        ))}
        {enabled && times.length < MAX_REMINDERS && (
          <SettingsRow icon="add" label="Add reminder"
                       onPress={() => setEditing({ original: null, value: suggestTime(times), key: Date.now() })}/>
        )}
      </SettingsSection>

      {editing && (
        <TimePickerModal key={editing.key} visible title={editing.original ? "Change reminder" : "New reminder"}
                         value={editing.value} onConfirm={save} onClose={() => setEditing(null)}/>
      )}
    </>
  );
}
