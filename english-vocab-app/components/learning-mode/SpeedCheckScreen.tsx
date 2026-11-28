import {useEffect, useMemo, useRef, useState} from "react";
import {Animated, Easing, StyleSheet, View} from "react-native";
import * as Haptics from "expo-haptics";
import {SingleTask} from "@/learning/engine";
import {WordType} from "@/context/GlobalLearningContext";
import {useLearningModeContext} from "@/context/LearningModeContext";
import {usePreferences} from "@/context/PreferencesContext";
import {singleQuestion} from "@/learning/questions";
import {ANSWER_TIME, DIFFICULTY_PREFERENCE_KEY, toDifficulty} from "@/constants/speedMode";
import {ThemedText} from "@/components/theme/ThemedText";
import {useThemeColors} from "@/hooks/theme/useThemeColor";
import {FadeIn, OptionButton, optionState, PromptCard} from "@/components/learning-mode/ui";

type Props = {
  task: SingleTask
  word: WordType
}

/** Final check `[5]`: one timed question; the time comes from the Speed Test difficulty. */
export default function SpeedCheckScreen({task, word}: Props) {
  const colors = useThemeColors();
  const {submit, feedback} = useLearningModeContext();
  const {getPreference} = usePreferences();
  const seconds = ANSWER_TIME[toDifficulty(getPreference(DIFFICULTY_PREFERENCE_KEY))];
  const question = useMemo(() => singleQuestion(task, word), [task, word]);
  const [selected, setSelected] = useState<string | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [time] = useState(() => new Animated.Value(1));
  const answered = !!feedback;
  const answeredRef = useRef(false);

  function answer(option: string) {
    if (answeredRef.current) return;
    answeredRef.current = true;
    time.stopAnimation();
    setSelected(option || null);
    submit([{
      wordId: word.word.id,
      prompt: question.prompt,
      correctAnswer: question.correctAnswer,
      distractors: question.options.filter(o => o !== question.correctAnswer),
      answer: option,
    }]);
  }

  useEffect(() => {
    const warning = setTimeout(() => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), Math.max(0, seconds - 1) * 1000);
    Animated.timing(time, {toValue: 0, duration: seconds * 1000, easing: Easing.linear, useNativeDriver: false}).start(({finished}) => {
      if (finished && !answeredRef.current) {
        setTimedOut(true);
        answer("");
      }
    });
    return () => {
      clearTimeout(warning);
      time.stopAnimation();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const width = time.interpolate({inputRange: [0, 1], outputRange: ["0%", "100%"]});
  const barColor = time.interpolate({inputRange: [0, 0.3, 1], outputRange: [colors.red, "#F29D38", colors.accent_blue]});

  return (
    <View style={styles.container}>
      <View style={[styles.timerTrack, {backgroundColor: colors.background_blue_2}]}>
        <Animated.View style={[styles.timerFill, {width, backgroundColor: barColor}]}/>
      </View>
      <View style={styles.promptArea}>
        <PromptCard label={task.promptLanguage === "en" ? "English" : "Polish"} text={question.prompt}/>
        <ThemedText type="small" colorKey={timedOut ? "red" : "text_secondary"} style={styles.instruction}>
          {timedOut ? "Time's up!" : `Quick! You have ${seconds} seconds.`}
        </ThemedText>
      </View>
      <View style={styles.options}>
        {question.options.map((option, index) => (
          <FadeIn key={option} delay={index * 40}>
            <OptionButton
              text={option}
              state={optionState(option, question.correctAnswer, selected, answered)}
              onPress={() => answer(option)}
              disabled={answered}
            />
          </FadeIn>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, gap: 20},
  timerTrack: {height: 8, borderRadius: 4, overflow: "hidden"},
  timerFill: {height: "100%", borderRadius: 4},
  promptArea: {flex: 1, justifyContent: "center", gap: 12},
  instruction: {textAlign: "center"},
  options: {gap: 10},
});
