import { StyleSheet, View } from "react-native";
import { useThemeColors } from "@/hooks/theme/useThemeColor";

/** A thin rounded progress bar. */
export default function ProgressLine({ value, max, color, height = 6 }: { value: number; max: number; color: string; height?: number }) {
  const colors = useThemeColors();
  const percent = max > 0 ? Math.min(100, Math.max(0, value / max * 100)) : 0;
  return (
    <View style={[styles.track, { height, borderRadius: height / 2, backgroundColor: colors.background_blue_3 }]}>
      <View style={{ width: `${percent}%`, height: "100%", borderRadius: height / 2, backgroundColor: color }}/>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { overflow: "hidden", alignSelf: "stretch" },
});
