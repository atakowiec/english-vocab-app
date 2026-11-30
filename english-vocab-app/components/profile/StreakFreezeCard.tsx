import { StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { FREEZE_EVERY_DAYS, ICE, MAX_STREAK_FREEZES } from "@/constants/streak";

/** The user's streak freezes as slots, and when the next one comes. */
export default function StreakFreezeCard() {
  const colors = useThemeColors();
  const freezes = useUserDataStore(data => data.streakFreezes);
  const streak = useUserDataStore(data => data.streak);
  const full = freezes >= MAX_STREAK_FREEZES;
  const nextAt = (Math.floor(streak / FREEZE_EVERY_DAYS) + 1) * FREEZE_EVERY_DAYS;

  return (
    <View style={[styles.card, { backgroundColor: colors.background_blue_2 }]}>
      <View style={styles.slots}>
        {Array.from({ length: MAX_STREAK_FREEZES }, (_, index) => {
          const owned = index < freezes;
          return (
            <View key={index} style={[styles.slot, {
              backgroundColor: owned ? "rgba(127, 211, 255, 0.15)" : colors.background_blue_3,
              borderColor: owned ? ICE : "transparent",
            }]}>
              <Ionicons name="snow" size={20} color={owned ? ICE : colors.text_secondary} style={!owned && { opacity: 0.4 }}/>
            </View>
          );
        })}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText type="defaultSemiBold">
          Streak freezes {freezes}/{MAX_STREAK_FREEZES}
        </ThemedText>
        <ThemedText type="small" colorKey="text_secondary">
          {full
            ? "Fully protected: a missed day won't break your streak."
            : `Each covers a missed day. Next one at a ${nextAt}-day streak.`}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 20 },
  slots: { flexDirection: "row", gap: 6 },
  slot: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1.5 },
});
