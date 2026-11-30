import { StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import AnimatedModal from "@/components/ui/AnimatedModal";
import { ThemedText } from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import AchievementBadge from "@/components/achievements/AchievementBadge";
import ProgressLine from "@/components/achievements/ProgressLine";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { Achievement, medalColors } from "@/constants/achievements";

/** A dialog with one achievement: medal, what it takes, progress or when it was unlocked. */
export default function AchievementDetail({ achievement, onClose }: { achievement: Achievement | null; onClose: () => void }) {
  const colors = useThemeColors();

  return (
    <AnimatedModal visible={!!achievement} onClose={onClose}>
      {achievement && (
        <View style={[styles.card, { backgroundColor: colors.background_blue_2 }]}>
          <AchievementBadge icon={achievement.icon} tier={achievement.tier} unlocked={achievement.unlocked}
                            secret={achievement.secret} size={104}/>
          <View style={[styles.pill, { backgroundColor: colors.background_blue_3 }]}>
            <ThemedText type="small" style={{ color: medalColors(achievement.tier).main, fontWeight: "700" }}>
              {achievement.tierName ? `${achievement.trackName} · ${achievement.tierName}` : "Special"}
            </ThemedText>
          </View>
          <ThemedText type="subtitle" style={{ textAlign: "center" }}>{achievement.title}</ThemedText>
          <ThemedText colorKey="text_secondary" style={{ textAlign: "center" }}>{achievement.description}</ThemedText>

          {!achievement.unlocked && achievement.threshold ? (
            <View style={{ alignSelf: "stretch", gap: 6 }}>
              <ProgressLine value={achievement.progress} max={achievement.threshold} color={medalColors(achievement.tier).main}/>
              <ThemedText type="small" colorKey="text_secondary" style={{ textAlign: "center" }}>
                {achievement.progress.toLocaleString()} / {achievement.threshold.toLocaleString()} {achievement.unit}
              </ThemedText>
            </View>
          ) : null}

          <View style={styles.meta}>
            <View style={styles.metaItem}>
              <Ionicons name="star" size={14} color="#F2C94C"/>
              <ThemedText type="small" style={{ fontWeight: "700" }}>+{achievement.xp} XP</ThemedText>
            </View>
            {achievement.unlocked && achievement.unlockedAt ? (
              <ThemedText type="small" colorKey="text_secondary">
                Unlocked {new Date(achievement.unlockedAt as string).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
              </ThemedText>
            ) : null}
          </View>

          <ThemedButton onPress={onClose} size="medium" style={styles.button}>
            <ThemedText colorKey="background_blue_1" style={{ fontWeight: "600" }}>Close</ThemedText>
          </ThemedButton>
        </View>
      )}
    </AnimatedModal>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 28, padding: 24, alignItems: "center", gap: 12 },
  pill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  meta: { flexDirection: "row", alignItems: "center", gap: 14 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  button: { alignSelf: "stretch", alignItems: "center", marginTop: 6 },
});
