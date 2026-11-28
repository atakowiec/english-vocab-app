import {useMemo, useState} from "react";
import {StyleSheet, View} from "react-native";
import {SingleTask} from "@/learning/engine";
import {WordType} from "@/context/GlobalLearningContext";
import {useLearningModeContext} from "@/context/LearningModeContext";
import {singleQuestion} from "@/learning/questions";
import {ThemedText} from "@/components/theme/ThemedText";
import {FadeIn, Lifebuoy, Lifebuoys, OptionButton, optionState, PromptCard} from "@/components/learning-mode/ui";

type Props = {
  task: SingleTask
  word: WordType
}

/**
 * Multiple choice: Test mode `[3]` (word → translation) and Definition mode `[1]`
 * (English definition → Polish word).
 */
export default function ChoiceModeScreen({task, word}: Props) {
  const {submit, feedback} = useLearningModeContext();
  // Built once per task, so the options don't reshuffle on re-render.
  const question = useMemo(() => singleQuestion(task, word), [task, word]);
  const [selected, setSelected] = useState<string | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const answered = !!feedback;
  const isDefinition = task.kind === "DEFINITION";

  function answer(option: string, revealed = false) {
    if (answered) return;
    setSelected(revealed ? null : option);
    submit([{
      wordId: word.word.id,
      prompt: question.prompt,
      correctAnswer: question.correctAnswer,
      distractors: question.options.filter(o => o !== question.correctAnswer),
      answer: option,
      hintsUsed,
      revealed,
    }]);
  }

  const lifebuoys: Lifebuoy[] = [];
  if (isDefinition) {
    lifebuoys.push({
      key: "english", icon: "language-outline", label: "English word", used: hint !== null,
      onPress: () => {
        setHint(`English: ${word.word.word_en}`);
        setHintsUsed(h => h + 1);
      },
    });
  } else if (word.word.definition_en) {
    lifebuoys.push({
      key: "definition", icon: "book-outline", label: "Definition", used: hint !== null,
      onPress: () => {
        setHint(word.word.definition_en!);
        setHintsUsed(h => h + 1);
      },
    });
  }

  const answerLanguage = isDefinition || task.promptLanguage === "en" ? "Polish" : "English";

  return (
    <View style={styles.container}>
      <View style={styles.promptArea}>
        <PromptCard
          label={isDefinition ? "Definition" : task.promptLanguage === "en" ? "English" : "Polish"}
          text={question.prompt}
          large={!isDefinition}
          sub={hint ? <ThemedText type="small" colorKey="accent_blue" style={{marginTop: 6}}>{hint}</ThemedText> : null}
        />
        <ThemedText type="small" colorKey="text_secondary" style={styles.instruction}>
          {isDefinition ? "Which Polish word matches this definition?" : `Pick the ${answerLanguage} translation.`}
        </ThemedText>
      </View>
      <View style={styles.options}>
        {question.options.map((option, index) => (
          <FadeIn key={option} delay={80 + index * 60}>
            <OptionButton
              text={option}
              state={optionState(option, question.correctAnswer, selected, answered)}
              onPress={() => answer(option)}
              disabled={answered}
            />
          </FadeIn>
        ))}
      </View>
      {!answered && <Lifebuoys items={lifebuoys} onReveal={() => answer("", true)}/>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, gap: 20},
  promptArea: {flex: 1, justifyContent: "center", gap: 12},
  instruction: {textAlign: "center"},
  options: {gap: 10},
});
