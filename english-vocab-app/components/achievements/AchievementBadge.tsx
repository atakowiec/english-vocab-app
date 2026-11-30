import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { achievementIcon, medalColors } from "@/constants/achievements";

type Props = {
  icon: string
  /** 1–5 for track tiers, null for special achievements. */
  tier: number | null | undefined
  unlocked: boolean
  /** A hidden special achievement (shows a question mark). */
  secret?: boolean
  size?: number
}

/**
 * A medal: metallic gradient rim in the tier's colors around a dark disc with the icon.
 * Locked medals are muted, with a small lock.
 */
export default function AchievementBadge({ icon, tier, unlocked, secret = false, size = 56 }: Props) {
  const colors = useThemeColors();
  const gradientId = useId().replace(/:/g, "");
  const medal = medalColors(tier);
  const rim = size * 0.09;
  const center = size / 2;

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={medal.light}/>
            <Stop offset="0.5" stopColor={medal.main}/>
            <Stop offset="1" stopColor={medal.dark}/>
          </LinearGradient>
        </Defs>
        <Circle cx={center} cy={center} r={center} fill={unlocked ? `url(#${gradientId})` : colors.background_blue_3}/>
        <Circle cx={center} cy={center} r={center - rim} fill={colors.background_blue_1}/>
        {unlocked && (
          <Circle cx={center} cy={center} r={center - rim * 1.6} fill="none" stroke={medal.main} strokeOpacity={0.35}
                  strokeWidth={1}/>
        )}
      </Svg>
      <View style={styles.icon} pointerEvents="none">
        <Ionicons name={secret ? "help" : achievementIcon(icon)} size={size * 0.42}
                  color={unlocked ? medal.main : colors.text_secondary} style={!unlocked && { opacity: 0.45 }}/>
      </View>
      {!unlocked && !secret && (
        <View style={[styles.lock, {
          width: size * 0.36,
          height: size * 0.36,
          borderRadius: size * 0.18,
          backgroundColor: colors.background_blue_2,
        }]}>
          <Ionicons name="lock-closed" size={size * 0.18} color={colors.text_secondary}/>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  lock: { position: "absolute", right: -2, bottom: -2, alignItems: "center", justifyContent: "center" },
});
