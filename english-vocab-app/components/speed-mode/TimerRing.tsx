import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import Animated, {
  cancelAnimation,
  Easing,
  interpolateColor,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming
} from "react-native-reanimated";
import { ThemedText } from "@/components/theme/ThemedText";
import { useThemeColors } from "@/hooks/theme/useThemeColor";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const WARNING = "#FF9408";

type Props = {
  seconds: number
  size?: number
}

/**
 * A ring that keeps draining over `seconds`, like the answer timer in the game, going from blue
 * to orange to red. Shows the time per answer in the middle.
 */
export default function TimerRing({ seconds, size = 168 }: Props) {
  const colors = useThemeColors();
  const stroke = 12;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const left = useSharedValue(1);

  useEffect(() => {
    left.value = 1;
    left.value = withRepeat(
      withSequence(
        withTiming(0, { duration: seconds * 1000, easing: Easing.linear }),
        // Pause empty for a moment, then refill.
        withTiming(0, { duration: 400 }),
        withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic) }),
      ),
      -1,
    );
    return () => cancelAnimation(left);
  }, [seconds, left]);

  const accent = colors.accent_blue;
  const danger = colors.red;
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - left.value),
    stroke: interpolateColor(left.value, [0, 0.3, 0.6], [danger, WARNING, accent]),
  }));

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={colors.background_blue_2} strokeWidth={stroke} fill="none"/>
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          animatedProps={animatedProps}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={styles.label} pointerEvents="none">
        <ThemedText style={styles.seconds}>{seconds}s</ThemedText>
        <ThemedText type="small" colorKey="text_secondary">per word</ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  seconds: {
    fontSize: 40,
    lineHeight: 46,
    fontWeight: "bold",
  },
});
