import type {Language, SingleTask, Task} from "@/learning/engine";
import type {WordType} from "@/context/GlobalLearningContext";
import {normalizeAnswer} from "@/constants/speedMode";

/** What one word in a task asks: the text shown, the expected answer and the options (if any). */
export type QuestionSpec = {
  wordId: number
  prompt: string
  correctAnswer: string
  /** Shuffled answer options including the correct one (empty for typed / built answers). */
  options: string[]
}

export function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Correct answer + distractors without visually duplicate options (case/whitespace). */
export function buildOptions(correct: string, distractors: string[]): string[] {
  const seen = new Set<string>();
  return shuffle([correct, ...distractors].filter(option => {
    const key = normalizeAnswer(option);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }));
}

export function promptOf(word: WordType, language: Language): string {
  return language === "en" ? word.word.word_en : word.word.word_pl;
}

export function translationOf(word: WordType, language: Language): string {
  return language === "en" ? word.word.word_pl : word.word.word_en;
}

/** Wrong options in the language of the answer. */
function distractorsFor(word: WordType, answerLanguage: Language): string[] {
  return answerLanguage === "pl" ? word.similarPlWords : word.similarEnWords;
}

export function singleQuestion(task: SingleTask, word: WordType): QuestionSpec {
  const base = {wordId: word.word.id};
  switch (task.kind) {
    case "DEFINITION":
      // English definition → English word.
      return {
        ...base,
        prompt: word.word.definition_en ?? "",
        correctAnswer: word.word.word_en,
        options: buildOptions(word.word.word_en, word.similarEnWords),
      };
    case "INPUT":
      // Polish word → type the English word. Options are only used by the ABCD lifebuoy.
      return {
        ...base,
        prompt: word.word.word_pl,
        correctAnswer: word.word.word_en,
        options: buildOptions(word.word.word_en, word.similarEnWords),
      };
    case "BUILDING":
      return {
        ...base,
        prompt: promptOf(word, task.promptLanguage),
        correctAnswer: translationOf(word, task.promptLanguage),
        options: [],
      };
    default: {
      const answerLanguage: Language = task.promptLanguage === "en" ? "pl" : "en";
      const correct = translationOf(word, task.promptLanguage);
      return {
        ...base,
        prompt: promptOf(word, task.promptLanguage),
        correctAnswer: correct,
        options: buildOptions(correct, distractorsFor(word, answerLanguage)),
      };
    }
  }
}

/** One question per word of a pair task; the translations of the others are its distractors. */
export function pairQuestions(task: Extract<Task, { kind: "PAIR" }>, words: WordType[]): QuestionSpec[] {
  const translations = words.map(word => translationOf(word, task.promptLanguage));
  return words.map((word, index) => ({
    wordId: word.word.id,
    prompt: promptOf(word, task.promptLanguage),
    correctAnswer: translations[index],
    options: shuffle(translations),
  }));
}
