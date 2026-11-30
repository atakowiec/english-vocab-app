import { StyleSheet, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { ThemedText } from "@/components/theme/ThemedText";
import AnimatedRing from "@/components/home/AnimatedRing";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { useAuth } from "@/context/AuthContext";
import { usePreferences } from "@/context/PreferencesContext";
import { DAILY_GOAL_PREFERENCE_KEY, toDailyGoal } from "@/constants/dailyGoal";

function greeting(hour: number): string {
  if (hour < 5) return "Up late";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** One line that fits the moment: streak in danger, goal done, reviews waiting, … */
function useHeadline(): string {
  const { getPreference } = usePreferences();
  const goal = toDailyGoal(getPreference(DAILY_GOAL_PREFERENCE_KEY));
  const { loaded, streak, playedToday, learningStats, learningProgress } = useUserDataStore();
  if (!loaded) return "Let's learn some English.";

  const learned = learningStats.learnedToday;
  const due = learningProgress.dueToday;
  if (streak > 0 && !playedToday && new Date().getHours() >= 18) return `Your ${streak}-day streak ends tonight 🔥`;
  if (learned >= goal) return "Daily goal done. You're on fire! 🎉";
  if (due > 0) return `${due} ${due === 1 ? "word is" : "words are"} waiting for review.`;
  if (learned > 0) return `${goal - learned} more ${goal - learned === 1 ? "word" : "words"} to your daily goal.`;
  if (streak > 0) return `Keep your ${streak}-day streak going today.`;
  return "Ready for today's words?";
}

/** Greeting, a line about today, and the avatar ringed by the XP progress of the current level. */
export default function HomeHeader() {
  const colors = useThemeColors();
  const router = useRouter();
  const { user } = useAuth();
  const expData = useUserDataStore(data => data.expData);
  const headline = useHeadline();
  const xpProgress = expData.requiredExp > 0 ? expData.currentExp / expData.requiredExp : 0;
  const initial = (user?.name ?? "?").trim().charAt(0).toUpperCase();

  return (
    <View style={styles.header}>
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText colorKey="text_secondary">{greeting(new Date().getHours())},</ThemedText>
        <ThemedText type="title" numberOfLines={1}>{user?.name ?? "…"}</ThemedText>
        <ThemedText colorKey="text_secondary" style={{ marginTop: 4 }}>{headline}</ThemedText>
      </View>

      <TouchableOpacity activeOpacity={0.7} onPress={() => router.push("/(app)/tabs/profile")}
                        accessibilityLabel={`Level ${expData.level}, ${expData.currentExp} of ${expData.requiredExp} XP. Open profile`}>
        <AnimatedRing progress={xpProgress} size={64} strokeWidth={4} color={colors.accent_blue} trackColor={colors.background_blue_3}>
          <View style={[styles.avatar, { backgroundColor: colors.background_blue_2 }]}>
            <ThemedText type="subtitle">{initial}</ThemedText>
          </View>
        </AnimatedRing>
        <View style={[styles.level, { backgroundColor: colors.accent_blue }]}>
          <ThemedText colorKey="background_blue_1" style={styles.levelText}>
            LVL {expData.level > 0 ? expData.level : "–"}
          </ThemedText>
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  avatar: { width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" },
  level: { position: "absolute", bottom: -6, alignSelf: "center", paddingHorizontal: 7, paddingVertical: 1, borderRadius: 8 },
  levelText: { fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
});
