import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import TabBarItem from "@/components/ui/TabBarItem";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import type { MaterialTopTabBarProps } from "expo-router/js-top-tabs";

/**
 * About how long the pager needs to slide to a tab. A new page requested while it's still sliding
 * gets overridden when the old slide ends (it reports the old page as selected), so taps in that
 * window are queued and applied afterwards.
 */
const PAGE_TRANSITION_MS = 400;

export default function AppTabBar({ state, navigateToTab }: MaterialTopTabBarProps) {
  const colors = useThemeColors();
  // The tab tapped during a transition, shown as selected right away and opened once it ends.
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  // Set while the pager slides; when it clears, the pending tab (if any) is opened.
  const busyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRef = useRef({ state, navigateToTab });
  useEffect(() => {
    latestRef.current = { state, navigateToTab };
  }, [state, navigateToTab]);
  useEffect(() => () => {
    if (busyTimerRef.current) clearTimeout(busyTimerRef.current);
  }, []);

  function open(key: string) {
    const { state, navigateToTab } = latestRef.current;
    if (state.routes[state.index].key === key) return;
    navigateToTab(key);
    busyTimerRef.current = setTimeout(() => {
      busyTimerRef.current = null;
      const target = pendingRef.current;
      pendingRef.current = null;
      setPendingKey(null);
      if (target) open(target);
    }, PAGE_TRANSITION_MS);
  }

  function onTabPress(key: string) {
    if (!busyTimerRef.current) {
      open(key);
      return;
    }
    pendingRef.current = key;
    setPendingKey(key);
  }

  const selectedKey = pendingKey ?? state.routes[state.index].key;

  return (
    <View style={[styles.tabBar, { backgroundColor: colors.background_blue_2 }]}>
      {state.routes.map((route, index) => (
        <TabBarItem name={route.name} focused={route.key === selectedKey} index={index}
                    onPress={() => onTabPress(route.key)} key={route.key}/>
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
})
