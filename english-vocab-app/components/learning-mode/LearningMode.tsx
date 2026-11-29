import {useState} from "react";
import {ActivityIndicator, KeyboardAvoidingView, StyleSheet, TouchableOpacity, View} from "react-native";
import {router} from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import {useLearningModeContext} from "@/context/LearningModeContext";
import {useGlobalLearningContext} from "@/context/GlobalLearningContext";
import {Phase, Task, taskWordIds} from "@/learning/engine";
import {ThemedText} from "@/components/theme/ThemedText";
import {ThemedView} from "@/components/theme/ThemedView";
import ThemedButton from "@/components/theme/ThemedButton";
import ThemedModal from "@/components/Modal";
import {useThemeColors} from "@/hooks/theme/useThemeColor";
import WordsIndicator from "@/components/learning-mode/WordsIndicator";
import ChoiceModeScreen from "@/components/learning-mode/ChoiceModeScreen";
import InputModeScreen from "@/components/learning-mode/InputModeScreen";
import BuildingModeScreen from "@/components/learning-mode/BuildingModeScreen";
import PairModeScreen from "@/components/learning-mode/PairModeScreen";
import SpeedCheckScreen from "@/components/learning-mode/SpeedCheckScreen";
import LearningRecap from "@/components/learning-mode/LearningRecap";
import {Chip, FeedbackBar} from "@/components/learning-mode/ui";
import {usePreferences} from "@/context/PreferencesContext";
import {SPEECH_AUTOPLAY_PREFERENCE_KEY} from "@/utils/speech";

const PHASE_LABEL: Record<Phase, string> = {
  INTRO: "New words",
  PRACTICE: "Practice",
  SPEED_CHECK: "Final check",
  DONE: "Done",
};

const MODE_LABEL: Record<Task["kind"], string> = {
  PAIR: "Pairs",
  TEST: "Test",
  DEFINITION: "Definition",
  INPUT: "Typing",
  BUILDING: "Word building",
  SPEED_TEST: "Speed",
};

const PRAISE = ["Great!", "Nice one!", "Correct!", "Well done!", "Spot on!"];

function TaskScreen({task}: { task: Task }) {
  const {words} = useLearningModeContext();
  const taskWords = taskWordIds(task).map(id => words.get(id)).filter(word => !!word);
  if (!taskWords.length) return null;

  if (task.kind === "PAIR") return <PairModeScreen task={task} words={taskWords}/>;
  const word = taskWords[0];
  switch (task.kind) {
    case "INPUT":
      return <InputModeScreen task={task} word={word}/>;
    case "BUILDING":
      return <BuildingModeScreen task={task} word={word}/>;
    case "SPEED_TEST":
      return <SpeedCheckScreen task={task} word={word}/>;
    default:
      return <ChoiceModeScreen task={task} word={word}/>;
  }
}

/** The Learning Mode session: header with progress, the current task and the result bar. */
export function LearningMode() {
  const colors = useThemeColors();
  const {status, phase, task, words, feedback, next, canMarkKnown, markKnown, restart, progress} = useLearningModeContext();
  const {flushAnswers} = useGlobalLearningContext();
  const [quitVisible, setQuitVisible] = useState(false);
  const {getPreference} = usePreferences();
  const autoSpeak = getPreference<boolean>(SPEECH_AUTOPLAY_PREFERENCE_KEY, true) !== false;


  if (status === "finished") {
    return <ThemedView style={styles.screen}><LearningRecap/></ThemedView>;
  }

  if (status === "loading" || status === "finishing" || status === "error") {
    return (
      <ThemedView style={[styles.screen, styles.center]}>
        {status === "error" ? (
          <>
            <Ionicons name="cloud-offline-outline" size={48} color={colors.text_secondary}/>
            <ThemedText type="subtitle">Could not load words</ThemedText>
            <ThemedButton onPress={restart}>Try again</ThemedButton>
            <ThemedButton type="secondary" onPress={() => router.back()}>Go back</ThemedButton>
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color={colors.accent_blue}/>
            <ThemedText colorKey="text_secondary">{status === "finishing" ? "Saving your progress…" : "Preparing your words…"}</ThemedText>
          </>
        )}
      </ThemedView>
    );
  }

  const praise = PRAISE[(task?.id ?? 0) % PRAISE.length];
  const firstWord = task ? words.get(taskWordIds(task)[0]) : undefined;
  const isReview = task?.kind !== "PAIR" && !!firstWord?.progress?.isReview;
  const correctCount = feedback?.filter(item => item.correct).length ?? 0;
  const allCorrect = !!feedback && correctCount === feedback.length;
  const feedbackTitle = !feedback ? "" : feedback.length > 1
    ? (allCorrect ? `${praise} All pairs right` : `${correctCount} of ${feedback.length} pairs right`)
    : allCorrect ? praise : "Not quite";
  const feedbackDetail = !feedback || allCorrect ? undefined : feedback.length > 1
    ? feedback.filter(item => !item.correct).map(item => {
      const word = words.get(item.wordId);
      return word ? `${word.word.word_en} = ${word.word.word_pl}` : item.correctAnswer;
    }).join("  ·  ")
    : `Answer: ${feedback[0].correctAnswer}`;

  return (
    <ThemedView style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <View style={styles.header}>
          <TouchableOpacity activeOpacity={0.6} onPress={() => setQuitVisible(true)}
                            style={[styles.closeButton, {backgroundColor: colors.background_blue_2}]}>
            <Ionicons name="close" size={24} color="white"/>
          </TouchableOpacity>
          <View style={{flex: 1, gap: 4}}>
            <WordsIndicator/>
            <View style={[styles.progressTrack, {backgroundColor: colors.background_blue_2}]}>
              <View style={[styles.progressFill, {width: `${Math.round(progress * 100)}%`, backgroundColor: colors.accent_blue}]}/>
            </View>
          </View>
        </View>

        {task && (
          <View style={styles.chips}>
            <Chip label={PHASE_LABEL[phase]} icon={phase === "SPEED_CHECK" ? "flash" : phase === "INTRO" ? "sparkles" : "barbell-outline"}
                  colorKey="accent_blue" textColorKey="background_blue_1"/>
            <Chip label={MODE_LABEL[task.kind]}/>
            {task.kind !== "PAIR" && <Chip label={isReview ? "Review" : "New"} icon={isReview ? "repeat" : "leaf-outline"}/>}
            <View style={{flex: 1}}/>
            {canMarkKnown && (
              <TouchableOpacity activeOpacity={0.7} onPress={markKnown}
                                style={[styles.knowButton, {borderColor: colors.accent_blue}]}>
                <Ionicons name="hand-right-outline" size={14} color={colors.accent_blue}/>
                <ThemedText type="small" colorKey="accent_blue">I know this</ThemedText>
              </TouchableOpacity>
            )}
          </View>
        )}

        <View style={[styles.body, feedback && styles.bodyWithFeedback]}>
          {task && <TaskScreen key={task.id} task={task}/>}
        </View>
      </KeyboardAvoidingView>

      {feedback && (
        <FeedbackBar key={`feedback-${task?.id}`} correct={allCorrect} title={feedbackTitle} detail={feedbackDetail} onContinue={next}
                     speakText={feedback.length === 1 ? firstWord?.word.word_en : undefined} autoSpeak={autoSpeak}/>
      )}

      <ThemedModal
        visible={quitVisible}
        onClose={() => setQuitVisible(false)}
        allowBackdropClose
        title="Quit session?"
        actions={
          <View style={{flexDirection: "row", gap: 10}}>
            <ThemedButton type="secondary" size="medium" style={{flex: 1, alignItems: "center", backgroundColor: colors.background_blue_3}}
                          onPress={() => setQuitVisible(false)}>
              <ThemedText>Keep going</ThemedText>
            </ThemedButton>
            <ThemedButton size="medium" style={{flex: 1, alignItems: "center", backgroundColor: colors.red}}
                          onPress={() => {
                            setQuitVisible(false);
                            void flushAnswers();
                            router.back();
                          }}>
              <ThemedText style={{fontWeight: "600"}}>Quit</ThemedText>
            </ThemedButton>
          </View>
        }
      >
        <ThemedText colorKey="text_secondary">
          Your answers so far are saved. Words you got wrong will come back sooner.
        </ThemedText>
      </ThemedModal>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, padding: 10},
  center: {alignItems: "center", justifyContent: "center", gap: 14},
  header: {flexDirection: "row", alignItems: "center", gap: 12},
  closeButton: {width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center"},
  progressTrack: {height: 4, borderRadius: 2, overflow: "hidden"},
  progressFill: {height: "100%", borderRadius: 2},
  chips: {flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12},
  knowButton: {flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, borderWidth: 1},
  body: {flex: 1, paddingTop: 16, paddingBottom: 10},
  bodyWithFeedback: {paddingBottom: 170},
});
