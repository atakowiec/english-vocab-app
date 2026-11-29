import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";

const COLORS = ["#5B8CFF", "#17bb00", "#F2C94C", "#FF9408", "#FFFFFF", "#9db8ff"];
const PIECES = 42;

type Piece = {
  x: number
  drift: number
  size: number
  color: string
  delay: number
  duration: number
  spin: number
  round: boolean
}

function makePieces(width: number): Piece[] {
  return Array.from({ length: PIECES }, (_, index) => ({
    x: Math.random() * width,
    drift: (Math.random() - 0.5) * 140,
    size: 6 + Math.random() * 6,
    color: COLORS[index % COLORS.length],
    delay: Math.random() * 350,
    duration: 2200 + Math.random() * 1400,
    spin: (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540),
    round: Math.random() < 0.3,
  }));
}

function ConfettiPiece({ piece, height }: { piece: Piece; height: number }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(piece.delay, withTiming(1, { duration: piece.duration, easing: Easing.out(Easing.quad) }));
  }, [piece, progress]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value < 0.8 ? 1 : (1 - progress.value) * 5,
    transform: [
      { translateX: piece.x + piece.drift * progress.value },
      { translateY: -30 + (height + 60) * progress.value },
      { rotate: `${piece.spin * progress.value}deg` },
      { rotateX: `${piece.spin * 0.7 * progress.value}deg` },
    ],
  }));

  return (
    <Animated.View style={[styles.piece, style, {
      width: piece.size,
      height: piece.round ? piece.size : piece.size * 1.8,
      borderRadius: piece.round ? piece.size / 2 : 2,
      backgroundColor: piece.color,
    }]}/>
  );
}

/** One burst of falling confetti over the whole screen; plays once when mounted. */
export default function Confetti() {
  const { width, height } = useWindowDimensions();
  const [pieces] = useState(() => makePieces(width));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((piece, index) => <ConfettiPiece key={index} piece={piece} height={height}/>)}
    </View>
  );
}

const styles = StyleSheet.create({
  piece: {
    position: "absolute",
    top: 0,
    left: 0,
  },
});
