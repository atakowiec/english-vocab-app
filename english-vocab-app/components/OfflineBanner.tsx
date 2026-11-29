import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { useOnline } from "@/hooks/useOnline";
import { pendingAnswers, subscribePending } from "@/utils/answerOutbox";

/** Answers waiting to be sent, kept up to date. */
export function usePendingAnswers(): number {
  const [pending, setPending] = useState(pendingAnswers);
  useEffect(() => subscribePending(setPending), []);
  return pending;
}

/**
 * A small pill at the top while offline. (Not while online: answers wait a moment before each
 * batch is sent during normal play, so a "syncing" state would flicker all the time.)
 */
export default function OfflineBanner() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const pending = usePendingAnswers();

  const text = pending > 0 ? `Offline · ${pending} ${pending === 1 ? "answer" : "answers"} saved` : "You're offline";

  return (
    <View pointerEvents="none" style={[styles.wrapper, { top: insets.top + 6 }]}>
      {!online && (
        <Animated.View entering={FadeInUp.duration(250)} exiting={FadeOutUp.duration(200)}
                       style={[styles.pill, { backgroundColor: colors.background_blue_3 }]}
                       accessibilityLiveRegion="polite">
          <Ionicons name="cloud-offline-outline" size={15} color="#FF9408"/>
          <ThemedText type="small" style={{ fontWeight: "600" }}>{text}</ThemedText>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 1000,
    elevation: 1000,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
});
