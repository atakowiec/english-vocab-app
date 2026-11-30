import { ThemedText } from "@/components/theme/ThemedText";
import AppContainer from "@/components/index/AppContainer";
import SectionBox from "@/components/index/SectionBox";
import { useAuth } from "@/context/AuthContext";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import ActivityCalendar from "@/components/profile/ActivityCalendar";
import StreakFreezeCard from "@/components/profile/StreakFreezeCard";
import AchievementsCard from "@/components/profile/AchievementsCard";

function StatTile({ icon, color, value, label }: {
  icon: keyof typeof Ionicons.glyphMap
  color: string
  value: number | string
  label: string
}) {
  const colors = useThemeColors();
  return (
    <View style={[styles.statTile, { backgroundColor: colors.background_blue_2 }]}>
      <Ionicons name={icon} size={22} color={color}/>
      <ThemedText type="subtitle">{value}</ThemedText>
      <ThemedText type="small" colorKey="text_secondary">{label}</ThemedText>
    </View>
  );
}

export default function ProfileScreen() {
  const { user } = useAuth();
  const { expData, streak, learningStats, learningProgress, speedModeProgress } = useUserDataStore();
  const colors = useThemeColors();
  const router = useRouter();

  const progressPercent = expData.requiredExp > 0
    ? Math.min(100, Math.max(0, (expData.currentExp / expData.requiredExp) * 100))
    : 0;
  const speedAccuracy = speedModeProgress.allAnswers > 0
    ? `${Math.round(speedModeProgress.correctAnswers / speedModeProgress.allAnswers * 100)}%`
    : "–";

  return (
    <AppContainer>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <ThemedText type={"title"}>
            Your Profile
          </ThemedText>
          <ThemedText type={"default"} colorKey={"text_secondary"}>
            Your progress at a glance.
          </ThemedText>
        </View>
        <TouchableOpacity activeOpacity={0.6} onPress={() => router.push("/(app)/settings")}
                          accessibilityLabel="Settings"
                          style={[styles.settingsButton, { backgroundColor: colors.background_blue_2 }]}>
          <Ionicons name="settings-outline" size={24} color={colors.text_primary}/>
        </TouchableOpacity>
      </View>
      <View style={[styles.container, { marginTop: 20 }]}>
        <SectionBox style={styles.profileBox}>
          <FontAwesome name="user" size={40} color={"white"} accessibilityLabel="User profile picture"/>
          <View style={styles.rightBox}>
            <View style={styles.usernameRow}>
              <ThemedText type={"subtitle"}>
                {user?.name}
              </ThemedText>
              <View style={[styles.levelBadge, { backgroundColor: colors.accent_blue }]}>
                <ThemedText colorKey={"background_blue_2"} style={styles.levelText}>
                  {expData.level} level
                </ThemedText>
              </View>
            </View>

            <View style={styles.progressRow}>
              <View style={styles.progressBar}>
                <View style={[styles.progressInner, { width: `${progressPercent}%` }]}/>
              </View>
              <ThemedText colorKey={"text_secondary"} style={styles.progressLabel}>
                {expData.currentExp} / {expData.requiredExp} xp
              </ThemedText>
            </View>
          </View>
        </SectionBox>

        <View style={styles.stats}>
          <StatTile icon="flame" color="#FF9408" value={streak} label="day streak"/>
          <StatTile icon="calendar-outline" color={colors.accent_blue} value={learningStats.learnedThisMonth} label="this month"/>
        </View>
        <View style={styles.stats}>
          <StatTile icon="trophy-outline" color="#F2C94C" value={learningProgress.mastered} label="mastered"/>
          <StatTile icon="timer-outline" color={colors.green} value={speedAccuracy} label="speed accuracy"/>
        </View>

        <AchievementsCard/>
        <StreakFreezeCard/>
        <ActivityCalendar/>
      </View>
    </AppContainer>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  settingsButton: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  container: {
    flex: 1,
    gap: 10,
  },
  profileBox: {
    gap: 20,
    alignItems: "center",
  },
  rightBox: {
    flex: 1,
    gap: 10,
  },
  usernameRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
  },
  levelBadge: {
    paddingHorizontal: 10,
    borderRadius: 20,
    justifyContent: "center",
  },
  levelText: {
    fontSize: 16,
    fontWeight: "600",
  },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  progressBar: {
    flex: 1,
    height: 5,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#3f3f3f",
  },
  progressInner: {
    height: "100%",
    backgroundColor: "#fff",
    borderRadius: 10,
  },
  progressLabel: {
    fontSize: 11,
  },
  stats: {
    flexDirection: "row",
    gap: 10,
  },
  statTile: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 16,
    borderRadius: 20,
    gap: 2,
  },
});
