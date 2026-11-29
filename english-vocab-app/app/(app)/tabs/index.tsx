import { ThemedText } from "@/components/theme/ThemedText";
import AppContainer from "@/components/index/AppContainer";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import ProfileSection from "@/components/index/ProfileSection";
import StreakSection from "@/components/index/StreakSection";
import GoalSection from "@/components/index/GoalSection";
import TodaysWordSection from "@/components/index/TodaysWordSection";
import ReviewsDueSection from "@/components/index/ReviewsDueSection";
import { useAppContext } from "@/context/AppContext";
import { useCallback, useEffect, useState } from "react";
import ThemedRefreshControl from "@/components/theme/ThemedRefreshControl";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { useRouter } from "expo-router";
import Toast from "react-native-toast-message";

export default function HomeScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const { refreshUserData } = useAppContext()
  const lastPlayedMode = useUserDataStore(data => data.lastPlayedMode)
  const [refreshing, setRefreshing] = useState(false)

  const refresh = useCallback(async () => {
    setRefreshing(true)
    try {
      await refreshUserData()
    } catch (error) {
      console.error("Could not refresh user data:", error)
      Toast.show({ type: "error", text1: "Could not load your progress", text2: "Pull down to try again.", visibilityTime: 3000 })
    } finally {
      setRefreshing(false)
    }
  }, [refreshUserData])

  useEffect(() => {
    // noinspection JSIgnoredPromiseFromCall
    refresh()
  }, []);

  function continueLearning() {
    switch (lastPlayedMode) {
      case "SPEED_TEST":
        router.push("/(app)/modes/speed-mode-lobby")
        break;

      case "LEARNING":
        router.push("/(app)/modes/learning-mode-lobby")
        break;

      default:
        router.push("/(app)/tabs/mode-selector")
        break;
    }
  }

  return (
    <AppContainer
      refreshControl={
        <ThemedRefreshControl refreshing={refreshing} onRefresh={refresh}/>
      }
    >
      <ThemedText type={"title"}>Welcome back!</ThemedText>
      <ThemedText type={"default"} colorKey={"text_secondary"}>
        Keep up your streak and learn more today.
      </ThemedText>
      <View style={styles.container}>
        <ProfileSection/>
        <View style={styles.row}>
          <StreakSection/>
          <GoalSection/>
        </View>
        <ReviewsDueSection/>
        <TodaysWordSection/>
        <TouchableOpacity style={[styles.continueButton, { backgroundColor: colors.accent_blue }]} activeOpacity={0.8}
                          onPress={continueLearning}>
          <FontAwesome name={"play"} size={18} color={colors.background_blue_2}/>
          <Text style={[{ color: colors.background_blue_2 }, styles.continueButtonText]}>
            {lastPlayedMode ? `Continue Learning` : "Start Learning"}
          </Text>
        </TouchableOpacity>
      </View>
    </AppContainer>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
    marginTop: 20
  },
  row: {
    flexDirection: "row",
    gap: 10,
  },
  continueButton: {
    padding: 20,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 10,
  },
  continueButtonText: {
    fontSize: 18,
  },
})
