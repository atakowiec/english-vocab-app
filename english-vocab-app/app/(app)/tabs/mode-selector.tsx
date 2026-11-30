import { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { ThemedText } from "@/components/theme/ThemedText";
import AppContainer from "@/components/index/AppContainer";
import { LearningModeCard, SpeedTestCard } from "@/components/mode-selector/ModeCards";
import { useUserDataStore } from "@/hooks/store/userDataStore";

function Appear({ index, children }: { index: number; children: ReactNode }) {
  return <Animated.View entering={FadeInDown.delay(index * 90).duration(380)}>{children}</Animated.View>;
}

/** A line about what is waiting, so the choice is easy. */
function useSubtitle(): string {
  const { loaded, learningProgress, playedToday } = useUserDataStore();
  if (!loaded) return "Your vocabulary adventure awaits.";
  const due = learningProgress.dueToday;
  if (due > 0) return `${due} ${due === 1 ? "review is" : "reviews are"} waiting in Learning Mode.`;
  if (!playedToday) return "Start with Learning Mode, then race the clock.";
  return "Feeling quick? Try to beat your Speed Test record.";
}

export default function ModeSelectorScreen() {
  const subtitle = useSubtitle();

  return (
    <AppContainer>
      <View style={styles.container}>
        <Appear index={0}>
          <View style={{ gap: 4 }}>
            <ThemedText type="title">Choose your mode</ThemedText>
            <ThemedText colorKey="text_secondary">{subtitle}</ThemedText>
          </View>
        </Appear>
        <Appear index={1}><LearningModeCard/></Appear>
        <Appear index={2}><SpeedTestCard/></Appear>
      </View>
    </AppContainer>
  );
}

const styles = StyleSheet.create({
  container: { gap: 16 },
});
