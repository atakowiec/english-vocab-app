import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring } from "react-native-reanimated";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedView } from "@/components/theme/ThemedView";
import { ThemedText } from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import Confetti from "@/components/celebration/Confetti";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { useSpeedModeData } from "@/context/SpeedModeContext";
import { DIFFICULTY_INFO } from "@/constants/speedMode";
import { HOME_ROUTE } from "@/constants/routes";
import { haptics } from "@/utils/haptics";
import { sounds } from "@/utils/sounds";

const GOLD = "#F2C94C";
const FLAME = "#FF9408";

function Tile({ icon, color, value, label }: { icon: keyof typeof Ionicons.glyphMap; color: string; value: string | number; label: string }) {
  const colors = useThemeColors();
  return (
    <View style={[styles.tile, { backgroundColor: colors.background_blue_2 }]}>
      <Ionicons name={icon} size={20} color={color}/>
      <ThemedText type="subtitle">{value}</ThemedText>
      <ThemedText type="small" colorKey="text_secondary">{label}</ThemedText>
    </View>
  );
}

/** End of an endless Speed Test run. */
export default function SpeedResults() {
  const colors = useThemeColors();
  const { score, bestRunStreak, newBest, difficulty, endedByConnection } = useSpeedModeData();
  const accuracy = score.total > 0 ? Math.round(score.correct / score.total * 100) : 0;
  const pop = useSharedValue(0.6);

  useEffect(() => {
    pop.value = withDelay(100, withSpring(1, { damping: 10, stiffness: 140 }));
    if (newBest) {
      haptics.success();
      sounds.levelUp();
    }
  }, [pop, newBest]);

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  return (
    <ThemedView style={styles.screen}>
      {newBest && <Confetti/>}
      <View style={styles.hero}>
        <Animated.View style={[styles.badge, { backgroundColor: colors.background_blue_2 }, popStyle]}>
          <Ionicons name={newBest ? "trophy" : "flash"} size={46} color={newBest ? GOLD : colors.accent_blue}/>
        </Animated.View>
        <ThemedText type="title">{newBest ? "New record!" : "Run over"}</ThemedText>
        <ThemedText colorKey="text_secondary" style={{ textAlign: "center" }}>
          {newBest
            ? `${bestRunStreak} in a row is your best on ${DIFFICULTY_INFO[difficulty].label}.`
            : `${score.correct} of ${score.total} right on ${DIFFICULTY_INFO[difficulty].label}.`}
        </ThemedText>
      </View>

      <View style={styles.tiles}>
        <Tile icon="checkmark-circle-outline" color={colors.green} value={score.correct} label="correct"/>
        <Tile icon="analytics-outline" color={colors.accent_blue} value={`${accuracy}%`} label="accuracy"/>
        <Tile icon="flame" color={FLAME} value={bestRunStreak} label="best streak"/>
      </View>

      {endedByConnection && (
        <View style={[styles.note, { backgroundColor: colors.background_blue_2 }]}>
          <Ionicons name="cloud-offline-outline" size={20} color={FLAME}/>
          <ThemedText colorKey="text_secondary" style={{ flex: 1 }}>
            The connection dropped, so the run ended here. Your answers are saved and sync automatically.
          </ThemedText>
        </View>
      )}

      <View style={styles.buttons}>
        <ThemedButton style={styles.button} onPress={() => router.replace("/(app)/modes/speed-mode-lobby")}>
          <Ionicons name="refresh" size={18} color={colors.background_blue_1}/>
          <ThemedText colorKey="background_blue_1" style={{ fontWeight: "600" }}>Play again</ThemedText>
        </ThemedButton>
        <ThemedButton type="secondary" style={styles.button} onPress={() => router.replace(HOME_ROUTE)}>
          <ThemedText>Back to home</ThemedText>
        </ThemedButton>
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 20, justifyContent: "center", gap: 28 },
  hero: { alignItems: "center", gap: 10 },
  badge: { width: 96, height: 96, borderRadius: 32, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  tiles: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, alignItems: "center", gap: 2, paddingVertical: 16, borderRadius: 20 },
  buttons: { gap: 10 },
  note: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 18 },
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
});
