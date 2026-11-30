import { useCallback, useMemo, useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, StyleSheet, TouchableOpacity, View } from "react-native";
import { useApolloClient } from "@apollo/client/react";
import { useFocusEffect } from "expo-router";
import { ThemedText } from "@/components/theme/ThemedText";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { ActivityCalendarDocument, ActivityCalendarQuery } from "@/graphql/gql-generated";
import { haptics } from "@/utils/haptics";
import { ICE } from "@/constants/streak";

const WEEKS = 53;
const CELL = 13;
const GAP = 3;
const WEEKDAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", ""];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Answers per day at which a cell gets the next shade. */
const LEVELS = [1, 10, 25, 50];
const OPACITY = [0.3, 0.5, 0.75, 1];

type Calendar = ActivityCalendarQuery["activityCalendar"]
type DayInfo = Calendar["days"][number]

/** "YYYY-MM-DD" of a local date. */
function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function level(answers: number): number {
  return LEVELS.filter(threshold => answers >= threshold).length;
}

function describe(date: Date, info: DayInfo | undefined): string {
  const label = date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  if (!info) return `${label} · no practice`;
  if (info.frozen) return `${label} · covered by a streak freeze`;
  return `${label} · ${info.answers} ${info.answers === 1 ? "answer" : "answers"}, ${info.correctAnswers} correct`;
}

/** A year of practice days, one column per week (Monday on top), newest on the right. */
export default function ActivityCalendar() {
  const colors = useThemeColors();
  const client = useApolloClient();
  const scroll = useRef<ScrollViewInstance>(null);
  const [calendar, setCalendar] = useState<Calendar | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    client.query({ query: ActivityCalendarDocument, variables: { days: WEEKS * 7 }, fetchPolicy: "network-only" })
      .then(result => {
        if (result.data) setCalendar(result.data.activityCalendar);
      })
      .catch(error => console.warn("Could not load the activity calendar:", error));
  }, [client]));

  // Columns of 7 days, Monday first, the last one being the current week.
  const { weeks, today } = useMemo(() => {
    const now = new Date();
    const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sinceMonday = (todayDate.getDay() + 6) % 7;
    const start = new Date(todayDate);
    start.setDate(todayDate.getDate() - sinceMonday - (WEEKS - 1) * 7);

    const columns: Date[][] = [];
    for (let week = 0; week < WEEKS; week++) {
      const column: Date[] = [];
      for (let day = 0; day < 7; day++) {
        const date = new Date(start);
        date.setDate(start.getDate() + week * 7 + day);
        column.push(date);
      }
      columns.push(column);
    }
    return { weeks: columns, today: dayKey(todayDate) };
  }, []);

  const byDay = useMemo(() => new Map((calendar?.days ?? []).map(info => [info.day, info])), [calendar]);
  const selectedDate = selected ? weeks.flat().find(date => dayKey(date) === selected) : null;
  const anyFrozen = (calendar?.days ?? []).some(info => info.frozen);

  return (
    <View style={[styles.box, { backgroundColor: colors.background_blue_2 }]}>
      <View style={styles.header}>
        <ThemedText type="defaultSemiBold">Activity</ThemedText>
        {calendar && (
          <ThemedText type="small" colorKey="text_secondary">
            {calendar.activeDays} {calendar.activeDays === 1 ? "day" : "days"} · best streak {calendar.longestStreak}
          </ThemedText>
        )}
      </View>

      <View style={styles.body}>
        <View style={styles.weekdays}>
          {WEEKDAY_LABELS.map((label, index) => (
            <ThemedText key={index} colorKey="text_secondary" style={styles.weekdayLabel}>{label}</ThemedText>
          ))}
        </View>
        <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false}
                    onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
          <View>
            <View style={styles.months}>
              {weeks.map((week, index) => {
                // Label the week in which a month starts.
                const first = week.find(date => date.getDate() === 1);
                return (
                  <View key={index} style={styles.monthCell}>
                    {first && index < WEEKS - 1 && (
                      <ThemedText colorKey="text_secondary" style={styles.monthLabel}>{MONTHS[first.getMonth()]}</ThemedText>
                    )}
                  </View>
                );
              })}
            </View>
            <View style={styles.grid}>
              {weeks.map((week, weekIndex) => (
                <View key={weekIndex} style={styles.column}>
                  {week.map(date => {
                    const key = dayKey(date);
                    if (key > today) return <View key={key} style={styles.cell}/>;
                    const info = byDay.get(key);
                    const shade = info && !info.frozen ? level(info.answers) : 0;
                    return (
                      <TouchableOpacity key={key} activeOpacity={0.7} hitSlop={2}
                                        accessibilityLabel={describe(date, info)}
                                        onPress={() => {
                                          haptics.selection();
                                          setSelected(current => current === key ? null : key);
                                        }}
                                        style={[
                                          styles.cell,
                                          { backgroundColor: shade ? colors.accent_blue : colors.background_blue_3 },
                                          shade > 0 && { opacity: OPACITY[shade - 1] },
                                          info?.frozen && styles.frozen,
                                          key === today && styles.today,
                                          key === selected && { borderColor: colors.text_primary, borderWidth: 1.5 },
                                        ]}/>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      </View>

      <View style={styles.footer}>
        <ThemedText type="small" colorKey="text_secondary" style={{ flex: 1 }} numberOfLines={1}>
          {selectedDate ? describe(selectedDate, byDay.get(selected!)) : "Tap a day for details"}
        </ThemedText>
        {anyFrozen && (
          <View style={styles.legend}>
            <View style={[styles.legendCell, styles.frozen]}/>
            <ThemedText colorKey="text_secondary" style={styles.legendText}>Frozen</ThemedText>
          </View>
        )}
        <View style={styles.legend}>
          <ThemedText colorKey="text_secondary" style={styles.legendText}>Less</ThemedText>
          <View style={[styles.legendCell, { backgroundColor: colors.background_blue_3 }]}/>
          {OPACITY.map(opacity => (
            <View key={opacity} style={[styles.legendCell, { backgroundColor: colors.accent_blue, opacity }]}/>
          ))}
          <ThemedText colorKey="text_secondary" style={styles.legendText}>More</ThemedText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 20, padding: 16, gap: 12 },
  header: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  body: { flexDirection: "row", gap: 6 },
  weekdays: { marginTop: 16, gap: GAP },
  weekdayLabel: { height: CELL, fontSize: 9, lineHeight: CELL },
  months: { flexDirection: "row", gap: GAP, height: 16 },
  monthCell: { width: CELL, overflow: "visible" },
  monthLabel: { fontSize: 9, width: 30, position: "absolute" },
  grid: { flexDirection: "row", gap: GAP },
  column: { gap: GAP },
  cell: { width: CELL, height: CELL, borderRadius: 3 },
  today: { borderWidth: 1.5, borderColor: "#FFFFFF80" },
  frozen: { backgroundColor: ICE, opacity: 0.6 },
  footer: { flexDirection: "row", alignItems: "center", gap: 10 },
  legend: { flexDirection: "row", alignItems: "center", gap: 3 },
  legendCell: { width: 10, height: 10, borderRadius: 2 },
  legendText: { fontSize: 10, marginHorizontal: 2 },
});
