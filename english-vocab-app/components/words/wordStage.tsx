import { StyleSheet, View } from "react-native";
import { ThemeColors } from "@/constants/Colors";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { daysFromToday, inDaysLabel } from "@/utils/dates";

/** Stage 4: all three reviews passed. */
export const MASTERED_STAGE = 4;
export const GOLD = "#F2C94C";

export function stageColor(stage: number, colors: ThemeColors): string {
  if (stage >= MASTERED_STAGE) return GOLD;
  if (stage > 0) return colors.accent_blue;
  return colors.green;
}

export function stageName(stage: number): string {
  if (stage >= MASTERED_STAGE) return "Mastered";
  if (stage > 0) return "In review";
  return "Learning";
}

/** Short status for a list row: "due today", "in 5 days", "mastered", "learning". */
export function stageStatus(stage: number, nextReviewAt: unknown): string {
  if (stage >= MASTERED_STAGE) return "mastered";
  if (stage > 0 && nextReviewAt) {
    return daysFromToday(nextReviewAt as string) <= 0 ? "due today" : inDaysLabel(nextReviewAt as string);
  }
  return "learning";
}

/** Four dots: learned, then the three reviews; filled up to the word's stage. */
export function StageDots({ stage }: { stage: number }) {
  const colors = useThemeColors();
  const color = stageColor(stage, colors);
  return (
    <View style={styles.dots} accessibilityLabel={`${stageName(stage)}, stage ${stage} of ${MASTERED_STAGE}`}>
      {Array.from({ length: MASTERED_STAGE }, (_, index) => (
        <View key={index} style={[styles.dot, { backgroundColor: index < stage ? color : colors.background_blue_3 }]}/>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: "row", gap: 3 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
