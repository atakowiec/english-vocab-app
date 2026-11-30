import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming
} from "react-native-reanimated";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation } from "@apollo/client/react";
import AnimatedModal from "@/components/ui/AnimatedModal";
import Confetti from "@/components/celebration/Confetti";
import AchievementBadge from "@/components/achievements/AchievementBadge";
import { ThemedText } from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { useOverlayStore } from "@/hooks/store/overlayStore";
import { MarkAchievementsSeenDocument } from "@/graphql/gql-generated";
import { Achievement, medalColors } from "@/constants/achievements";
import { haptics } from "@/utils/haptics";
import { sounds } from "@/utils/sounds";

/** More than this at once (e.g. the first check of an existing account) are shown as one summary. */
const SUMMARY_FROM = 4;
const START_DELAY_MS = 700;

/**
 * Celebrates achievements the server reports as new: one by one with a spinning medal, or as a
 * summary when many come at once. Then tells the server they were seen.
 */
export default function AchievementUnlockOverlay() {
  const newAchievements = useUserDataStore(data => data.newAchievements);
  const setUserData = useUserDataStore(data => data.set);
  const celebrating = useOverlayStore(store => store.celebrating);
  const [queue, setQueue] = useState<Achievement[] | null>(null);
  const [index, setIndex] = useState(0);
  const [markSeen] = useMutation(MarkAchievementsSeenDocument);

  // Take the new ones when nothing else is celebrating. A moment later, because a daily goal
  // celebration can come with the same data update and only flags itself after rendering.
  useEffect(() => {
    if (queue || celebrating || !newAchievements.length) return;
    const timeout = setTimeout(() => {
      if (useOverlayStore.getState().celebrating) return;
      setQueue(newAchievements);
      setIndex(0);
    }, START_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [queue, celebrating, newAchievements]);

  const summary = !!queue && queue.length >= SUMMARY_FROM;
  const current = queue && !summary ? queue[index] : null;

  function finish() {
    const ids = queue?.map(item => item.id) ?? [];
    setQueue(null);
    setUserData({ newAchievements: [] });
    // If this fails (offline), they're simply celebrated again next time.
    markSeen({ variables: { ids } }).catch(error => console.warn("Could not mark achievements as seen:", error));
  }

  function next() {
    if (queue && !summary && index < queue.length - 1) setIndex(index + 1);
    else finish();
  }

  return (
    <AnimatedModal visible={!!queue} onClose={finish} closeOnBackdrop={false} backdropOpacity={0.8}>
      {queue && (
        summary
          ? <SummaryCard achievements={queue} onDone={finish}/>
          : current && (
            <UnlockCard key={current.id} achievement={current} position={index + 1} count={queue.length} onNext={next}/>
          )
      )}
    </AnimatedModal>
  );
}

function UnlockCard({ achievement, position, count, onNext }: {
  achievement: Achievement
  position: number
  count: number
  onNext: () => void
}) {
  const colors = useThemeColors();
  const medal = medalColors(achievement.tier);
  const pop = useSharedValue(0);
  const spin = useSharedValue(0);
  const glow = useSharedValue(0);

  useEffect(() => {
    haptics.success();
    sounds.medal();
    pop.value = withSequence(withSpring(1.15, { damping: 8, stiffness: 140 }), withSpring(1, { damping: 12 }));
    spin.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) });
    glow.value = withDelay(300, withRepeat(withSequence(withTiming(1, { duration: 1100 }), withTiming(0.4, { duration: 1100 })), -1));
  }, [pop, spin, glow]);

  const badgeStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 600 }, { scale: pop.value }, { rotateY: `${(1 - spin.value) * 360}deg` }],
  }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value * 0.45, transform: [{ scale: 0.9 + glow.value * 0.25 }] }));

  return (
    <View style={[styles.card, { backgroundColor: colors.background_blue_2 }]}>
      <Confetti/>
      <ThemedText type="small" style={[styles.kicker, { color: medal.main }]}>
        {achievement.tierName ? "ACHIEVEMENT UNLOCKED" : "SPECIAL ACHIEVEMENT"}
      </ThemedText>
      <View style={styles.badgeArea}>
        <Animated.View style={[styles.glow, { backgroundColor: medal.main }, glowStyle]}/>
        <Animated.View style={badgeStyle}>
          <AchievementBadge icon={achievement.icon} tier={achievement.tier} unlocked size={128}/>
        </Animated.View>
      </View>
      <ThemedText type="title" style={styles.title}>{achievement.title}</ThemedText>
      {achievement.tierName && (
        <ThemedText type="small" style={{ color: medal.main, fontWeight: "700" }}>
          {achievement.trackName} · {achievement.tierName}
        </ThemedText>
      )}
      <ThemedText colorKey="text_secondary" style={{ textAlign: "center" }}>{achievement.description}</ThemedText>
      <View style={[styles.xp, { backgroundColor: colors.background_blue_3 }]}>
        <Ionicons name="star" size={16} color="#F2C94C"/>
        <ThemedText type="defaultSemiBold">+{achievement.xp} XP</ThemedText>
      </View>
      <ThemedButton onPress={onNext} style={styles.button}>
        <ThemedText colorKey="background_blue_1" style={{ fontWeight: "700" }}>
          {position < count ? `Next (${position}/${count})` : "Awesome!"}
        </ThemedText>
      </ThemedButton>
    </View>
  );
}

function SummaryCard({ achievements, onDone }: { achievements: Achievement[]; onDone: () => void }) {
  const colors = useThemeColors();
  const xp = achievements.reduce((sum, item) => sum + item.xp, 0);

  useEffect(() => {
    haptics.success();
    sounds.medal();
  }, []);

  return (
    <View style={[styles.card, { backgroundColor: colors.background_blue_2 }]}>
      <Confetti/>
      <ThemedText type="small" style={[styles.kicker, { color: medalColors(3).main }]}>WELCOME TO THE TROPHY ROOM</ThemedText>
      <ThemedText type="title" style={styles.title}>{achievements.length} achievements unlocked!</ThemedText>
      <View style={styles.grid}>
        {achievements.slice(0, 12).map(item => (
          <View key={item.id} style={styles.gridItem}>
            <AchievementBadge icon={item.icon} tier={item.tier} unlocked size={52}/>
            <ThemedText type="small" numberOfLines={1} style={styles.gridTitle}>{item.title}</ThemedText>
          </View>
        ))}
      </View>
      {achievements.length > 12 && (
        <ThemedText type="small" colorKey="text_secondary">and {achievements.length - 12} more…</ThemedText>
      )}
      <View style={[styles.xp, { backgroundColor: colors.background_blue_3 }]}>
        <Ionicons name="star" size={16} color="#F2C94C"/>
        <ThemedText type="defaultSemiBold">+{xp} XP</ThemedText>
      </View>
      <ThemedButton onPress={onDone} style={styles.button}>
        <ThemedText colorKey="background_blue_1" style={{ fontWeight: "700" }}>Awesome!</ThemedText>
      </ThemedButton>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 28, padding: 24, alignItems: "center", gap: 12 },
  kicker: { letterSpacing: 2, fontWeight: "800", fontSize: 12 },
  badgeArea: { width: 170, height: 170, alignItems: "center", justifyContent: "center" },
  glow: { position: "absolute", width: 150, height: 150, borderRadius: 75 },
  title: { fontSize: 28, textAlign: "center" },
  xp: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14 },
  button: { alignSelf: "stretch", alignItems: "center", marginTop: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10, marginVertical: 4 },
  gridItem: { width: 72, alignItems: "center", gap: 4 },
  gridTitle: { fontSize: 11, textAlign: "center" },
});
