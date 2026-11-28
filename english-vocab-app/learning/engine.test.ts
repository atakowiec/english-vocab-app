/// <reference types="node" />
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  LearningEngine,
  MAX_ATTEMPTS,
  MIN_GAP,
  REQUIRED_IN_A_ROW_REVIEW,
  REQUIRED_STRONG_NEW,
  taskWordIds,
} from "./engine.ts";
import type { EngineWord, Task } from "./engine.ts";

/** Small deterministic PRNG (mulberry32) so runs are repeatable. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeWords(count: number, reviews = 0, extra: Partial<EngineWord> = {}): EngineWord[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    word_en: `word${i + 1}`,
    word_pl: `slowo${i + 1}`,
    definition_en: `definition ${i + 1}`,
    isReview: i < reviews,
    ...extra,
  }));
}

type Answerer = (task: Task, wordId: number) => boolean;

/** Plays the session to the end; returns every task shown. */
function play(engine: LearningEngine, answer: Answerer = () => true, limit = 2000): Task[] {
  const tasks: Task[] = [];
  for (let task = engine.nextTask(); task; task = engine.nextTask()) {
    tasks.push(task);
    assert.ok(tasks.length < limit, "session did not finish");
    engine.applyResult(
      task,
      taskWordIds(task).map((wordId) => {
        const correct = answer(task, wordId);
        return { wordId, correct, strong: correct };
      }),
    );
  }
  return tasks;
}

describe("LearningEngine", () => {
  it("finishes a session where everything is answered correctly", () => {
    const engine = new LearningEngine(makeWords(10), seeded(1));
    play(engine);
    assert.equal(engine.currentPhase, "DONE");
    assert.ok(engine.statuses().every((s) => s.status === "done"));
    assert.equal(engine.progress(), 1);
  });

  it("introduces every new word exactly once, in Pair, Test or Definition", () => {
    const engine = new LearningEngine(makeWords(10, 3), seeded(2));
    const tasks = play(engine);
    const intro = tasks.filter((t) => t.phase === "INTRO");
    const introduced = intro.flatMap(taskWordIds).sort((a, b) => a - b);

    assert.deepEqual(introduced, [4, 5, 6, 7, 8, 9, 10]);
    assert.ok(intro.every((t) => ["PAIR", "TEST", "DEFINITION"].includes(t.kind)));
    assert.ok(intro.some((t) => t.kind === "PAIR"), "7 new words should give at least one pair");
    // INTRO comes before everything else.
    const firstOther = tasks.findIndex((t) => t.phase !== "INTRO");
    assert.ok(tasks.slice(firstOther).every((t) => t.phase !== "INTRO"));
  });

  it("skips INTRO when every word is a review", () => {
    const engine = new LearningEngine(makeWords(5, 5), seeded(3));
    assert.equal(engine.currentPhase, "PRACTICE");
    assert.ok(play(engine).every((t) => t.phase !== "INTRO"));
  });

  it("shows every word in every practice mode it supports", () => {
    const engine = new LearningEngine(makeWords(6), seeded(4));
    const tasks = play(engine);
    for (let id = 1; id <= 6; id++) {
      const modes = new Set(tasks.filter((t) => t.phase === "PRACTICE" && taskWordIds(t).includes(id)).map((t) => t.kind));
      for (const mode of ["TEST", "DEFINITION", "INPUT", "BUILDING"]) {
        assert.ok(modes.has(mode as Task["kind"]), `word ${id} missed ${mode}`);
      }
    }
  });

  it("never uses Definition mode for words without a definition", () => {
    const engine = new LearningEngine(makeWords(8, 0, { definition_en: null }), seeded(5));
    assert.ok(play(engine).every((t) => t.kind !== "DEFINITION"));
  });

  it("only uses Building mode when an answer fits the tiles", () => {
    const words = makeWords(4, 0, { word_en: "an extremely long english phrase", word_pl: "bardzo długie polskie wyrażenie" });
    const engine = new LearningEngine(words, seeded(6));
    assert.ok(play(engine).every((t) => t.kind !== "BUILDING"));
  });

  it(`needs ${REQUIRED_STRONG_NEW} strong answers for a new word and ignores hinted ones`, () => {
    const engine = new LearningEngine(makeWords(1), seeded(7));
    let strongGiven = 0;
    for (let task = engine.nextTask(); task && task.phase !== "SPEED_CHECK"; task = engine.nextTask()) {
      // Alternate: correct with a hint (weak), then correct without help.
      const strong = engine.words.get(1)!.attempts % 2 === 1;
      if (strong) strongGiven++;
      engine.applyResult(task, [{ wordId: 1, correct: true, strong }]);
    }
    const state = engine.words.get(1)!;
    assert.ok(state.strongCorrect >= REQUIRED_STRONG_NEW);
    assert.equal(state.strongCorrect, strongGiven);
    assert.ok(state.practiceDone);
  });

  it(`needs ${REQUIRED_IN_A_ROW_REVIEW} correct answers in a row for a review`, () => {
    const engine = new LearningEngine(makeWords(1, 1), seeded(8));
    const pattern = [true, false, true, true, true, true, true, true];
    let i = 0;
    for (let task = engine.nextTask(); task && task.phase === "PRACTICE"; task = engine.nextTask()) {
      const correct = pattern[i++] ?? true;
      engine.applyResult(task, [{ wordId: 1, correct, strong: correct }]);
    }
    const state = engine.words.get(1)!;
    assert.ok(state.inARow >= REQUIRED_IN_A_ROW_REVIEW);
    assert.ok(state.practiceDone);
  });

  it("repeats the speed check until the word is answered correctly", () => {
    const engine = new LearningEngine(makeWords(3), seeded(9));
    let speedFails = 0;
    const tasks = play(engine, (task) => {
      if (task.phase !== "SPEED_CHECK") return true;
      if (speedFails < 2) {
        speedFails++;
        return false;
      }
      return true;
    });
    const speed = tasks.filter((t) => t.phase === "SPEED_CHECK");
    assert.equal(speed.length, 3 + 2);
    assert.ok(engine.statuses().every((s) => s.status === "done"));
  });

  it(`stops repeating a word after ${MAX_ATTEMPTS} attempts and skips its speed check`, () => {
    const engine = new LearningEngine(makeWords(4), seeded(10));
    const tasks = play(engine, (_task, wordId) => wordId !== 2); // word 2 is always wrong

    const word2 = tasks.filter((t) => taskWordIds(t).includes(2));
    assert.ok(word2.length <= MAX_ATTEMPTS);
    assert.ok(tasks.every((t) => t.phase !== "SPEED_CHECK" || taskWordIds(t)[0] !== 2));
    assert.equal(engine.statusOf(2), "struggling");
    assert.equal(engine.currentPhase, "DONE");
  });

  it("keeps the same word apart when there are enough words", () => {
    const engine = new LearningEngine(makeWords(10), seeded(11));
    const practice = play(engine, () => true).filter((t) => t.phase === "PRACTICE");
    for (let i = 1; i < practice.length; i++) {
      if (practice[i].kind === "PAIR") continue; // a pair mixes whatever is open
      const id = taskWordIds(practice[i])[0];
      const window = practice.slice(Math.max(0, i - MIN_GAP), i).flatMap(taskWordIds);
      // Near the end only a few words are open, so a repeat is fine once at most MIN_GAP are left.
      if (window.includes(id)) {
        const remaining = new Set(practice.slice(i).flatMap(taskWordIds)).size;
        assert.ok(remaining <= MIN_GAP, `word ${id} repeated too soon at task ${i}`);
      }
    }
  });

  it("never shows the same word twice in a row while others are open", () => {
    const engine = new LearningEngine(makeWords(5), seeded(12));
    const tasks = play(engine, () => true).filter((t) => t.kind !== "PAIR");
    for (let i = 1; i < tasks.length; i++) {
      const same = taskWordIds(tasks[i])[0] === taskWordIds(tasks[i - 1])[0];
      if (same) {
        const left = new Set(tasks.slice(i).map((t) => taskWordIds(t)[0])).size;
        assert.equal(left, 1, `back-to-back repeat at task ${i} with ${left} words left`);
      }
    }
  });

  it("markKnown skips INTRO for that word and switches it to answers in a row", () => {
    const engine = new LearningEngine(makeWords(6), seeded(13));
    assert.equal(engine.markKnown(3), true);
    assert.equal(engine.markKnown(3), false); // already known

    const tasks = play(engine);
    assert.ok(tasks.filter((t) => t.phase === "INTRO").every((t) => !taskWordIds(t).includes(3)));
    const practice3 = tasks.filter((t) => t.phase === "PRACTICE" && taskWordIds(t).includes(3));
    assert.ok(practice3.length >= 1);
    assert.equal(engine.statusOf(3), "done");
  });

  it("markKnown is refused for reviews", () => {
    const engine = new LearningEngine(makeWords(3, 1), seeded(14));
    assert.equal(engine.markKnown(1), false);
  });

  it("ignores a result for a task that is not current", () => {
    const engine = new LearningEngine(makeWords(2), seeded(15));
    const first = engine.nextTask()!;
    engine.applyResult(first, taskWordIds(first).map((wordId) => ({ wordId, correct: true, strong: true })));
    const attempts = engine.words.get(taskWordIds(first)[0])!.attempts;
    engine.applyResult(first, taskWordIds(first).map((wordId) => ({ wordId, correct: true, strong: true })));
    assert.equal(engine.words.get(taskWordIds(first)[0])!.attempts, attempts);
  });

  it("returns the same task until a result is applied", () => {
    const engine = new LearningEngine(makeWords(4), seeded(16));
    assert.equal(engine.nextTask(), engine.nextTask());
  });

  it("always finishes, whatever the answers", () => {
    for (let seed = 100; seed < 130; seed++) {
      const rng = seeded(seed);
      const engine = new LearningEngine(makeWords(20, seed % 7), seeded(seed));
      play(engine, () => rng() < 0.6);
      assert.equal(engine.currentPhase, "DONE", `seed ${seed}`);
    }
  });

  it("handles an empty session", () => {
    const engine = new LearningEngine([], seeded(17));
    assert.equal(engine.nextTask(), null);
    assert.equal(engine.currentPhase, "DONE");
  });
});
