import BackButton from "@/components/BackButton";
import { ScrollView, StyleSheet, View } from "react-native";
import { ThemedView } from "@/components/theme/ThemedView";
import Ionicons from "@expo/vector-icons/Ionicons";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { ThemedText } from "@/components/theme/ThemedText";
import { DifficultySelector } from "@/components/speed-mode/DifficultySelector";
import TimerRing from "@/components/speed-mode/TimerRing";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import ThemedButton from "@/components/theme/ThemedButton";
import { usePreferences } from "@/context/PreferencesContext";
import { router } from "expo-router";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import {
  ANSWER_TIME,
  BEST_STREAKS_PREFERENCE_KEY,
  Difficulty,
  DIFFICULTY_INFO,
  DIFFICULTY_PREFERENCE_KEY,
  toBestStreaks,
  toDifficulty
} from "@/constants/speedMode";
import { useGlobalLearningContext } from "@/context/GlobalLearningContext";
import { useAppContext } from "@/context/AppContext";
import { useOnline } from "@/hooks/useOnline";

export type { Difficulty } from "@/constants/speedMode";

const FLAME = "#FF9408";

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <View style={styles.stat}>
      <ThemedText type="subtitle">{value}</ThemedText>
      <ThemedText type="small" colorKey="text_secondary">{label}</ThemedText>
    </View>
  );
}

function Rule({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const colors = useThemeColors();
  return (
    <View style={styles.rule}>
      <View style={[styles.ruleIcon, { backgroundColor: colors.background_blue_3 }]}>
        <Ionicons name={icon} size={16} color={colors.accent_blue}/>
      </View>
      <ThemedText colorKey="text_secondary" style={{ flex: 1, fontSize: 15 }}>{text}</ThemedText>
    </View>
  );
}

export default function SpeedModeLobby() {
  const { setLoadingVisible } = useAppContext()
  const colors = useThemeColors();
  const progress = useUserDataStore(data => data.speedModeProgress)
  const { getPreference, setPreference } = usePreferences();
  // Read the preference on every render instead of copying it into state once: preferences load
  // asynchronously, so a copy taken on the first render would always be the default.
  const difficulty = toDifficulty(getPreference(DIFFICULTY_PREFERENCE_KEY))
  const setDifficulty = (value: Difficulty) => setPreference(DIFFICULTY_PREFERENCE_KEY, value)
  const bestStreaks = toBestStreaks(getPreference(BEST_STREAKS_PREFERENCE_KEY))
  const { startSession } = useGlobalLearningContext()
  const online = useOnline()

  const time = ANSWER_TIME[difficulty]
  const accuracy = progress.allAnswers > 0 ? `${Math.round(progress.correctAnswers / progress.allAnswers * 100)}%` : "–"

  async function start() {
    setLoadingVisible(true);
    // On failure the game screen shows the error with a retry button.
    await startSession("SPEED_TEST")
    setLoadingVisible(false);
    router.replace("/(app)/modes/speed-mode")
  }

  return (
    <ThemedView style={styles.screen}>
      <View style={styles.topBox}>
        <BackButton/>
        <ThemedView colorKey="background_blue_2" style={styles.streakBox}
                    accessibilityLabel={`${progress.streak} correct answers in a row`}>
          <Ionicons name="flame" size={24} color={progress.streak > 0 ? FLAME : colors.text_secondary}/>
          <ThemedText style={{ fontSize: 19 }}>{progress.streak}</ThemedText>
          <ThemedText type="small" colorKey="text_secondary">in a row</ThemedText>
        </ThemedView>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <TimerRing seconds={time}/>
          <View style={{ alignItems: "center", gap: 4 }}>
            <ThemedText type="title">Speed Test</ThemedText>
            <ThemedText colorKey="text_secondary">
              Endless run · {DIFFICULTY_INFO[difficulty].tagline.toLowerCase()}
            </ThemedText>
          </View>
        </View>

        <View style={styles.bottomBox}>
          <View style={[styles.stats, { backgroundColor: colors.background_blue_2 }]}>
            <Stat value={accuracy} label="accuracy"/>
            <View style={[styles.statDivider, { backgroundColor: colors.background_blue_3 }]}/>
            <Stat value={progress.allAnswers} label="answered"/>
            <View style={[styles.statDivider, { backgroundColor: colors.background_blue_3 }]}/>
            <Stat value={progress.correctAnswers} label="correct"/>
          </View>

          <DifficultySelector difficulty={difficulty} setDifficulty={setDifficulty} bestStreaks={bestStreaks}/>

          <View style={[styles.rules, { backgroundColor: colors.background_blue_2 }]}>
            <Rule icon="grid-outline" text="One word, four answers: pick the right translation."/>
            <Rule icon="timer-outline" text={`Answer within ${time} seconds or the question is lost.`}/>
            <Rule icon="flame-outline" text="Go as long as you like and beat your best streak. End the run any time."/>
          </View>

          <ThemedButton style={[styles.startButton, !online && { opacity: 0.5 }]} onPress={start} disabled={!online}>
            {online
              ? <FontAwesome name="play" size={18} color={colors.background_blue_1}/>
              : <Ionicons name="cloud-offline-outline" size={18} color={colors.background_blue_1}/>}
            <ThemedText colorKey="background_blue_1" style={{ fontWeight: "600" }}>
              {online ? `Start · ${DIFFICULTY_INFO[difficulty].label}` : "Connect to the internet to start"}
            </ThemedText>
          </ThemedButton>
        </View>
      </ScrollView>
    </ThemedView>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    padding: 10,
  },
  topBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  streakBox: {
    height: 60,
    paddingHorizontal: 20,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  content: {
    flexGrow: 1,
    justifyContent: "space-between",
    gap: 24,
    paddingTop: 10,
  },
  hero: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
    minHeight: 240,
  },
  bottomBox: {
    gap: 12,
  },
  stats: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 20,
    paddingVertical: 14,
  },
  stat: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  statDivider: {
    width: 1,
    height: 30,
  },
  rules: {
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  rule: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  ruleIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  startButton: {
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 10,
  },
})
