import { Fragment } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { ThemedText } from "@/components/theme/ThemedText";
import AchievementBadge from "@/components/achievements/AchievementBadge";
import ProgressLine from "@/components/achievements/ProgressLine";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { Achievement, medalColors, Track } from "@/constants/achievements";
import { haptics } from "@/utils/haptics";

/** One track: the current tier, progress toward the next one, and the path of all five medals. */
export default function TrackCard({ track, onSelect }: { track: Track; onSelect: (achievement: Achievement) => void }) {
  const colors = useThemeColors();
  const unlocked = track.tiers.filter(tier => tier.unlocked);
  const current = unlocked.at(-1);
  const next = track.tiers.find(tier => !tier.unlocked);
  const accent = medalColors(next?.tier ?? current?.tier).main;

  return (
    <View style={[styles.card, { backgroundColor: colors.background_blue_2 }]}>
      <View style={styles.header}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => onSelect(current ?? track.tiers[0])}>
          <AchievementBadge icon={track.tiers[0].icon} tier={current?.tier ?? 1} unlocked={!!current} size={54}/>
        </TouchableOpacity>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.titleRow}>
            <ThemedText type="defaultSemiBold">{track.name}</ThemedText>
            <ThemedText type="small" colorKey="text_secondary">{unlocked.length}/{track.tiers.length}</ThemedText>
          </View>
          <ThemedText type="small" style={{ color: current ? medalColors(current.tier).main : colors.text_secondary }}>
            {current ? `${current.title} · ${current.tierName}` : "Not started yet"}
          </ThemedText>
        </View>
      </View>

      {next && next.threshold ? (
        <View style={{ gap: 6 }}>
          <ProgressLine value={next.progress} max={next.threshold} color={accent}/>
          <View style={styles.titleRow}>
            <ThemedText type="small" colorKey="text_secondary">
              {next.progress.toLocaleString()} / {next.threshold.toLocaleString()} {next.unit}
            </ThemedText>
            <ThemedText type="small" colorKey="text_secondary">Next: {next.title}</ThemedText>
          </View>
        </View>
      ) : (
        <ThemedText type="small" style={{ color: medalColors(5).main, fontWeight: "600" }}>
          Every tier unlocked. Legendary! 💎
        </ThemedText>
      )}

      <View style={styles.path}>
        {track.tiers.map((tier, index) => (
          <Fragment key={tier.id}>
            {index > 0 && (
              <View style={[styles.link, {
                backgroundColor: tier.unlocked ? medalColors(tier.tier).main : colors.background_blue_3,
              }]}/>
            )}
            <TouchableOpacity activeOpacity={0.7} hitSlop={4} accessibilityLabel={`${tier.title}, ${tier.tierName}`}
                              onPress={() => {
                                haptics.selection();
                                onSelect(tier);
                              }}>
              <AchievementBadge icon={tier.icon} tier={tier.tier} unlocked={tier.unlocked} size={36}/>
            </TouchableOpacity>
          </Fragment>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 20, padding: 16, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 14 },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  path: { flexDirection: "row", alignItems: "center" },
  link: { flex: 1, height: 3, borderRadius: 2, marginHorizontal: 2 },
});
