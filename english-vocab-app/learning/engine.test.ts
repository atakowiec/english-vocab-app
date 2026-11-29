/// <reference types="node" />
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  LearningEngine,
  MAX_ATTEMPTS,
  MIN_GAP,
  SLOT_MODES,
  taskWordIds,
} from "./engine.ts";
import type { EngineWord, SingleTask as SingleTaskT, Task } from "./engine.ts";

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

  it("gives every word exactly two practice tasks: slot A then slot B, in different modes", () => {
    const engine = new LearningEngine(makeWords(8, 3), seeded(4));
    const tasks = play(engine);
    for (let id = 1; id <= 8; id++) {
      const practice = tasks.filter((t) => t.phase === "PRACTICE" && taskWordIds(t).includes(id)) as SingleTaskT[];
      assert.equal(practice.length, 2, `word ${id} had ${practice.length} practice tasks`);
      assert.equal(practice[0].slot, "A");
      assert.ok(SLOT_MODES.A.includes(practice[0].kind), `word ${id} slot A used ${practice[0].kind}`);
      assert.equal(practice[1].slot, "B");
      assert.ok(SLOT_MODES.B.includes(practice[1].kind), `word ${id} slot B used ${practice[1].kind}`);
      assert.notEqual(practice[0].kind, practice[1].kind);
    }
  });

  it("never uses Pair mode in practice", () => {
    const engine = new LearningEngine(makeWords(12), seeded(18));
    assert.ok(play(engine).every((t) => t.phase !== "PRACTICE" || t.kind !== "PAIR"));
  });

  it("repeats a failed slot, in another mode of the same slot when possible", () => {
    const engine = new LearningEngine(makeWords(4, 4), seeded(19));
    let failedFirst = false;
    const tasks = play(engine, (task, wordId) => {
      if (wordId === 1 && task.phase === "PRACTICE" && !failedFirst) {
        failedFirst = true;
        return false;
      }
      return true;
    });
    const practice = tasks.filter((t) => t.phase === "PRACTICE" && taskWordIds(t).includes(1)) as SingleTaskT[];
    assert.equal(practice.length, 3);
    assert.deepEqual(practice.map((t) => t.slot), ["A", "A", "B"]);
    assert.notEqual(practice[0].kind, practice[1].kind);
    assert.equal(engine.statusOf(1), "done");
  });

  it("does not pass a slot with a hinted answer", () => {
    const engine = new LearningEngine(makeWords(1, 1), seeded(7));
    const first = engine.nextTask()!;
    engine.applyResult(first, [{ wordId: 1, correct: true, strong: false }]);
    assert.equal(engine.words.get(1)!.slots.A, null);
    const second = engine.nextTask() as SingleTaskT;
    assert.equal(second.slot, "A");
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

  it("markKnown skips INTRO for that word and keeps the two practice tasks", () => {
    const engine = new LearningEngine(makeWords(6), seeded(13));
    assert.equal(engine.markKnown(3), true);
    assert.equal(engine.markKnown(3), false); // already known

    const tasks = play(engine);
    assert.ok(tasks.filter((t) => t.phase === "INTRO").every((t) => !taskWordIds(t).includes(3)));
    const practice3 = tasks.filter((t) => t.phase === "PRACTICE" && taskWordIds(t).includes(3));
    assert.equal(practice3.length, 2);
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
