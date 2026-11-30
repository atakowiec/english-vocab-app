import { Fragment, ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import GradientCard from "@/components/ui/GradientCard";
import PressableScale from "@/components/ui/PressableScale";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { usePreferences } from "@/context/PreferencesContext";
import { SESSION_SIZE_PREFERENCE_KEY, toSessionSize } from "@/context/LearningModeContext";
import {
  ANSWER_TIME,
  BEST_STREAKS_PREFERENCE_KEY,
  DIFFICULTY_INFO,
  DIFFICULTY_PREFERENCE_KEY,
  toBestStreaks,
  toDifficulty
} from "@/constants/speedMode";
import { haptics } from "@/utils/haptics";

type IconName = keyof typeof Ionicons.glyphMap

const FLAME = "#FF9408";
const GOLD = "#F2C94C";

function Chip({ icon, color, children }: { icon: IconName; color: string; children: ReactNode }) {
  return (
    <View style={styles.chip}>
      <Ionicons name={icon} size={13} color={color}/>
      <ThemedText type="small" style={{ fontWeight: "600" }}>{children}</ThemedText>
    </View>
  );
}

function Header({ icon, color, title, tagline, badge }: {
  icon: IconName
  color: string
  title: string
  tagline: string
  badge?: string
}) {
  return (
    <View style={styles.header}>
      <View style={[styles.iconBubble, { backgroundColor: `${color}26`, borderColor: `${color}55` }]}>
        <Ionicons name={icon} size={26} color={color}/>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.titleRow}>
          <ThemedText type="subtitle">{title}</ThemedText>
          {badge && (
            <View style={[styles.badge, { backgroundColor: color }]}>
              <ThemedText style={styles.badgeText}>{badge}</ThemedText>
            </View>
          )}
        </View>
        <ThemedText colorKey="text_secondary">{tagline}</ThemedText>
      </View>
    </View>
  );
}

function Cta({ color, label, icon = "arrow-forward" }: { color: string; label: string; icon?: IconName }) {
  const colors = useThemeColors();
  return (
    <View style={[styles.cta, { backgroundColor: color }]}>
      <ThemedText colorKey="background_blue_1" style={styles.ctaText}>{label}</ThemedText>
      <Ionicons name={icon} size={18} color={colors.background_blue_1}/>
    </View>
  );
}

const STEPS: { icon: IconName; label: string }[] = [
  { icon: "leaf", label: "New words" },
  { icon: "barbell", label: "Practice" },
  { icon: "flash", label: "Final check" },
];

/** Learning Mode: the recommended daily session, with what is waiting and how a session goes. */
export function LearningModeCard() {
  const colors = useThemeColors();
  const router = useRouter();
  const { getPreference } = usePreferences();
  const size = toSessionSize(getPreference(SESSION_SIZE_PREFERENCE_KEY));
  const { learningProgress, playedToday } = useUserDataStore();
  const recommended = learningProgress.dueToday > 0 || !playedToday;

  return (
    <PressableScale accessibilityRole="button" accessibilityLabel="Learning Mode"
                    onPress={() => {
                      haptics.light();
                      router.push("/(app)/modes/learning-mode-lobby");
                    }}>
      <GradientCard from="#17345C" to={colors.background_blue_2} glow={colors.accent_blue} style={styles.card}>
        <Header icon="sparkles" color={colors.accent_blue} title="Learning Mode"
                tagline="Smart sessions that adapt to you" badge={recommended ? "FOR YOU" : undefined}/>

        <View style={styles.steps}>
          {STEPS.map((step, index) => (
            <Fragment key={step.label}>
              {index > 0 && <View style={[styles.stepLink, { backgroundColor: `${colors.accent_blue}55` }]}/>}
              <View style={styles.step}>
                <View style={[styles.stepIcon, { backgroundColor: colors.background_blue_3 }]}>
                  <Ionicons name={step.icon} size={16} color={colors.accent_blue}/>
                </View>
                <ThemedText type="small" colorKey="text_secondary">{step.label}</ThemedText>
              </View>
            </Fragment>
          ))}
        </View>

        <View style={styles.chips}>
          <Chip icon="repeat" color={colors.accent_blue}>{learningProgress.dueToday} due</Chip>
          <Chip icon="leaf" color={colors.green}>{learningProgress.newAvailable.toLocaleString()} new</Chip>
          <Chip icon="trophy" color={GOLD}>{learningProgress.mastered} mastered</Chip>
        </View>

        <Cta color={colors.accent_blue} label={`Start · ${size} words`}/>
      </GradientCard>
    </PressableScale>
  );
}

/** Speed Test: an endless run against the clock, with the current run and the record to beat. */
export function SpeedTestCard() {
  const colors = useThemeColors();
  const router = useRouter();
  const { getPreference } = usePreferences();
  const difficulty = toDifficulty(getPreference(DIFFICULTY_PREFERENCE_KEY));
  const best = toBestStreaks(getPreference(BEST_STREAKS_PREFERENCE_KEY))[difficulty];
  const { streak, correctAnswers, allAnswers } = useUserDataStore(data => data.speedModeProgress);
  const accuracy = allAnswers > 0 ? `${Math.round(correctAnswers / allAnswers * 100)}%` : "–";

  return (
    <PressableScale accessibilityRole="button" accessibilityLabel="Speed Test"
                    onPress={() => {
                      haptics.light();
                      router.push("/(app)/modes/speed-mode-lobby");
                    }}>
      <GradientCard from="#3A2A1F" to={colors.background_blue_2} glow={FLAME} style={styles.card}>
        <Header icon="flash" color={FLAME} title="Speed Test" tagline="How fast is your recall?"/>

        <View style={styles.speedStats}>
          <View style={styles.speedStat}>
            <ThemedText type="subtitle">{streak}</ThemedText>
            <ThemedText type="small" colorKey="text_secondary">in a row</ThemedText>
          </View>
          <View style={[styles.statDivider, { backgroundColor: "rgba(255,255,255,0.08)" }]}/>
          <View style={styles.speedStat}>
            <ThemedText type="subtitle">{best ?? "–"}</ThemedText>
            <ThemedText type="small" colorKey="text_secondary">best run</ThemedText>
          </View>
          <View style={[styles.statDivider, { backgroundColor: "rgba(255,255,255,0.08)" }]}/>
          <View style={styles.speedStat}>
            <ThemedText type="subtitle">{accuracy}</ThemedText>
            <ThemedText type="small" colorKey="text_secondary">accuracy</ThemedText>
          </View>
        </View>

        <View style={styles.chips}>
          <Chip icon="speedometer" color={FLAME}>{DIFFICULTY_INFO[difficulty].label}</Chip>
          <Chip icon="timer-outline" color={FLAME}>{ANSWER_TIME[difficulty]}s per word</Chip>
          <Chip icon="infinite" color={FLAME}>Endless</Chip>
        </View>

        <Cta color={FLAME} label={`Play · ${DIFFICULTY_INFO[difficulty].label}`} icon="flash"/>
      </GradientCard>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { padding: 18, gap: 16 },
  header: { flexDirection: "row", alignItems: "center", gap: 14 },
  iconBubble: { width: 54, height: 54, borderRadius: 18, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7 },
  badgeText: { fontSize: 10, fontWeight: "800", letterSpacing: 1, color: "#031525" },
  steps: { flexDirection: "row", alignItems: "flex-start" },
  step: { alignItems: "center", gap: 5, width: 78 },
  stepIcon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  stepLink: { flex: 1, height: 2, borderRadius: 1, marginTop: 16 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  speedStats: { flexDirection: "row", alignItems: "center" },
  speedStat: { flex: 1, alignItems: "center", gap: 2 },
  statDivider: { width: 1, height: 32 },
  cta: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 16 },
  ctaText: { fontSize: 16, fontWeight: "700" },
});
