import { ReactNode, useId, useState } from "react";
import { StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";

type Props = {
  /** Top-left color of the diagonal gradient. */
  from: string
  /** Bottom-right color; also the card's base color while the gradient is measured. */
  to: string
  /** Color of the soft glow in the top-right corner. */
  glow: string
  style?: StyleProp<ViewStyle>
  children: ReactNode
}

/**
 * A rounded card on a diagonal gradient with a soft glow. The gradient is drawn at the card's
 * measured size (percentage sizes on a root Svg are unreliable on Android), and only the card
 * clips the corners, so there is a single clean edge.
 */
export default function GradientCard({ from, to, glow, style, children }: Props) {
  const gradientId = useId().replace(/:/g, "");
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  return (
    <View style={[styles.card, { backgroundColor: to }, style]}
          onLayout={event => {
            const { width, height } = event.nativeEvent.layout;
            setSize(current => current?.width === width && current.height === height ? current : { width, height });
          }}>
      {size && (
        <Svg style={StyleSheet.absoluteFill} width={size.width} height={size.height} pointerEvents="none">
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={from}/>
              <Stop offset="1" stopColor={to}/>
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={size.width} height={size.height} fill={`url(#${gradientId})`}/>
          <Circle cx={size.width * 0.92} cy={size.height * 0.06} r={90} fill={glow} opacity={0.12}/>
          <Circle cx={size.width * 0.04} cy={size.height} r={60} fill={glow} opacity={0.06}/>
        </Svg>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 26, overflow: "hidden" },
});
