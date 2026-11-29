import SectionBox from "@/components/index/SectionBox";
import { ThemedText } from "@/components/theme/ThemedText";
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { useEffect, useState } from "react";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useUserDataStore } from "@/hooks/store/userDataStore";

const hasStreakTexts = [
  "Great start!",
  "You are on fire!",
  "Keep it up!",
  "Amazing!",
  "Incredible!",
  "Unstoppable!",
  "Legendary!",
  "Mythical!",
  "Godlike!",
  "Immortal!",
  "Eternal!",
  "Timeless!",
  "Infinite!",
  "Boundless!",
  "Limitless!",
  "Everlasting!",
  "Perpetual!",
  "Endless!",
  "Ceaseless!",
  "Unending!",
  "Unceasing!",
  "Relentless!",
  "Unwavering!",
  "Steadfast!",
  "Indomitable!",
  "Unyielding!",
  "Inexorable!",
  "Unbreakable!",
  "Unquenchable!",
]

const FLAME = "#FF9408";
/** From this hour the warning gets louder: a countdown and a flickering flame. */
const EVENING_HOUR = 18;

function hoursUntilMidnight(now: Date): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(1, Math.ceil((midnight.getTime() - now.getTime()) / 3_600_000));
}

/** The current time, refreshed every minute while `active`. */
function useNow(active: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    const interval = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(interval);
  }, [active]);
  return now;
}

export default function StreakSection() {
  const router = useRouter();
  const loaded = useUserDataStore(data => data.loaded)
  const streak = useUserDataStore(data => data.streak)
  const playedToday = useUserDataStore(data => data.playedToday)
  const hasStreak = streak > 0
  // Played yesterday but not yet today: the streak is lost at midnight.
  const atRisk = loaded && hasStreak && !playedToday
  const now = useNow(atRisk)
  const evening = atRisk && now.getHours() >= EVENING_HOUR

  const flicker = useSharedValue(1)
  useEffect(() => {
    if (evening) {
      flicker.value = withRepeat(withSequence(withTiming(0.45, { duration: 700 }), withTiming(1, { duration: 700 })), -1)
    } else {
      cancelAnimation(flicker)
      flicker.value = 1
    }
  }, [evening, flicker])
  const flameStyle = useAnimatedStyle(() => ({ opacity: flicker.value }))

  const subtitle = !hasStreak
    ? "Start today!"
    : atRisk
      ? evening ? `Ends in ${hoursUntilMidnight(now)}h!` : "Play to keep it!"
      : hasStreakTexts[Math.min(streak - 1, hasStreakTexts.length - 1)]

  const content = (
    <SectionBox style={atRisk && [styles.atRisk, { borderColor: evening ? FLAME : "rgba(255, 148, 8, 0.35)" }]}>
      <Animated.View style={flameStyle}>
        <Ionicons name={atRisk ? "flame-outline" : "flame"} size={34} color={hasStreak || !loaded ? FLAME : "#7a6a55"}/>
      </Animated.View>
      <View style={{ flex: 1 }}>
        <ThemedText type={"default"}>
          {hasStreak ? `${streak} day streak` : "No streak yet"}
        </ThemedText>
        <ThemedText type={"small"} colorKey={atRisk ? undefined : "text_secondary"} style={atRisk && { color: FLAME }}>
          {subtitle}
        </ThemedText>
      </View>
    </SectionBox>
  )

  if (!atRisk) return content

  return (
    <TouchableOpacity activeOpacity={0.6} style={{ flex: 1 }} accessibilityHint="Opens Learning Mode to keep your streak"
                      onPress={() => router.push("/(app)/modes/learning-mode-lobby")}>
      {content}
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  atRisk: {
    borderWidth: 1.5,
  },
})
