import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import Toast from "react-native-toast-message";
import AppContainer from "@/components/index/AppContainer";
import ThemedRefreshControl from "@/components/theme/ThemedRefreshControl";
import TodaysWordSection from "@/components/index/TodaysWordSection";
import HomeHeader from "@/components/home/HomeHeader";
import TodayHero from "@/components/home/TodayHero";
import WeekStrip from "@/components/home/WeekStrip";
import NextAchievementCard from "@/components/home/NextAchievementCard";
import QuickActions from "@/components/home/QuickActions";
import { useAppContext } from "@/context/AppContext";
import { useWeekActivity } from "@/hooks/useWeekActivity";
import { useAchievements } from "@/hooks/useAchievements";

/** Cards slide in one after another. */
function Appear({ index, children }: { index: number; children: ReactNode }) {
  return <Animated.View entering={FadeInDown.delay(index * 70).duration(380)}>{children}</Animated.View>;
}

export default function HomeScreen() {
  const { refreshUserData } = useAppContext();
  const week = useWeekActivity();
  const achievements = useAchievements();
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshUserData();
      week.reload();
      achievements.reload();
    } catch (error) {
      console.error("Could not refresh user data:", error);
      Toast.show({ type: "error", text1: "Could not load your progress", text2: "Pull down to try again.", visibilityTime: 3000 });
    } finally {
      setRefreshing(false);
    }
  }, [refreshUserData, week, achievements]);

  // Load fresh progress once when the screen opens. (refreshUserData is a new function on every
  // render, so it can't be an effect dependency without loading in a loop.)
  const refreshRef = useRef(refreshUserData);
  useEffect(() => {
    refreshRef.current = refreshUserData;
  }, [refreshUserData]);
  useEffect(() => {
    refreshRef.current().catch(error => console.error("Could not load user data:", error));
  }, []);

  return (
    <AppContainer refreshControl={<ThemedRefreshControl refreshing={refreshing} onRefresh={() => void refresh()}/>}>
      <View style={styles.container}>
        <Appear index={0}><HomeHeader/></Appear>
        <Appear index={1}><TodayHero/></Appear>
        <Appear index={2}><WeekStrip days={week.days}/></Appear>
        {achievements.data && (
          <Appear index={3}><NextAchievementCard achievements={achievements.data.achievements}/></Appear>
        )}
        <Appear index={4}><TodaysWordSection/></Appear>
        <Appear index={5}><QuickActions/></Appear>
      </View>
    </AppContainer>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
});
