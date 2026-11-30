import { ReactNode } from "react";
import { Pressable, PressableProps, StyleProp, ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

type Props = Omit<PressableProps, "style" | "children"> & {
  style?: StyleProp<ViewStyle>
  children: ReactNode
  /** How far it shrinks while pressed. */
  scaleTo?: number
}

/** A pressable that sinks in a little while pressed and springs back. */
export default function PressableScale({ style, children, scaleTo = 0.97, onPressIn, onPressOut, ...rest }: Props) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable {...rest}
               onPressIn={event => {
                 scale.set(withSpring(scaleTo, { damping: 15, stiffness: 300 }));
                 onPressIn?.(event);
               }}
               onPressOut={event => {
                 scale.set(withSpring(1, { damping: 12, stiffness: 220 }));
                 onPressOut?.(event);
               }}>
      <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
    </Pressable>
  );
}
