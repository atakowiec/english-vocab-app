import { useEffect, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import { ThemedView } from "@/components/theme/ThemedView";
import { ScreenHeader, SettingsPicker, SettingsRow, SettingsSection, SettingsSwitchRow } from "@/components/settings/SettingsUI";
import { usePreferences } from "@/context/PreferencesContext";
import { useAuth } from "@/context/AuthContext";
import { DAILY_GOAL_PREFERENCE_KEY, DAILY_GOALS, toDailyGoal } from "@/constants/dailyGoal";
import { SESSION_SIZE_PREFERENCE_KEY, SESSION_SIZES, toSessionSize } from "@/context/LearningModeContext";
import { HAPTICS_PREFERENCE_KEY } from "@/utils/haptics";
import { sounds, SOUNDS_PREFERENCE_KEY } from "@/utils/sounds";
import RemindersSection from "@/components/settings/RemindersSection";
import {
  getEnglishVoices,
  speak,
  SPEECH_AUTOPLAY_PREFERENCE_KEY,
  SPEECH_RATE_PREFERENCE_KEY,
  SPEECH_RATES,
  SpeechRate,
  toSpeechRate,
  VOICE_PREFERENCE_KEY,
  VoiceOption
} from "@/utils/speech";

const RATE_LABEL: Record<SpeechRate, string> = { slow: "Slow", normal: "Normal", fast: "Fast" };

export default function SettingsScreen() {
  const { getPreference, setPreference } = usePreferences();
  const { user, signOut } = useAuth();
  const router = useRouter();
  const [voices, setVoices] = useState<VoiceOption[]>([]);

  useEffect(() => {
    getEnglishVoices().then(setVoices);
  }, []);

  // Read on every render: preferences load asynchronously.
  const dailyGoal = toDailyGoal(getPreference(DAILY_GOAL_PREFERENCE_KEY));
  const sessionSize = toSessionSize(getPreference(SESSION_SIZE_PREFERENCE_KEY));
  const hapticsEnabled = getPreference<boolean>(HAPTICS_PREFERENCE_KEY, true) !== false;
  const soundsEnabled = getPreference<boolean>(SOUNDS_PREFERENCE_KEY, true) !== false;
  const speechRate = toSpeechRate(getPreference(SPEECH_RATE_PREFERENCE_KEY));
  const autoPlay = getPreference<boolean>(SPEECH_AUTOPLAY_PREFERENCE_KEY, true) !== false;
  const storedVoice = getPreference<string | null>(VOICE_PREFERENCE_KEY, null);
  const voice = voices.find(option => option.id === storedVoice) ?? voices[0];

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

        <RemindersSection/>

        <SettingsSection title="Pronunciation">
          <SettingsRow icon="mic-outline" label="Voice" value={voice ? voice.name : "Default"}
                       onPress={() => router.push("/(app)/settings/voice")}/>
          <SettingsPicker icon="speedometer-outline" label="Speaking speed"
                          options={SPEECH_RATES} value={speechRate} format={rate => RATE_LABEL[rate]}
                          onChange={rate => {
                            setPreference(SPEECH_RATE_PREFERENCE_KEY, rate);
                            // The helper picks up the new rate on the next render; wait for it.
                            setTimeout(() => void speak("pronunciation"), 50);
                          }}/>
          <SettingsSwitchRow icon="play-circle-outline" label="Auto-play" description="Say the word after each answer"
                             value={autoPlay} onValueChange={value => setPreference(SPEECH_AUTOPLAY_PREFERENCE_KEY, value)}/>
        </SettingsSection>

        <SettingsSection title="Feedback">
          <SettingsSwitchRow icon="volume-high-outline" label="Sounds" description="Answers, level ups and medals"
                             value={soundsEnabled}
                             onValueChange={value => {
                               setPreference(SOUNDS_PREFERENCE_KEY, value);
                               // A little taste of what was just turned on (the helper picks the
                               // new value up on the next render).
                               if (value) setTimeout(() => sounds.result(true), 50);
                             }}/>
          <SettingsSwitchRow icon="phone-portrait-outline" label="Haptics" description="Vibrate on answers and taps"
                             value={hapticsEnabled} onValueChange={value => setPreference(HAPTICS_PREFERENCE_KEY, value)}/>
        </SettingsSection>

        <SettingsSection title="Account">
          <SettingsRow icon="person-circle-outline" label="Username" value={user?.name ?? "…"}
                       onPress={() => router.push("/(app)/settings/username")}/>
          <SettingsRow icon="mail-outline" label="Email" value={user?.email}/>
          <SettingsRow icon="key-outline" label="Change password" onPress={() => router.push("/(app)/settings/password")}/>
          <SettingsRow icon="log-out-outline" label="Log out" onPress={signOut}/>
        </SettingsSection>

        <SettingsSection footer="Deletes your progress, streak and XP for good.">
          <SettingsRow icon="trash-outline" label="Delete account" destructive
                       onPress={() => router.push("/(app)/settings/delete-account")}/>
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
