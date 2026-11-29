import { ScrollView, StyleSheet } from "react-native";
import Constants from "expo-constants";
import { ThemedView } from "@/components/theme/ThemedView";
import { ScreenHeader, SettingsPicker, SettingsRow, SettingsSection, SettingsSwitchRow } from "@/components/settings/SettingsUI";
import { usePreferences } from "@/context/PreferencesContext";
import { useAuth } from "@/context/AuthContext";
import { DAILY_GOAL_PREFERENCE_KEY, DAILY_GOALS, toDailyGoal } from "@/constants/dailyGoal";
import { SESSION_SIZE_PREFERENCE_KEY, SESSION_SIZES, toSessionSize } from "@/context/LearningModeContext";
import { HAPTICS_PREFERENCE_KEY } from "@/utils/haptics";

export default function SettingsScreen() {
  const { getPreference, setPreference } = usePreferences();
  const { user, signOut } = useAuth();

  // Read on every render: preferences load asynchronously.
  const dailyGoal = toDailyGoal(getPreference(DAILY_GOAL_PREFERENCE_KEY));
  const sessionSize = toSessionSize(getPreference(SESSION_SIZE_PREFERENCE_KEY));
  const hapticsEnabled = getPreference<boolean>(HAPTICS_PREFERENCE_KEY, true) !== false;

  return (
    <ThemedView style={styles.screen}>
      <ScreenHeader title="Settings"/>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <SettingsSection title="Learning" footer="New and review words both count toward the daily goal.">
          <SettingsPicker icon="flag-outline" label="Daily goal" description="Words to learn each day"
                          options={DAILY_GOALS} value={dailyGoal}
                          onChange={value => setPreference(DAILY_GOAL_PREFERENCE_KEY, value)}/>
          <SettingsPicker icon="layers-outline" label="Words per session" description="Default length of a Learning Mode session"
                          options={SESSION_SIZES} value={sessionSize}
                          onChange={value => setPreference(SESSION_SIZE_PREFERENCE_KEY, value)}/>
        </SettingsSection>

        <SettingsSection title="Feedback">
          <SettingsSwitchRow icon="phone-portrait-outline" label="Haptics" description="Vibrate on answers and taps"
                             value={hapticsEnabled} onValueChange={value => setPreference(HAPTICS_PREFERENCE_KEY, value)}/>
        </SettingsSection>

        <SettingsSection title="Account">
          <SettingsRow icon="person-circle-outline" label={user?.name ?? "…"} description={user?.email}/>
          <SettingsRow icon="log-out-outline" label="Log out" onPress={signOut}/>
        </SettingsSection>

        <SettingsSection title="About">
          <SettingsRow icon="information-circle-outline" label="Version" value={Constants.expoConfig?.version ?? "–"}/>
        </SettingsSection>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    padding: 10,
  },
  content: {
    gap: 22,
    paddingTop: 10,
    paddingBottom: 40,
  },
});
