import { ReactNode, useEffect, useState } from "react";
import { Modal, Pressable, StyleProp, StyleSheet, useWindowDimensions, ViewStyle } from "react-native";
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";

type Props = {
  visible: boolean
  /** Backdrop tap, Android back button and (for sheets) swiping down. */
  onClose: () => void
  /** "center": a dialog that zooms in. "sheet": slides up from the bottom and can be swiped down. */
  variant?: "center" | "sheet"
  closeOnBackdrop?: boolean
  backdropOpacity?: number
  contentStyle?: StyleProp<ViewStyle>
  children: ReactNode
}

const IN_MS = 220;
const OUT_MS = 180;
/** Swiping a sheet down further than this (or flinging it) closes it. */
const SWIPE_CLOSE_DISTANCE = 120;
/**
 * Height of the strip at the top of a sheet (where its grab handle is) that can be dragged down.
 * Only that strip, so scrolling inside the sheet never closes it.
 */
const SHEET_DRAG_AREA = 36;

/**
 * Modal built on React Native's own Modal and Reanimated. It replaces react-native-modal, which
 * still calls InteractionManager (removed from React Native core) and crashes.
 * Stays mounted until the closing animation has finished.
 */
export default function AnimatedModal({
                                        visible,
                                        onClose,
                                        variant = "center",
                                        closeOnBackdrop = true,
                                        backdropOpacity = 0.6,
                                        contentStyle,
                                        children,
                                      }: Props) {
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const drag = useSharedValue(0);

  // Mount as soon as it should show; the effect below animates it in.
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      drag.value = 0;
      progress.value = variant === "sheet"
        ? withSpring(1, { damping: 20, stiffness: 200, overshootClamping: true })
        : withTiming(1, { duration: IN_MS, easing: Easing.out(Easing.cubic) });
    } else {
      progress.value = withTiming(0, { duration: OUT_MS, easing: Easing.in(Easing.cubic) }, finished => {
        if (finished) scheduleOnRN(setMounted, false);
      });
    }
  }, [visible, mounted, variant, progress, drag]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value * backdropOpacity }));
  const contentAnimatedStyle = useAnimatedStyle(() => variant === "sheet"
    ? { transform: [{ translateY: interpolate(progress.value, [0, 1], [height, 0]) + drag.value }] }
    : { opacity: progress.value, transform: [{ scale: interpolate(progress.value, [0, 1], [0.92, 1]) }] });

  const swipe = Gesture.Pan()
    .activeOffsetY(8)
    .failOffsetX([-20, 20])
    .onUpdate(event => {
      drag.set(Math.max(0, event.translationY));
    })
    .onEnd(event => {
      if (event.translationY > SWIPE_CLOSE_DISTANCE || event.velocityY > 900) {
        scheduleOnRN(onClose);
      } else {
        drag.set(withSpring(0, { damping: 20, stiffness: 220 }));
      }
    });

  if (!mounted) return null;

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={[styles.root, variant === "sheet" ? styles.sheetRoot : styles.centerRoot]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeOnBackdrop ? onClose : undefined}
                     accessibilityLabel={closeOnBackdrop ? "Close" : undefined}/>
        </Animated.View>
        <Animated.View style={[variant === "sheet" ? styles.sheet : styles.dialog, contentStyle, contentAnimatedStyle]}>
          {children}
          {variant === "sheet" && (
            <GestureDetector gesture={swipe}>
              <Animated.View style={styles.dragArea} accessibilityHint="Swipe down to close"/>
            </GestureDetector>
          )}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  centerRoot: { justifyContent: "center", padding: 20 },
  sheetRoot: { justifyContent: "flex-end" },
  backdrop: { backgroundColor: "#000" },
  dialog: { width: "100%", maxWidth: 480, alignSelf: "center" },
  sheet: { width: "100%" },
  dragArea: { position: "absolute", top: 0, left: 0, right: 0, height: SHEET_DRAG_AREA },
});
