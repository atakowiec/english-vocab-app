import { StyleSheet, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import AchievementBadge from "@/components/achievements/AchievementBadge";
import ProgressLine from "@/components/achievements/ProgressLine";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { useAchievements } from "@/hooks/useAchievements";
import { medalColors } from "@/constants/achievements";

const SHOWN = 5;

/** Profile entry to the achievements: count, overall progress and the latest medals. */
export default function AchievementsCard() {
  const colors = useThemeColors();
  const router = useRouter();
  const { data } = useAchievements();

  const latest = (data?.achievements ?? [])
    .filter(item => item.unlocked)
    .sort((a, b) => new Date(b.unlockedAt as string).getTime() - new Date(a.unlockedAt as string).getTime())
    .slice(0, SHOWN);

  return (
    <TouchableOpacity activeOpacity={0.7} onPress={() => router.push("/(app)/achievements")}
                      style={[styles.card, { backgroundColor: colors.background_blue_2 }]}>
      <View style={styles.header}>
        <Ionicons name="ribbon" size={20} color={medalColors(3).main}/>
        <ThemedText type="defaultSemiBold" style={{ flex: 1 }}>Achievements</ThemedText>
        {data && <ThemedText type="small" colorKey="text_secondary">{data.unlocked}/{data.total}</ThemedText>}
        <Ionicons name="chevron-forward" size={18} color={colors.text_secondary}/>
      </View>
      {data && <ProgressLine value={data.unlocked} max={data.total} color={medalColors(3).main} height={5}/>}
      {latest.length ? (
        <View style={styles.badges}>
          {latest.map(item => (
            <AchievementBadge key={item.id} icon={item.icon} tier={item.tier} unlocked size={44}/>
          ))}
        </View>
      ) : (
        <ThemedText type="small" colorKey="text_secondary">
          Your first medal is only a few answers away. Tap to see what you can unlock.
        </ThemedText>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 20, padding: 16, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  badges: { flexDirection: "row", gap: 10 },
});
