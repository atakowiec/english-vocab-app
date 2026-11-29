import {useEffect, useState} from "react";
import {useSpeedModeData} from "@/context/SpeedModeContext";
import {ThemedView} from "@/components/theme/ThemedView";
import RectProgressBar from "@/components/RectProgressBar";
import {Dimensions} from "react-native";
import MainQuestionScreen from "@/components/speed-mode/MainQuestionScreen";
import CountdownScreen from "@/components/speed-mode/CountdownScreen";
import DummyQuestionScreen from "@/components/speed-mode/DummyQuestionScreen";
import { styles } from "@/styles/speed-test"
import { ThemedText } from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import { router } from "expo-router";
import React from "react";
import { HOME_ROUTE } from "@/constants/routes";

const {height, width} = Dimensions.get("window");

export default function SpeedMode() {
  const [countdown, setCountdown] = useState(5);
  const { setProgressData, progressData, started, setStage, progressCallback, answerTime, currentWord, sessionComplete, score, newBest, loadError, retryLoading } = useSpeedModeData()
  const hasQuestion = !!currentWord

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
    <ThemedView style={{ flex: 1 }}>
      {sessionComplete ? <ThemedView style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 18 }}>
        <ThemedText type="title">Session complete</ThemedText>
        <ThemedText type="subtitle">{score.correct} / {score.total} correct</ThemedText>
        {newBest && <ThemedText type="defaultSemiBold" style={{ color: "#F2C94C" }}>🏆 New best score!</ThemedText>}
        <ThemedButton onPress={() => router.replace("/(app)/modes/speed-mode-lobby")}>Play again</ThemedButton>
        <ThemedButton type="secondary" onPress={() => router.replace(HOME_ROUTE)}>Back to home</ThemedButton>
      </ThemedView> : !currentWord ? <ThemedView style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 12 }}>
        <ThemedText type="subtitle">{loadError ? "Could not load questions" : "Loading questions…"}</ThemedText>
        {loadError && <ThemedButton onPress={retryLoading}>Try again</ThemedButton>}
        <ThemedButton type="secondary" onPress={() => router.back()}>Go back</ThemedButton>
      </ThemedView> : <>
      <RectProgressBar targetProgress={progressData.target}
                       width={width - 20}
                       height={height - 50}
                       style={styles.borderProgress}
                       callback={progressCallback}
                       running={!progressData.stopped}
                       duration={progressData.duration}/>
      {started && <MainQuestionScreen/>}
      {started && <DummyQuestionScreen/>}
      {!started && <CountdownScreen count={countdown} skipCountdown={skipCountdown}/>}
      </>}
    </ThemedView>
  );
}
