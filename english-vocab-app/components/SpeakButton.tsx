import { useEffect, useState } from "react";
import { StyleProp, StyleSheet, TouchableOpacity, ViewStyle } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { speak, speakableWord } from "@/utils/speech";
import { haptics } from "@/utils/haptics";

type Props = {
  /** English text to read aloud. */
  text: string
  size?: "small" | "medium"
  /** Plain icon without the round background (for tight rows). */
  bare?: boolean
  /** Speak once as soon as the button appears (the "Auto-play" setting). */
  autoPlay?: boolean
  style?: StyleProp<ViewStyle>
}

const SIZES = { small: { box: 30, icon: 16 }, medium: { box: 40, icon: 20 } };

/** Speaker button that reads an English word or sentence aloud and pulses while speaking. */
export default function SpeakButton({ text, size = "medium", bare = false, autoPlay = false, style }: Props) {
  const colors = useThemeColors();
  const [speaking, setSpeaking] = useState(false);
  const pulse = useSharedValue(1);
  const { box, icon } = SIZES[size];

  function play() {
    void speak(speakableWord(text), { onStart: () => setSpeaking(true), onDone: () => setSpeaking(false) });
  }

  useEffect(() => {
    if (autoPlay) play();
    // Only when the button appears, not when the text changes later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (speaking) {
      pulse.value = withRepeat(withSequence(withTiming(1.15, { duration: 350 }), withTiming(1, { duration: 350 })), -1);
    } else {
      cancelAnimation(pulse);
      pulse.value = withTiming(1, { duration: 150 });
    }
  }, [speaking, pulse]);

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  return (
    <TouchableOpacity activeOpacity={0.6} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Pronounce ${text}`}
                      onPress={() => {
                        haptics.selection();
                        play();
                      }}
                      style={[
                        styles.button,
                        { width: box, height: box, borderRadius: box / 2.6 },
                        !bare && { backgroundColor: colors.background_blue_3 },
                        style,
                      ]}>
      <Animated.View style={animatedStyle}>
        <Ionicons name={speaking ? "volume-high" : "volume-medium-outline"} size={icon} color={colors.accent_blue}/>
      </Animated.View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: "center",
    justifyContent: "center",
  },
});
