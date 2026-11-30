import { useEffect, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import AnimatedRing from "@/components/home/AnimatedRing";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { usePreferences } from "@/context/PreferencesContext";
import { DAILY_GOAL_PREFERENCE_KEY, toDailyGoal } from "@/constants/dailyGoal";
import { ICE, localDayKey } from "@/constants/streak";
import { haptics } from "@/utils/haptics";

const FLAME = "#FF9408";

function hoursUntilMidnight(): number {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(1, Math.ceil((midnight.getTime() - now.getTime()) / 3_600_000));
}

/** The card for today: daily goal ring, streak, reviews due and the one thing to do next. */
export default function TodayHero() {
  const colors = useThemeColors();
  const router = useRouter();
  const { getPreference } = usePreferences();
  const goal = toDailyGoal(getPreference(DAILY_GOAL_PREFERENCE_KEY));
  const { loaded, streak, playedToday, streakFreezes, lastFrozenDay, learningStats, learningProgress } = useUserDataStore();

  const learned = learningStats.learnedToday;
  const due = learningProgress.dueToday;
  const goalReached = learned >= goal;
  const atRisk = loaded && streak > 0 && !playedToday;
  const evening = atRisk && new Date().getHours() >= 18;
  const savedByFreeze = atRisk && lastFrozenDay === localDayKey(-1);
  // The background is drawn at the card's measured size: percentage sizes on the root Svg are
  // unreliable (wrong for a frame, or on Android), which let the page show at the edges.
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  // The flame flickers while the streak is in danger in the evening.
  const flicker = useSharedValue(1);
  useEffect(() => {
    if (evening) {
      flicker.value = withRepeat(withSequence(withTiming(0.4, { duration: 650 }), withTiming(1, { duration: 650 })), -1);
    } else {
      cancelAnimation(flicker);
      flicker.value = 1;
    }
  }, [evening, flicker]);
  const flameStyle = useAnimatedStyle(() => ({ opacity: flicker.value }));

  const streakNote = !streak
    ? "Start one today"
    : atRisk
      ? evening ? `Ends in ${hoursUntilMidnight()}h` : savedByFreeze ? "Saved by a freeze" : "Play to keep it"
      : "Safe for today";

  const action = due > 0
    ? { label: `Review ${due} ${due === 1 ? "word" : "words"}`, icon: "repeat" as const }
    : !goalReached
      ? { label: learned > 0 ? "Keep learning" : "Learn new words", icon: "play" as const }
      : { label: "Goal done: learn more", icon: "rocket" as const };

  return (
    <View style={[styles.card, { backgroundColor: colors.background_blue_2 }]}
          onLayout={event => {
            const { width, height } = event.nativeEvent.layout;
            setSize(current => current?.width === width && current.height === height ? current : { width, height });
          }}>
      {size && (
        // The card's own borderRadius + overflow clip the corners; the drawing itself stays square,
        // so there is only one anti-aliased edge.
        <Svg style={StyleSheet.absoluteFill} width={size.width} height={size.height} pointerEvents="none">
          <Defs>
            <LinearGradient id="todayHero" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#17345C"/>
              <Stop offset="1" stopColor={colors.background_blue_2}/>
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={size.width} height={size.height} fill="url(#todayHero)"/>
          <Circle cx={size.width * 0.92} cy={size.height * 0.06} r={90} fill={colors.accent_blue} opacity={0.12}/>
          <Circle cx={size.width * 0.04} cy={size.height} r={60} fill={colors.accent_blue} opacity={0.06}/>
        </Svg>
      )}

      <View style={styles.top}>
        <AnimatedRing progress={learned / goal} size={124} strokeWidth={11}
                      color={goalReached ? colors.green : colors.accent_blue} trackColor="rgba(255,255,255,0.08)">
          {goalReached
            ? <Ionicons name="checkmark" size={46} color={colors.green}/>
            : (
              <View style={{ alignItems: "center" }}>
                <ThemedText style={styles.ringValue}>
                  {learned}<ThemedText colorKey="text_secondary" style={styles.ringGoal}>/{goal}</ThemedText>
                </ThemedText>
                <ThemedText type="small" colorKey="text_secondary">today</ThemedText>
              </View>
            )}
        </AnimatedRing>

        <View style={styles.stats}>
          <View style={styles.stat}>
            <Animated.View style={flameStyle}>
              <Ionicons name={atRisk ? "flame-outline" : "flame"} size={26} color={streak ? FLAME : colors.text_secondary}/>
            </Animated.View>
            <View style={{ flex: 1 }}>
              <View style={styles.inline}>
                <ThemedText type="subtitle">{streak}</ThemedText>
                <ThemedText colorKey="text_secondary">{streak === 1 ? "day" : "days"}</ThemedText>
                {streakFreezes > 0 && (
                  <View style={styles.inline}>
                    <Ionicons name="snow" size={13} color={ICE}/>
                    <ThemedText type="small" style={{ color: ICE, fontWeight: "700" }}>{streakFreezes}</ThemedText>
                  </View>
                )}
              </View>
              <ThemedText type="small" style={{ color: atRisk ? FLAME : colors.text_secondary }}>{streakNote}</ThemedText>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: "rgba(255,255,255,0.08)" }]}/>

          <View style={styles.stat}>
            <Ionicons name="repeat" size={24} color={due ? colors.accent_blue : colors.text_secondary}/>
            <View style={{ flex: 1 }}>
              <View style={styles.inline}>
                <ThemedText type="subtitle">{due}</ThemedText>
                <ThemedText colorKey="text_secondary">due</ThemedText>
              </View>
              <ThemedText type="small" colorKey="text_secondary">
                {due ? "Reviews waiting" : "All caught up"}
              </ThemedText>
            </View>
          </View>
        </View>
      </View>

      <TouchableOpacity activeOpacity={0.85}
                        onPress={() => {
                          haptics.light();
                          router.push("/(app)/modes/learning-mode-lobby");
                        }}
                        style={[styles.cta, { backgroundColor: colors.accent_blue }]}>
        <Ionicons name={action.icon} size={18} color={colors.background_blue_1}/>
        <ThemedText colorKey="background_blue_1" style={styles.ctaText}>{action.label}</ThemedText>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 26, padding: 18, gap: 18, overflow: "hidden" },
  top: { flexDirection: "row", alignItems: "center", gap: 18 },
  ringValue: { fontSize: 30, fontWeight: "800", lineHeight: 34 },
  ringGoal: { fontSize: 18, fontWeight: "600" },
  stats: { flex: 1, gap: 12 },
  stat: { flexDirection: "row", alignItems: "center", gap: 10 },
  inline: { flexDirection: "row", alignItems: "baseline", gap: 5 },
  divider: { height: 1 },
  cta: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 15, borderRadius: 18 },
  ctaText: { fontSize: 17, fontWeight: "700" },
});
