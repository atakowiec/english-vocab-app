import { useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedView } from "@/components/theme/ThemedView";
import { ThemedText } from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import { ScreenHeader } from "@/components/settings/SettingsUI";
import CircleProgress from "@/components/index/CircleProgress";
import TrackCard from "@/components/achievements/TrackCard";
import AchievementBadge from "@/components/achievements/AchievementBadge";
import AchievementDetail from "@/components/achievements/AchievementDetail";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { useAchievements } from "@/hooks/useAchievements";
import { Achievement, groupAchievements, medalColors } from "@/constants/achievements";
import { haptics } from "@/utils/haptics";

export default function AchievementsScreen() {
  const colors = useThemeColors();
  const { data, error, reload } = useAchievements();
  const [selected, setSelected] = useState<Achievement | null>(null);
  const groups = useMemo(() => groupAchievements(data?.achievements ?? []), [data]);
  const percent = data ? Math.round(data.unlocked / data.total * 100) : 0;

  return (
    <ThemedView style={styles.screen}>
      <ScreenHeader title="Achievements"/>
      {!data ? (
        <View style={styles.center}>
          {error ? (
            <>
              <Ionicons name="cloud-offline-outline" size={40} color={colors.text_secondary}/>
              <ThemedText colorKey="text_secondary">Could not load your achievements.</ThemedText>
              <ThemedButton size="medium" onPress={reload}>Try again</ThemedButton>
            </>
          ) : <ActivityIndicator color={colors.accent_blue}/>}
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={[styles.summary, { backgroundColor: colors.background_blue_2 }]}>
            <View style={styles.ring}>
              <CircleProgress progress={percent} size={92} strokeWidth={9} backgroundColor={colors.background_blue_3}
                              color={medalColors(3).main}/>
              <View style={styles.ringLabel}>
                <ThemedText type="subtitle">{data.unlocked}</ThemedText>
                <ThemedText type="small" colorKey="text_secondary">of {data.total}</ThemedText>
              </View>
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <ThemedText type="defaultSemiBold">
                {data.unlocked === 0 ? "Your trophy shelf is empty… for now" : `${percent}% collected`}
              </ThemedText>
              <View style={styles.xp}>
                <Ionicons name="star" size={15} color="#F2C94C"/>
                <ThemedText type="small" colorKey="text_secondary">{data.xpEarned} XP earned from achievements</ThemedText>
              </View>
              <ThemedText type="small" colorKey="text_secondary">
                Bronze → Silver → Gold → Platinum → Diamond
              </ThemedText>
            </View>
          </View>

          <ThemedText type="small" colorKey="text_secondary" style={styles.section}>TRACKS</ThemedText>
          {groups.tracks.map(track => <TrackCard key={track.id} track={track} onSelect={setSelected}/>)}

          <ThemedText type="small" colorKey="text_secondary" style={styles.section}>SPECIAL</ThemedText>
          <View style={styles.specials}>
            {groups.specials.map(special => (
              <TouchableOpacity key={special.id} activeOpacity={0.7}
                                onPress={() => {
                                  haptics.selection();
                                  setSelected(special);
                                }}
                                style={[styles.special, { backgroundColor: colors.background_blue_2 }]}>
                <AchievementBadge icon={special.icon} tier={null} unlocked={special.unlocked} secret={special.secret} size={52}/>
                <ThemedText type="small" numberOfLines={2}
                            style={[styles.specialTitle, { color: special.unlocked ? colors.text_primary : colors.text_secondary }]}>
                  {special.title}
                </ThemedText>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      )}

      <AchievementDetail achievement={selected} onClose={() => setSelected(null)}/>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 10 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  content: { gap: 12, paddingTop: 6, paddingBottom: 40 },
  summary: { flexDirection: "row", alignItems: "center", gap: 18, padding: 18, borderRadius: 22 },
  ring: { width: 92, height: 92 },
  ringLabel: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  xp: { flexDirection: "row", alignItems: "center", gap: 6 },
  section: { marginLeft: 12, marginTop: 8, letterSpacing: 1, fontWeight: "600" },
  specials: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  special: { width: "31%", flexGrow: 1, alignItems: "center", gap: 8, paddingVertical: 14, paddingHorizontal: 6, borderRadius: 18 },
  specialTitle: { textAlign: "center", fontWeight: "600" },
});
