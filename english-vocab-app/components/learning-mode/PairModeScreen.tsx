import {useCallback, useMemo, useState} from "react";
import {StyleSheet, View} from "react-native";
import {PairTask} from "@/learning/engine";
import {WordType} from "@/context/GlobalLearningContext";
import {useLearningModeContext} from "@/context/LearningModeContext";
import {pairQuestions, translationOf} from "@/learning/questions";
import {ThemedText} from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import DragDropBoard from "@/components/learning-mode/pair-mode/DragDropBoard";

type Props = {
  task: PairTask
  words: WordType[]
}

/** Pair mode `[4]`: four words, drag each translation onto its word, then check. */
export default function PairModeScreen({task, words}: Props) {
  const {submit, feedback} = useLearningModeContext();
  // The board decides what to show from `language`.
  const boardWords = useMemo(() => words.map(word => ({...word, language: task.promptLanguage})), [words, task.promptLanguage]);
  const questions = useMemo(() => pairQuestions(task, words), [task, words]);
  const [placements, setPlacements] = useState<Record<number, number>>({});
  const onPlacementsChange = useCallback((next: Record<number, number>) => setPlacements(next), []);
  const answered = !!feedback;
  const complete = Object.keys(placements).length === words.length;

  function check() {
    if (answered || !complete) return;
    const byId = new Map(words.map(word => [word.word.id, word]));
    submit(questions.map(question => {
      const dropped = byId.get(placements[question.wordId])!;
      return {
        wordId: question.wordId,
        prompt: question.prompt,
        correctAnswer: question.correctAnswer,
        distractors: question.options.filter(option => option !== question.correctAnswer),
        answer: translationOf(dropped, task.promptLanguage),
      };
    }));
  }

  return (
    <View style={styles.container}>
      <ThemedText type="small" colorKey="text_secondary" style={styles.instruction}>
        Drag each translation onto its word. Long-press a word to see its definition.
      </ThemedText>
      <DragDropBoard words={boardWords} revealed={answered} onPlacementsChange={onPlacementsChange}/>
      {!answered && (
        <ThemedButton onPress={check} disabled={!complete} style={[styles.check, {opacity: complete ? 1 : 0.4}]}>
          <ThemedText colorKey="background_blue_1" style={{fontWeight: "600"}}>
            {complete ? "Check" : `Place all ${words.length} translations`}
          </ThemedText>
        </ThemedButton>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, gap: 10},
  instruction: {textAlign: "center"},
  check: {alignItems: "center"},
});
