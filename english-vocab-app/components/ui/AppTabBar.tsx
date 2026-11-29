import { useMemo, useState } from "react";
import { Animated, type LayoutRectangle, StyleSheet, View } from "react-native";
import TabBarItem from "@/components/ui/TabBarItem";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import type { MaterialTopTabBarProps } from "expo-router/js-top-tabs";

/**
 * Bottom bar for the swipeable top-tabs pager.
 *
 * - Taps go through the pager's own `jumpTo`, which always slides the pager to the tab and updates
 *   navigation in the same step, also when tapped again in the middle of a slide.
 * - The highlight is driven by the pager's `position` (fractional while sliding or swiping), so it
 *   moves together with the page and always ends on the page that is shown.
 */
export default function AppTabBar({ state, position, jumpTo }: MaterialTopTabBarProps) {
  const colors = useThemeColors();
  const count = state.routes.length;
  const [layouts, setLayouts] = useState<(LayoutRectangle | undefined)[]>([]);

  // 0–1 per tab: how much it is the visible page.
  const activeAmounts = useMemo(
    () => state.routes.map((_, index) => position.interpolate({
      inputRange: [index - 1, index, index + 1],
      outputRange: [0, 1, 0],
      extrapolate: "clamp",
    })),
    [position, state.routes],
  );

  const measured = useMemo(
    () => (layouts.length === count && layouts.every(Boolean) ? layouts as LayoutRectangle[] : null),
    [layouts, count],
  );
  const highlightX = useMemo(() => {
    if (!measured) return null;
    // interpolate needs at least two points; a single tab just stays put.
    const inputRange = count > 1 ? measured.map((_, index) => index) : [0, 1];
    const outputRange = count > 1 ? measured.map((layout) => layout.x) : [measured[0].x, measured[0].x];
    return position.interpolate({ inputRange, outputRange, extrapolate: "clamp" });
  }, [measured, count, position]);

  function onItemLayout(index: number, layout: LayoutRectangle) {
    setLayouts((previous) => {
      const old = previous[index];
      if (old && old.x === layout.x && old.y === layout.y && old.width === layout.width && old.height === layout.height) {
        return previous;
      }
      const next = [...previous];
      next[index] = layout;
      return next;
    });
  }

  return (
    <View style={[styles.tabBar, { backgroundColor: colors.background_blue_2 }]}>
      {measured && highlightX && (
        <Animated.View
          pointerEvents="none"
          style={[styles.highlight, {
            backgroundColor: colors.accent_blue,
            top: measured[0].y,
            width: measured[0].width,
            height: measured[0].height,
            transform: [{ translateX: highlightX }],
          }]}
        />
      )}
      {state.routes.map((route, index) => (
        <TabBarItem
          key={route.key}
          name={route.name}
          index={index}
          focused={state.index === index}
          activeAmount={activeAmounts[index]}
          onPress={() => jumpTo(route.key)}
          onLayout={(event) => onItemLayout(index, event.nativeEvent.layout)}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    margin: 10,
    padding: 10,
    borderRadius: 20,
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    gap: 10,
    zIndex: 100,
    alignItems: "center",
  },
  highlight: {
    position: "absolute",
    left: 0,
    borderRadius: 15,
  },
})
