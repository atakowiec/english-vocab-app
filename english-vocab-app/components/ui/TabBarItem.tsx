import type { ReactNode } from "react";
import { Animated, type LayoutChangeEvent, StyleSheet, TouchableOpacity, View } from "react-native";
import { Entypo } from "@expo/vector-icons";
import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useThemeColors } from "@/hooks/theme/useThemeColor";

type Props = {
  name: string;
  /** The tab is the current page (for accessibility; the look follows `activeAmount`). */
  focused: boolean;
  /** 0–1, how much this tab is the visible page right now (follows the pager while it slides). */
  activeAmount: Animated.AnimatedInterpolation<number>;
  onPress: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
  index: number;
}

function icon(name: string, color: string): ReactNode {
  switch (name) {
    case "index":
      return <Entypo name="home" size={24} color={color}/>;
    case "mode-selector":
      return <FontAwesome name="play" size={24} color={color}/>;
    case "words":
      return <FontAwesome name="book" size={24} color={color}/>;
    case "profile":
      return <FontAwesome name="user" size={24} color={color}/>;
    default:
      return null;
  }
}

export default function TabBarItem({ name, focused, activeAmount, onPress, onLayout, index }: Props) {
  const colors = useThemeColors();

  return (
    <>
      {index > 0 && <TabBarSeparator/>}
      <TouchableOpacity onPress={onPress} onLayout={onLayout} style={styles.item}
                        accessibilityRole="tab" accessibilityState={{ selected: focused }}>
        {/* Inactive and active icon on top of each other, cross-faded as the highlight passes. */}
        {icon(name, colors.text_secondary)}
        <Animated.View style={[styles.activeIcon, { opacity: activeAmount }]} pointerEvents="none">
          {icon(name, colors.background_blue_2)}
        </Animated.View>
      </TouchableOpacity>
    </>
  );
}

function TabBarSeparator() {
  return <View style={[styles.separator, { backgroundColor: "#3f3f3f" }]}/>
}

const styles = StyleSheet.create({
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 15,
    borderRadius: 15
  },
  activeIcon: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  separator: {
    width: 1,
    height: 25,
  }
})
