import { StyleSheet, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { ANSWER_TIME, BestStreaks, DIFFICULTIES, Difficulty, DIFFICULTY_INFO } from "@/constants/speedMode";
import { haptics } from "@/utils/haptics";

type Props = {
  difficulty: Difficulty
  setDifficulty: (difficulty: Difficulty) => void
  bestStreaks: BestStreaks
}

const ICONS: Record<Difficulty, keyof typeof Ionicons.glyphMap> = {
  easy: "leaf-outline",
  medium: "flash-outline",
  hard: "flame-outline",
};

/** One card per difficulty: time per answer and the best streak on it. */
export const DifficultySelector = ({ difficulty, setDifficulty, bestStreaks }: Props) => {
  const colors = useThemeColors();

  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {DIFFICULTIES.map(option => {
        const selected = option === difficulty;
        const best = bestStreaks[option];
        return (
          <TouchableOpacity key={option} activeOpacity={0.8} accessibilityRole="radio" accessibilityState={{ selected }}
                            onPress={() => {
                              haptics.selection();
                              setDifficulty(option);
                            }}
                            style={[styles.card, { backgroundColor: selected ? colors.accent_blue : colors.background_blue_2 }]}>
            <Ionicons name={ICONS[option]} size={22} color={selected ? colors.background_blue_1 : colors.accent_blue}/>
            <ThemedText type="defaultSemiBold" colorKey={selected ? "background_blue_1" : "text_primary"}>
              {DIFFICULTY_INFO[option].label}
            </ThemedText>
            <ThemedText type="small" colorKey={selected ? "background_blue_2" : "text_secondary"}>
              {ANSWER_TIME[option]}s per word
            </ThemedText>
            <View style={[styles.best, { backgroundColor: selected ? "rgba(3, 21, 37, 0.15)" : colors.background_blue_3 }]}>
              <Ionicons name="trophy" size={11} color={selected ? colors.background_blue_1 : "#F2C94C"}/>
              <ThemedText type="small" colorKey={selected ? "background_blue_1" : "text_secondary"} style={styles.bestText}>
                {best === undefined ? "–" : `${best} in a row`}
              </ThemedText>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 10,
  },
  card: {
    flex: 1,
    alignItems: "center",
    gap: 3,
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderRadius: 20,
  },
  best: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  bestText: {
    fontSize: 12,
    fontWeight: "600",
  },
});
