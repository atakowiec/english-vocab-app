import {useEffect, useState} from "react";
import {useSpeedModeData} from "@/context/SpeedModeContext";
import {ThemedView} from "@/components/theme/ThemedView";
import RectProgressBar from "@/components/RectProgressBar";
import {BackHandler, View} from "react-native";
import MainQuestionScreen from "@/components/speed-mode/MainQuestionScreen";
import CountdownScreen from "@/components/speed-mode/CountdownScreen";
import DummyQuestionScreen from "@/components/speed-mode/DummyQuestionScreen";
import { styles } from "@/styles/speed-test"
import { ThemedText } from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import { router } from "expo-router";
import React from "react";
import ThemedModal from "@/components/Modal";
import SpeedResults from "@/components/speed-mode/SpeedResults";
import { useThemeColors } from "@/hooks/theme/useThemeColor";

/** Gap between the screen edge and the timer border (matches styles.borderProgress top/left). */
const BORDER_MARGIN = 10;

export default function SpeedMode() {
  const [countdown, setCountdown] = useState(5);
  const colors = useThemeColors()
  const { setProgressData, progressData, started, setStage, progressCallback, answerTime, currentWord, sessionComplete, score, endRun, loadError, retryLoading } = useSpeedModeData()
  const hasQuestion = !!currentWord
  const [confirmEnd, setConfirmEnd] = useState(false)
  // The space this screen really has (inside the safe area: without the status bar and the
  // Android navigation bar), so the timer border fits it on every device.
  const [area, setArea] = useState<{ width: number; height: number } | null>(null)

  // Android back button: ask before ending the run instead of leaving mid-question.
  useEffect(() => {
    if (!started || sessionComplete) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setConfirmEnd(true)
      return true
    })
    return () => subscription.remove()
  }, [started, sessionComplete])

  useEffect(() => {
    // Don't count down while the first questions are still loading.
    if (!hasQuestion) return;

    if (countdown === 0) {
      setProgressData({
        target: 1,
        duration: 1000
      })
    }

    if (countdown === -1) {
      setStage("answering")
      setProgressData({target: 0, duration: answerTime * 1000})
      return;
    }

    const timeout = setTimeout(() => {
      setCountdown(prev => prev - 1);
    }, 1000);

    return () => clearTimeout(timeout);
  }, [countdown, hasQuestion]);

  function skipCountdown() {
    setCountdown(0)
    setProgressData({target: 0, duration: 0})
  }

  return (
    <ThemedView style={{ flex: 1 }}
                onLayout={event => {
                  const { width, height } = event.nativeEvent.layout
                  setArea(current => current?.width === width && current.height === height ? current : { width, height })
                }}>
      {sessionComplete ? <SpeedResults/> : !currentWord ? <ThemedView style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 12 }}>
        <ThemedText type="subtitle">{loadError ? "Could not load questions" : "Loading questions…"}</ThemedText>
        {loadError && <ThemedButton onPress={retryLoading}>Try again</ThemedButton>}
        <ThemedButton type="secondary" onPress={() => router.back()}>Go back</ThemedButton>
      </ThemedView> : <>
      {area && <RectProgressBar targetProgress={progressData.target}
                       width={area.width - 2 * BORDER_MARGIN}
                       height={area.height - 2 * BORDER_MARGIN}
                       style={styles.borderProgress}
                       callback={progressCallback}
                       running={!progressData.stopped}
                       duration={progressData.duration}/>}
      {started && <MainQuestionScreen onEnd={() => setConfirmEnd(true)}/>}
      {started && <DummyQuestionScreen/>}
      {!started && <CountdownScreen count={countdown} skipCountdown={skipCountdown}/>}
      </>}
      <ThemedModal visible={confirmEnd && !sessionComplete} onClose={() => setConfirmEnd(false)} allowBackdropClose
                   title="End this run?"
                   actions={
                     <View style={{ flexDirection: "row", gap: 10 }}>
                       <ThemedButton type="secondary" size="medium" onPress={() => setConfirmEnd(false)}
                                     style={{ flex: 1, alignItems: "center", backgroundColor: colors.background_blue_3 }}>
                         <ThemedText>Keep playing</ThemedText>
                       </ThemedButton>
                       <ThemedButton size="medium" style={{ flex: 1, alignItems: "center", backgroundColor: colors.red }}
                                     onPress={() => {
                                       setConfirmEnd(false)
                                       endRun()
                                     }}>
                         <ThemedText style={{ fontWeight: "600" }}>End run</ThemedText>
                       </ThemedButton>
                     </View>
                   }>
        <ThemedText colorKey="text_secondary">
          {score.total > 0
            ? `${score.correct} of ${score.total} right so far. The clock keeps ticking while you decide.`
            : "You haven't answered anything yet."}
        </ThemedText>
      </ThemedModal>
    </ThemedView>
  );
}
