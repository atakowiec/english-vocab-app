import { StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { ActivityDay } from "@/hooks/useWeekActivity";
import { ICE } from "@/constants/streak";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

function key(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Monday to Sunday of this week: practised, covered by a freeze, missed, today and still to come. */
export default function WeekStrip({ days }: { days: Map<string, ActivityDay> }) {
  const colors = useThemeColors();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));

  const week = LETTERS.map((letter, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return { letter, date, info: days.get(key(date)) };
  });
  const practised = week.filter(day => day.info && !day.info.frozen).length;

  return (
    <View style={[styles.card, { backgroundColor: colors.background_blue_2 }]}>
      <View style={styles.header}>
        <ThemedText type="defaultSemiBold">This week</ThemedText>
        <ThemedText type="small" colorKey="text_secondary">{practised}/7 days</ThemedText>
      </View>
      <View style={styles.row}>
        {week.map(({ letter, date, info }, index) => {
          const isToday = date.getTime() === today.getTime();
          const future = date > today;
          const played = !!info && !info.frozen;
          const frozen = !!info?.frozen;
          return (
            <View key={index} style={styles.day}>
              <ThemedText type="small" style={{ color: isToday ? colors.accent_blue : colors.text_secondary, fontWeight: isToday ? "800" : "500" }}>
                {letter}
              </ThemedText>
              <View style={[
                styles.dot,
                { backgroundColor: colors.background_blue_3 },
                played && { backgroundColor: colors.accent_blue },
                frozen && { backgroundColor: "rgba(127, 211, 255, 0.2)", borderColor: ICE, borderWidth: 1.5 },
                isToday && !played && { borderColor: colors.accent_blue, borderWidth: 2, borderStyle: "dashed" },
                future && { opacity: 0.35 },
              ]}>
                {played && <Ionicons name="checkmark" size={18} color={colors.background_blue_1}/>}
                {frozen && <Ionicons name="snow" size={15} color={ICE}/>}
              </View>
              <ThemedText colorKey="text_secondary" style={styles.date}>{date.getDate()}</ThemedText>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, padding: 16, gap: 12 },
  header: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  row: { flexDirection: "row", justifyContent: "space-between" },
  day: { alignItems: "center", gap: 6 },
  dot: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  date: { fontSize: 11 },
});
