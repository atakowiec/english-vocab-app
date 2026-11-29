import {useMemo, useState} from "react";
import {StyleSheet, TouchableOpacity, View} from "react-native";
import * as Haptics from "expo-haptics";
import {SingleTask} from "@/learning/engine";
import {WordType} from "@/context/GlobalLearningContext";
import {useLearningModeContext} from "@/context/LearningModeContext";
import {shuffle, singleQuestion} from "@/learning/questions";
import {ThemedText} from "@/components/theme/ThemedText";
import {useThemeColors} from "@/hooks/theme/useThemeColor";
import {FadeIn, Lifebuoy, Lifebuoys, PromptCard} from "@/components/learning-mode/ui";

type Props = {
  task: SingleTask
  word: WordType
}

type Tile = { index: number; letter: string }

/** Word building `[6]`: tap the shuffled letters to spell the translation. */
export default function BuildingModeScreen({task, word}: Props) {
  const colors = useThemeColors();
  const {submit, feedback} = useLearningModeContext();
  const question = useMemo(() => singleQuestion(task, word), [task, word]);
  const target = question.correctAnswer.trim();
  // Spaces stay in place as gaps; only the letters are shuffled into tiles.
  const slots = useMemo(() => [...target].map(char => char === " " ? null : char), [target]);
  const tiles = useMemo<Tile[]>(() => shuffle([...target].filter(char => char !== " ").map((letter, index) => ({index, letter}))), [target]);
  const [placed, setPlaced] = useState<number[]>([]); // tile indexes, in typing order
  const [hintsUsed, setHintsUsed] = useState(0);
  const [showDefinition, setShowDefinition] = useState(false);
  const answered = !!feedback;
  const letterCount = tiles.length;

  /** The built answer, with the spaces back in. */
  function build(order: number[]): string {
    let next = 0;
    return slots.map(slot => {
      if (slot === null) return " ";
      const tileIndex = order[next++];
      return tileIndex === undefined ? "" : tiles.find(tile => tile.index === tileIndex)!.letter;
    }).join("");
  }

  function send(order: number[], revealed = false) {
    submit([{
      wordId: word.word.id,
      prompt: question.prompt,
      correctAnswer: question.correctAnswer,
      distractors: [],
      answer: revealed ? "" : build(order),
      hintsUsed,
      revealed,
    }]);
  }

  function place(tile: Tile) {
    if (answered || placed.includes(tile.index)) return;
    void Haptics.selectionAsync();
    const next = [...placed, tile.index];
    setPlaced(next);
    if (next.length === letterCount) send(next);
  }

  function removeFrom(position: number) {
    if (answered) return;
    setPlaced(placed.slice(0, position));
  }

  /** Keeps the correct beginning, drops the rest and places the next right letter. */
  function nextLetter() {
    const letters = slots.filter((slot): slot is string => slot !== null);
    let prefix = 0;
    while (prefix < placed.length && tiles.find(t => t.index === placed[prefix])!.letter.toLocaleLowerCase() === letters[prefix].toLocaleLowerCase()) {
      prefix++;
    }
    const kept = placed.slice(0, prefix);
    const wanted = letters[prefix];
    const tile = tiles.find(t => !kept.includes(t.index) && t.letter.toLocaleLowerCase() === wanted?.toLocaleLowerCase());
    setHintsUsed(h => h + 1);
    if (!tile) return;
    const next = [...kept, tile.index];
    setPlaced(next);
    if (next.length === letterCount) send(next);
  }

  const lifebuoys: Lifebuoy[] = [{key: "letter", icon: "bulb-outline", label: "Next letter", onPress: nextLetter}];
  if (word.word.definition_en) {
    lifebuoys.push({
      key: "definition", icon: "book-outline", label: "Definition", used: showDefinition,
      onPress: () => {
        setShowDefinition(true);
        setHintsUsed(h => h + 1);
      },
    });
  }

  const correct = answered && feedback[0]?.correct;
  let letterPosition = 0;

  return (
    <View style={styles.container}>
      <View style={styles.promptArea}>
        <PromptCard
          label={task.promptLanguage === "en" ? "English" : "Polish"}
          text={question.prompt}
          sub={showDefinition ? <ThemedText type="small" colorKey="accent_blue" style={{marginTop: 6}}>{word.word.definition_en}</ThemedText> : null}
        />
        <ThemedText type="small" colorKey="text_secondary" style={styles.instruction}>
          Build the {task.promptLanguage === "en" ? "Polish" : "English"} word. Tap a letter in the answer to undo.
        </ThemedText>
      </View>

      <View style={styles.slots}>
        {slots.map((slot, index) => {
          if (slot === null) return <View key={index} style={styles.gap}/>;
          const position = letterPosition++;
          const tileIndex = placed[position];
          const letter = tileIndex === undefined ? "" : tiles.find(t => t.index === tileIndex)!.letter;
          const borderColor = answered ? (correct ? colors.green : colors.red) : letter ? colors.accent_blue : colors.background_blue_3;
          return (
            <TouchableOpacity key={index} activeOpacity={0.7} disabled={answered || !letter}
                              onPress={() => removeFrom(position)}
                              style={[styles.slot, {borderBottomColor: borderColor, backgroundColor: colors.background_blue_2}]}>
              <ThemedText type="subtitle">{letter}</ThemedText>
            </TouchableOpacity>
          );
        })}
      </View>
      {/* Also after an answer accepted with a small mistake, so the right spelling sticks. */}
      {answered && (!correct || build(placed).toLocaleLowerCase() !== target.toLocaleLowerCase()) && (
        <ThemedText type="small" colorKey="text_secondary" style={styles.instruction}>
          Correct spelling: <ThemedText type="small" colorKey="green">{target}</ThemedText>
        </ThemedText>
      )}

      <View style={styles.tiles}>
        {tiles.map((tile, i) => {
          const used = placed.includes(tile.index);
          return (
            <FadeIn key={tile.index} delay={i * 30}>
              <TouchableOpacity activeOpacity={0.7} disabled={used || answered} onPress={() => place(tile)}
                                style={[styles.tile, {backgroundColor: colors.background_blue_3, opacity: used ? 0.25 : 1}]}>
                <ThemedText type="subtitle">{tile.letter}</ThemedText>
              </TouchableOpacity>
            </FadeIn>
          );
        })}
      </View>

      {!answered && <Lifebuoys items={lifebuoys} onReveal={() => send(placed, true)}/>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, gap: 18},
  promptArea: {flex: 1, justifyContent: "center", gap: 12},
  instruction: {textAlign: "center"},
  slots: {flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6},
  slot: {
    width: 34,
    height: 44,
    borderRadius: 8,
    borderBottomWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  gap: {width: 14},
  tiles: {flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8},
  tile: {
    width: 46,
    height: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
});
