import React, { useEffect } from "react"
import Svg, { Path } from "react-native-svg"
import Animated, { Easing, runOnJS, useAnimatedProps, useSharedValue, withTiming, } from "react-native-reanimated"
import { useThemeColors } from "@/hooks/theme/useThemeColor"
import { StyleProp, ViewStyle } from "react-native"

type RectProgressProps = {
  width?: number
  height?: number
  strokeWidth?: number
  targetProgress: number // 0 - 1
  style?: StyleProp<ViewStyle>
  duration?: number
  running?: boolean
  callback?: () => void
}

const AnimatedPath = Animated.createAnimatedComponent(Path)

export default function RectProgressBar({
                                          width = 200,
                                          height = 200,
                                          targetProgress,
                                          style,
                                          duration = 5000,
                                          running = true,
                                          callback
                                        }: RectProgressProps) {
  const colors = useThemeColors()
  const color = running ? colors.accent_blue : colors.text_secondary
  const backgroundColor = colors.background_blue_3
  const strokeWidth = 15;

  const r = 30

  // The stroke is centred on the path, so the path runs half a stroke inside every edge.
  const half = strokeWidth / 2
  const left = half
  const top = half
  const right = width - half
  const bottom = height - half

  // Clockwise from the middle of the top edge.
  const path = `
    M ${width / 2},${top}
    H ${right - r}
    A ${r},${r} 0 0 1 ${right},${top + r}
    V ${bottom - r}
    A ${r},${r} 0 0 1 ${right - r},${bottom}
    H ${left + r}
    A ${r},${r} 0 0 1 ${left},${bottom - r}
    V ${top + r}
    A ${r},${r} 0 0 1 ${left + r},${top}
    Z
  `

  // Four straight sides (each shortened by two corner radii) plus four quarter circles.
  const perimeter = 2 * (right - left - 2 * r) + 2 * (bottom - top - 2 * r) + 2 * Math.PI * r

  // Reanimated shared value
  const animatedProgress = useSharedValue(1)

  useEffect(() => {
    if (running) {
      animatedProgress.value = withTiming(
        targetProgress,
        {
          duration,
          easing: Easing.linear,
        },
        (isFinished) => {
          if (isFinished && callback) {
            // ⚡ This runs on the UI thread!
            // If you need to call JS (like setState), wrap it:
            runOnJS(callback)?.();
          }
        }
      )
    } else {
      // stop immediately at current progress
      // noinspection SillyAssignmentJS
      animatedProgress.value = animatedProgress.value;
    }
  }, [targetProgress, duration, running])

  // Animated strokeDasharray
  const animatedProps = useAnimatedProps(() => {
    const dash = perimeter * animatedProgress.value
    return {
      strokeDasharray: `${dash},${perimeter}`,
    }
  })

  return (
    <Svg width={width} height={height} style={style}>
      {/* Background path */}
      <Path
        d={path}
        stroke={backgroundColor}
        strokeWidth={strokeWidth}
        fill="none"
      />
      {/* Animated progress path */}
      <AnimatedPath
        d={path}
        stroke={color}
        strokeWidth={strokeWidth}
        fill="none"
        strokeLinecap="round"
        animatedProps={animatedProps}
      />
    </Svg>
  )
}
