/**
 * Learning Mode session engine: decides which task comes next and when a word is done.
 *
 * Plain TypeScript with no React or app imports, so it can be unit tested with `npm test`.
 * The server mirrors the "learned" rules (see LearningProgressService) and has the final say;
 * the engine only decides what to show.
 *
 * A session has three phases:
 *  1. INTRO – each new word appears once in Pair, Test or Definition mode (reviews skip this).
 *  2. PRACTICE – words rotate through every practice mode until each reaches its target:
 *     new words need REQUIRED_STRONG_NEW correct answers, reviews (and words marked
 *     "I already know this") need REQUIRED_IN_A_ROW_REVIEW correct answers in a row.
 *  3. SPEED_CHECK – every word gets one timed question and comes back until it is answered.
 */

export type SubMode = "PAIR" | "TEST" | "DEFINITION" | "INPUT" | "BUILDING" | "SPEED_TEST";
export type Phase = "INTRO" | "PRACTICE" | "SPEED_CHECK" | "DONE";
export type Language = "en" | "pl";

export type EngineWord = {
  id: number;
  word_en: string;
  word_pl: string;
  definition_en?: string | null;
  /** Learned before; skips INTRO and needs answers in a row. */
  isReview: boolean;
  /** Correct answers per mode from earlier sessions (server), used to pick the least practised mode. */
  modeStats?: Partial<Record<SubMode, number>>;
};

type TaskBase = { id: number; phase: Exclude<Phase, "DONE"> };
export type PairTask = TaskBase & { kind: "PAIR"; wordIds: number[]; promptLanguage: Language };
export type SingleTask = TaskBase & {
  kind: Exclude<SubMode, "PAIR">;
  wordId: number;
  /** Language of the word shown (DEFINITION always shows the English definition and expects Polish). */
  promptLanguage: Language;
};
export type Task = PairTask | SingleTask;

export type TaskResult = {
  wordId: number;
  correct: boolean;
  /** Correct without lifebuoys or "Show answer"; only strong answers count towards the targets. */
  strong: boolean;
};

export type WordStatus = "new" | "learning" | "struggling" | "done";

export type WordState = {
  word: EngineWord;
  known: boolean;
  attempts: number;
  strongCorrect: number;
  inARow: number;
  wrong: number;
  seenModes: Partial<Record<SubMode, number>>;
  /** Like seenModes, but only PRACTICE tasks: every practice mode must be seen there. */
  practiceModes: Partial<Record<SubMode, number>>;
  introDone: boolean;
  introFailed: boolean;
  practiceDone: boolean;
  speedPassed: boolean;
  /** Gave up on it this session (MAX_ATTEMPTS reached). */
  struggled: boolean;
};

export const REQUIRED_STRONG_NEW = 3;
export const REQUIRED_IN_A_ROW_REVIEW = 2;
/** Practice tasks after which a word stops repeating (counted as struggled). */
export const MAX_ATTEMPTS = 12;
/** Try to keep at least this many other tasks between two tasks with the same word. */
export const MIN_GAP = 3;
export const PAIR_SIZE = 4;
/** Words that failed INTRO get one of the easier modes this often. */
export const EASY_MODE_BIAS = 0.7;
/** Longest answer (and most words) the letter-building mode is used for. */
export const MAX_BUILDING_LENGTH = 16;
export const MAX_BUILDING_WORDS = 2;

const PRACTICE_MODES: SubMode[] = ["TEST", "DEFINITION", "INPUT", "BUILDING"];
const EASY_MODES: SubMode[] = ["PAIR", "TEST", "DEFINITION"];

export function hasDefinition(word: EngineWord): boolean {
  return !!word.definition_en && word.definition_en.trim().length > 0;
}

/** Can the letters of `answer` be laid out as tiles? */
export function fitsBuilding(answer: string): boolean {
  const trimmed = answer.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_BUILDING_LENGTH && trimmed.split(/\s+/).length <= MAX_BUILDING_WORDS;
}

export class LearningEngine {
  readonly words: Map<number, WordState>;
  private readonly order: number[];
  private phase: Phase;
  private taskCounter = 0;
  private readonly introQueue: Task[] = [];
  private speedQueue: number[] = [];
  /** Word ids of the latest tasks (one entry per task), newest last. */
  private readonly recent: number[][] = [];
  private current: Task | null = null;
  private readonly rng: () => number;

  constructor(words: EngineWord[], rng: () => number = Math.random) {
    this.rng = rng;
    this.order = words.map((word) => word.id);
    this.words = new Map(words.map((word) => [word.id, newWordState(word)]));
    this.buildIntro();
    this.phase = this.introQueue.length ? "INTRO" : "PRACTICE";
  }

  get currentPhase(): Phase {
    return this.phase;
  }

  get currentTask(): Task | null {
    return this.current;
  }

  /** The next task, or null when the session is over. Calling it again returns the same task until a result is applied. */
  nextTask(): Task | null {
    if (this.current) return this.current;
    this.current = this.pickTask();
    return this.current;
  }

  /** Records what happened in the current task and moves on. */
  applyResult(task: Task, results: TaskResult[]): void {
    if (!this.current || this.current.id !== task.id) return; // stale or repeated result
    this.current = null;

    for (const result of results) {
      const state = this.words.get(result.wordId);
      if (!state) continue;

      state.attempts++;
      state.seenModes[task.kind] = (state.seenModes[task.kind] ?? 0) + 1;
      if (task.phase === "PRACTICE") state.practiceModes[task.kind] = (state.practiceModes[task.kind] ?? 0) + 1;
      if (result.strong) {
        state.strongCorrect++;
        state.inARow++;
      } else {
        state.inARow = 0;
      }
      if (!result.correct) state.wrong++;

      if (task.phase === "INTRO") {
        state.introDone = true;
        state.introFailed = !result.strong;
      } else if (task.phase === "SPEED_CHECK") {
        if (result.strong) state.speedPassed = true;
        else this.speedQueue.push(state.word.id); // comes back at the end
      }

      this.updatePracticeDone(state);
    }
    this.remember(taskWordIds(task));
  }

  /**
   * "I already know this" for a new word: it skips INTRO and only needs answers in a row.
   * Returns false if the word can't be marked (not new, or already practised).
   */
  markKnown(wordId: number): boolean {
    const state = this.words.get(wordId);
    if (!state || state.word.isReview || state.known || state.attempts > 0) return false;

    state.known = true;
    state.introDone = true;
    // Drop it from upcoming intro tasks (single tasks go, pairs keep their other words).
    for (let i = this.introQueue.length - 1; i >= 0; i--) {
      const task = this.introQueue[i];
      if (task.kind === "PAIR") {
        const rest = task.wordIds.filter((id) => id !== wordId);
        if (rest.length !== task.wordIds.length) {
          this.introQueue.splice(i, 1, ...rest.map((id) => this.introSingle(id)));
        }
      } else if (task.wordId === wordId) {
        this.introQueue.splice(i, 1);
      }
    }
    if (this.current && taskWordIds(this.current).includes(wordId)) this.current = null;
    return true;
  }

  isNewWord(wordId: number): boolean {
    const state = this.words.get(wordId);
    return !!state && !state.word.isReview && !state.known;
  }

  statusOf(wordId: number): WordStatus {
    const state = this.words.get(wordId);
    if (!state) return "new";
    if (state.speedPassed) return "done";
    if (state.struggled || state.wrong >= 2) return "struggling";
    return state.attempts > 0 ? "learning" : "new";
  }

  /** Words in the original order, for the progress indicator. */
  statuses(): { wordId: number; status: WordStatus; current: boolean }[] {
    const currentIds = this.current ? taskWordIds(this.current) : [];
    return this.order.map((wordId) => ({ wordId, status: this.statusOf(wordId), current: currentIds.includes(wordId) }));
  }

  /** Share of the session done, 0–1 (rough: words through the speed check, plus practice progress). */
  progress(): number {
    if (!this.order.length) return 1;
    let total = 0;
    for (const state of this.words.values()) {
      if (state.speedPassed || state.struggled) total += 1;
      else if (state.practiceDone) total += 0.8;
      else total += 0.8 * Math.min(1, state.attempts / (PRACTICE_MODES.length + 1));
    }
    return Math.min(1, total / this.order.length);
  }

  // --- task selection ---------------------------------------------------------------------

  private pickTask(): Task | null {
    if (this.phase === "INTRO") {
      const task = this.introQueue.shift();
      if (task) return task;
      this.phase = "PRACTICE";
    }

    if (this.phase === "PRACTICE") {
      const task = this.pickPracticeTask();
      if (task) return task;
      this.phase = "SPEED_CHECK";
      this.speedQueue = this.shuffle(this.order.filter((id) => !this.words.get(id)!.struggled));
    }

    if (this.phase === "SPEED_CHECK") {
      const wordId = this.pickSpeedWord();
      if (wordId !== undefined) {
        return { id: this.nextId(), phase: "SPEED_CHECK", kind: "SPEED_TEST", wordId, promptLanguage: this.randomLanguage() };
      }
      this.phase = "DONE";
    }

    return null;
  }

  private pickSpeedWord(): number | undefined {
    if (!this.speedQueue.length) return undefined;
    // Avoid asking the same word twice in a row when there is another one waiting.
    const last = this.recent[this.recent.length - 1] ?? [];
    const index = this.speedQueue.length > 1 && last.includes(this.speedQueue[0]) ? 1 : 0;
    return this.speedQueue.splice(index, 1)[0];
  }

  private pickPracticeTask(): Task | null {
    const open = [...this.words.values()].filter((state) => !state.practiceDone && !state.struggled);
    if (!open.length) return null;

    const state = this.pickPracticeWord(open);
    const mode = this.pickMode(state, open.length);

    if (mode === "PAIR") {
      const others = this.spaced(open.filter((other) => other !== state))
        .slice(0, PAIR_SIZE - 1)
        .map((other) => other.word.id);
      return { id: this.nextId(), phase: "PRACTICE", kind: "PAIR", wordIds: this.shuffle([state.word.id, ...others]), promptLanguage: this.randomLanguage() };
    }

    return { id: this.nextId(), phase: "PRACTICE", kind: mode, wordId: state.word.id, promptLanguage: this.languageFor(state.word, mode) };
  }

  /** The open word seen longest ago (and with the fewest attempts), keeping repeats apart. */
  private pickPracticeWord(open: WordState[]): WordState {
    return this.spaced(open)[0];
  }

  /** `states` ordered so that recently seen words come last, then by attempts, then randomly. */
  private spaced(states: WordState[]): WordState[] {
    const gap = (state: WordState) => {
      for (let i = this.recent.length - 1; i >= 0; i--) {
        if (this.recent[i].includes(state.word.id)) return this.recent.length - 1 - i; // tasks since it was shown
      }
      return Infinity;
    };
    const tiebreak = new Map(states.map((state) => [state, this.rng()]));

    return [...states].sort((a, b) => {
      const aClose = gap(a) < MIN_GAP;
      const bClose = gap(b) < MIN_GAP;
      if (aClose !== bClose) return aClose ? 1 : -1;
      if (aClose && bClose && gap(a) !== gap(b)) return gap(b) - gap(a); // longest ago first
      if (a.attempts !== b.attempts) return a.attempts - b.attempts;
      return tiebreak.get(a)! - tiebreak.get(b)!;
    });
  }

  private pickMode(state: WordState, openCount: number): SubMode {
    const allowed = this.allowedModes(state.word).filter((mode) => mode !== "PAIR" || openCount >= PAIR_SIZE);

    let candidates = allowed;
    if (state.introFailed && this.rng() < EASY_MODE_BIAS) {
      const easy = allowed.filter((mode) => EASY_MODES.includes(mode));
      if (easy.length) candidates = easy;
    }

    // Least seen in this session first, then least practised in earlier sessions.
    const score = (mode: SubMode) => (state.practiceModes[mode] ?? 0) * 1000 + (state.word.modeStats?.[mode] ?? 0);
    const best = Math.min(...candidates.map(score));
    const top = candidates.filter((mode) => score(mode) === best);
    return top[Math.floor(this.rng() * top.length)];
  }

  /** Practice modes this word can be shown in (PAIR is added when enough words are open). */
  allowedModes(word: EngineWord): SubMode[] {
    const modes: SubMode[] = ["PAIR"];
    for (const mode of PRACTICE_MODES) {
      if (mode === "DEFINITION" && !hasDefinition(word)) continue;
      if (mode === "BUILDING" && !fitsBuilding(word.word_en) && !fitsBuilding(word.word_pl)) continue;
      modes.push(mode);
    }
    return modes;
  }

  private languageFor(word: EngineWord, mode: SubMode): Language {
    switch (mode) {
      case "DEFINITION":
        return "en"; // English definition → Polish word
      case "INPUT":
        return "pl"; // Polish word → type the English word
      case "BUILDING": {
        // The answer is the translation of the prompt, so it must fit the tiles.
        const enAnswerFits = fitsBuilding(word.word_en); // prompt pl
        const plAnswerFits = fitsBuilding(word.word_pl); // prompt en
        if (enAnswerFits && plAnswerFits) return this.randomLanguage();
        return enAnswerFits ? "pl" : "en";
      }
      default:
        return this.randomLanguage();
    }
  }

  private updatePracticeDone(state: WordState): void {
    if (state.practiceDone) return;

    const needsRow = state.word.isReview || state.known;
    const targetMet = needsRow ? state.inARow >= REQUIRED_IN_A_ROW_REVIEW : state.strongCorrect >= REQUIRED_STRONG_NEW;
    const allModesSeen = this.allowedModes(state.word)
      .filter((mode) => mode !== "PAIR")
      .every((mode) => (state.practiceModes[mode] ?? 0) > 0);

    if (targetMet && allModesSeen) state.practiceDone = true;
    else if (state.attempts >= MAX_ATTEMPTS) state.struggled = true;
  }

  // --- intro ------------------------------------------------------------------------------

  private buildIntro(): void {
    const fresh = this.shuffle(this.order.filter((id) => !this.words.get(id)!.word.isReview));
    let i = 0;
    for (; i + PAIR_SIZE <= fresh.length; i += PAIR_SIZE) {
      this.introQueue.push({
        id: this.nextId(),
        phase: "INTRO",
        kind: "PAIR",
        wordIds: fresh.slice(i, i + PAIR_SIZE),
        promptLanguage: this.randomLanguage(),
      });
    }
    for (const id of fresh.slice(i)) this.introQueue.push(this.introSingle(id));

    // Mix pairs and singles so the intro doesn't feel like one long block of the same mode.
    this.introQueue.splice(0, this.introQueue.length, ...this.shuffle(this.introQueue));
    for (const state of this.words.values()) if (state.word.isReview) state.introDone = true;
  }

  private introSingle(wordId: number): SingleTask {
    const word = this.words.get(wordId)!.word;
    const kind = hasDefinition(word) && this.rng() < 0.5 ? "DEFINITION" : "TEST";
    return { id: this.nextId(), phase: "INTRO", kind, wordId, promptLanguage: this.languageFor(word, kind) };
  }

  // --- helpers ----------------------------------------------------------------------------

  private remember(wordIds: number[]): void {
    this.recent.push(wordIds);
    if (this.recent.length > 50) this.recent.shift();
  }

  private nextId(): number {
    return ++this.taskCounter;
  }

  private randomLanguage(): Language {
    return this.rng() < 0.5 ? "en" : "pl";
  }

  private shuffle<T>(items: T[]): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
}

export function taskWordIds(task: Task): number[] {
  return task.kind === "PAIR" ? task.wordIds : [task.wordId];
}

function newWordState(word: EngineWord): WordState {
  return {
    word,
    known: false,
    attempts: 0,
    strongCorrect: 0,
    inARow: 0,
    wrong: 0,
    seenModes: {},
    practiceModes: {},
    introDone: false,
    introFailed: false,
    practiceDone: false,
    speedPassed: false,
    struggled: false,
  };
}
