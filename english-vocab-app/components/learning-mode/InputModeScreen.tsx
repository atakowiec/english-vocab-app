import {useMemo, useState} from "react";
import {Animated, Keyboard, StyleSheet, TextInput, TouchableWithoutFeedback, View} from "react-native";
import {SingleTask} from "@/learning/engine";
import {isAnswerCorrect, WordType} from "@/context/GlobalLearningContext";
import {useLearningModeContext} from "@/context/LearningModeContext";
import {singleQuestion} from "@/learning/questions";
import {ThemedText} from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import {useThemeColors} from "@/hooks/theme/useThemeColor";
import {FadeIn, Lifebuoy, Lifebuoys, OptionButton, optionState, PromptCard} from "@/components/learning-mode/ui";

type Props = {
  task: SingleTask
  word: WordType
}

/** Input mode `[2]`: the Polish word is shown and the user types the English word. */
export default function InputModeScreen({task, word}: Props) {
  const colors = useThemeColors();
  const {submit, feedback} = useLearningModeContext();
  const question = useMemo(() => singleQuestion(task, word), [task, word]);
  const [input, setInput] = useState("");
  const [hintsUsed, setHintsUsed] = useState(0);
  const [showDefinition, setShowDefinition] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [shake] = useState(() => new Animated.Value(0));
  const answered = !!feedback;
  const typedCorrect = answered && feedback[0]?.correct;

  function send(answer: string, revealed = false) {
    if (answered) return;
    Keyboard.dismiss();
    if (!revealed && !isAnswerCorrect(question, answer, "INPUT")) {
      Animated.sequence([
        Animated.timing(shake, {toValue: 10, duration: 40, useNativeDriver: true}),
        Animated.timing(shake, {toValue: -10, duration: 60, useNativeDriver: true}),
        Animated.timing(shake, {toValue: 6, duration: 60, useNativeDriver: true}),
        Animated.timing(shake, {toValue: 0, duration: 40, useNativeDriver: true}),
      ]).start();
    }
    submit([{
      wordId: word.word.id,
      prompt: question.prompt,
      correctAnswer: question.correctAnswer,
      distractors: showOptions ? question.options.filter(o => o !== question.correctAnswer) : [],
      answer,
      hintsUsed,
      revealed,
    }]);
  }

  const lifebuoys: Lifebuoy[] = [
    {
      key: "abcd", icon: "list-outline", label: "ABCD", used: showOptions,
      onPress: () => {
        setShowOptions(true);
        setHintsUsed(h => h + 1);
        Keyboard.dismiss();
      },
    },
  ];
  if (word.word.definition_en) {
    lifebuoys.unshift({
      key: "definition", icon: "book-outline", label: "Definition", used: showDefinition,
      onPress: () => {
        setShowDefinition(true);
        setHintsUsed(h => h + 1);
      },
    });
  }

  const borderColor = !answered ? colors.accent_blue : typedCorrect ? colors.green : colors.red;

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
      <View style={styles.container}>
        <View style={styles.promptArea}>
          <PromptCard
            label="Polish"
            text={question.prompt}
            sub={showDefinition ? (
              <ThemedText type="small" colorKey="accent_blue" style={{marginTop: 6}}>{word.word.definition_en}</ThemedText>
            ) : null}
          />
          <ThemedText type="small" colorKey="text_secondary" style={styles.instruction}>
            Type the English word. Small typos are fine.
          </ThemedText>
        </View>

        {showOptions ? (
          <View style={styles.options}>
            {question.options.map((option, index) => (
              <FadeIn key={option} delay={index * 60}>
                <OptionButton
                  text={option}
                  state={optionState(option, question.correctAnswer, selected, answered)}
                  disabled={answered}
                  onPress={() => {
                    setSelected(option);
                    send(option);
                  }}
                />
              </FadeIn>
            ))}
          </View>
        ) : (
          <Animated.View style={[styles.inputBox, {transform: [{translateX: shake}]}]}>
            <TextInput
              value={input}
              onChangeText={setInput}
              editable={!answered}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => input.trim() && send(input)}
              placeholder="Your answer"
              placeholderTextColor={colors.text_secondary}
              style={[styles.input, {color: colors.text_primary, borderBottomColor: borderColor, backgroundColor: colors.background_blue_2}]}
            />
            {!answered && (
              <ThemedButton onPress={() => send(input)} disabled={!input.trim()}
                            style={[styles.check, {opacity: input.trim() ? 1 : 0.5}]}>
                <ThemedText colorKey="background_blue_1" style={{fontWeight: "600"}}>Check</ThemedText>
              </ThemedButton>
            )}
          </Animated.View>
        )}

        {!answered && <Lifebuoys items={lifebuoys} onReveal={() => send("", true)}/>}
      </View>
    </TouchableWithoutFeedback>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, gap: 20},
  promptArea: {flex: 1, justifyContent: "center", gap: 12},
  instruction: {textAlign: "center"},
  options: {gap: 10},
  inputBox: {gap: 12},
  input: {
    fontSize: 20,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 15,
    borderBottomWidth: 3,
    textAlign: "center",
  },
  check: {alignItems: "center"},
});
