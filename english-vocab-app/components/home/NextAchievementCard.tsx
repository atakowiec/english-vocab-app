import { StyleSheet, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import AchievementBadge from "@/components/achievements/AchievementBadge";
import ProgressLine from "@/components/achievements/ProgressLine";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { Achievement, groupAchievements, medalColors } from "@/constants/achievements";

/** The next tier of each track; the one closest to unlocking (and already started) wins. */
function closest(achievements: Achievement[]): Achievement | null {
  const candidates = groupAchievements(achievements).tracks
    .map(track => track.tiers.find(tier => !tier.unlocked))
    .filter((tier): tier is Achievement => !!tier && !!tier.threshold && tier.progress > 0);
  candidates.sort((a, b) => b.progress / b.threshold! - a.progress / a.threshold!);
  return candidates[0] ?? null;
}

/** "Almost there": the achievement the user is closest to, to give the next session a target. */
export default function NextAchievementCard({ achievements }: { achievements: Achievement[] }) {
  const colors = useThemeColors();
  const router = useRouter();
  const next = closest(achievements);
  if (!next || !next.threshold) return null;

  const medal = medalColors(next.tier);
  const left = next.threshold - next.progress;

  return (
    <TouchableOpacity activeOpacity={0.75} onPress={() => router.push("/(app)/achievements")}
                      style={[styles.card, { backgroundColor: colors.background_blue_2 }]}>
      <AchievementBadge icon={next.icon} tier={next.tier} unlocked={false} size={54}/>
      <View style={{ flex: 1, gap: 6 }}>
        <View style={styles.row}>
          <ThemedText type="small" style={[styles.kicker, { color: medal.main }]}>ALMOST THERE</ThemedText>
          <View style={styles.row}>
            <Ionicons name="star" size={12} color="#F2C94C"/>
            <ThemedText type="small" colorKey="text_secondary">+{next.xp} XP</ThemedText>
          </View>
        </View>
        <ThemedText type="defaultSemiBold" numberOfLines={1}>
          {next.title} <ThemedText type="small" colorKey="text_secondary">· {next.tierName}</ThemedText>
        </ThemedText>
        <ProgressLine value={next.progress} max={next.threshold} color={medal.main}/>
        <ThemedText type="small" colorKey="text_secondary">
          {left.toLocaleString()} {next.unit} to go · {next.description}
        </ThemedText>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 22 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 },
  kicker: { fontWeight: "800", letterSpacing: 1.5, fontSize: 11 },
});
