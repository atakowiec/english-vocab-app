import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import Confetti from "@/components/celebration/Confetti";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { usePreferences } from "@/context/PreferencesContext";
import { DAILY_GOAL_PREFERENCE_KEY, toDailyGoal } from "@/constants/dailyGoal";
import { haptics } from "@/utils/haptics";
import { sounds } from "@/utils/sounds";
import { useOverlayStore } from "@/hooks/store/overlayStore";

const CELEBRATED_PREFERENCE_KEY = "goal-celebrated-on";

type Celebration = {
  goal: boolean
  /** The new level, when the user levelled up. */
  level: number | null
  learnedToday: number
  streak: number
}

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

/**
 * Celebrates reaching the daily goal (once a day) and levelling up, with confetti. It watches the
 * progress data, so it fires wherever the user is when the data updates (usually the session recap).
 */
export default function CelebrationOverlay() {
  const { loaded, getPreference, setPreference } = usePreferences();
  const dataLoaded = useUserDataStore(data => data.loaded);
  const learnedToday = useUserDataStore(data => data.learningStats.learnedToday);
  const level = useUserDataStore(data => data.expData.level);
  const streak = useUserDataStore(data => data.streak);
  const dailyGoal = toDailyGoal(getPreference(DAILY_GOAL_PREFERENCE_KEY));
  const celebratedOn = getPreference<string | null>(CELEBRATED_PREFERENCE_KEY, null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const setCelebrating = useOverlayStore(store => store.setCelebrating);

  useEffect(() => {
    setCelebrating(!!celebration);
  }, [celebration, setCelebrating]);
  // Values from the previous update; celebrate only a change seen while the app is open.
  const previous = useRef<{ learnedToday: number; level: number } | null>(null);

  useEffect(() => {
    if (!loaded || !dataLoaded) return;
    const before = previous.current;
    previous.current = { learnedToday, level };
    if (!before) return;

    const goal = before.learnedToday < dailyGoal && learnedToday >= dailyGoal && celebratedOn !== todayKey();
    const levelUp = before.level > 0 && level > before.level;
    if (!goal && !levelUp) return;

    if (goal) setPreference(CELEBRATED_PREFERENCE_KEY, todayKey());
    haptics.success();
    sounds.levelUp();
    setCelebration({ goal, level: levelUp ? level : null, learnedToday, streak });
  }, [loaded, dataLoaded, learnedToday, level, dailyGoal, celebratedOn, streak, setPreference]);

  if (!celebration) return null;

  return (
    <Modal transparent animationType="fade" visible statusBarTranslucent onRequestClose={() => setCelebration(null)}>
      <Pressable style={styles.backdrop} onPress={() => setCelebration(null)}>
        <Confetti/>
        <CelebrationCard celebration={celebration} onClose={() => setCelebration(null)}/>
      </Pressable>
    </Modal>
  );
}

function CelebrationCard({ celebration, onClose }: { celebration: Celebration; onClose: () => void }) {
  const colors = useThemeColors();
  const scale = useSharedValue(0.6);
  const iconScale = useSharedValue(0);

  useEffect(() => {
    scale.value = withSpring(1, { damping: 12, stiffness: 160 });
    iconScale.value = withDelay(150, withSequence(withSpring(1.2, { damping: 6 }), withTiming(1, { duration: 200 })));
  }, [scale, iconScale]);

  const cardStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: iconScale.value }] }));

  const { goal, level, learnedToday, streak } = celebration;
  const title = goal ? "Daily goal reached!" : `Level ${level}!`;
  const details = [
    goal ? `${learnedToday} words today` : null,
    goal && streak > 0 ? `🔥 ${streak}-day streak` : null,
    goal && level ? `level ${level} reached` : null,
  ].filter(Boolean).join("  ·  ");
  const subtitle = goal ? details : "You levelled up. Keep learning to reach the next one.";

  return (
    // Taps on the card should not close it through the backdrop.
    <Pressable onPress={() => undefined}>
      <Animated.View style={[styles.card, { backgroundColor: colors.background_blue_2 }, cardStyle]}>
        <Animated.View style={[styles.iconCircle, { backgroundColor: colors.background_blue_3 }, iconStyle]}>
          <Ionicons name={goal ? "trophy" : "star"} size={44} color="#F2C94C"/>
        </Animated.View>
        <View style={{ alignItems: "center", gap: 6 }}>
          <ThemedText type="subtitle" style={{ fontSize: 24 }}>{title}</ThemedText>
          <ThemedText colorKey="text_secondary" style={{ textAlign: "center" }}>{subtitle}</ThemedText>
        </View>
        <ThemedButton onPress={onClose} style={styles.button}>
          <ThemedText colorKey="background_blue_1" style={{ fontWeight: "600" }}>Awesome!</ThemedText>
        </ThemedButton>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(3, 21, 37, 0.75)",
    alignItems: "center",
    justifyContent: "center",
    padding: 30,
  },
  card: {
    width: 300,
    maxWidth: "100%",
    borderRadius: 28,
    padding: 26,
    alignItems: "center",
    gap: 18,
  },
  iconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  button: {
    alignSelf: "stretch",
    alignItems: "center",
  },
});
