# Learning Mode – Implementation Plan

This plan turns the design in [LearnEnglish.md](LearnEnglish.md) into working code, starting from what is already on
`master` (after the `feat/learn-mode` merge, `8437b3a`). It is split into phases that can each be merged on their own;
every phase ends with something you can run and test.

> **Revision 2026-11-29 – new learning flow and review schedule.** PRACTICE is now two tasks per word (slot A: Test or
> Definition, slot B: Definition, Input or Building; a failed slot repeats) instead of "every mode + 3 strong / 2 in a
> row". Reviews now happen after 3–7, 14–21 and 60 days, then the word is mastered for good. The sections below are
> updated to match; implemented in `learning/engine.ts` and `learning-progress.service.ts`.

---

## 0. Where we are today

### Already built

| Area | What exists | Where |
|---|---|---|
| Sessions | `LearningSession` entity, `startSession(mode)` / `endSession(id)` mutations, one active session per user | `english-vocab-backend/src/learn-status/` |
| Answers | `saveAnswers(sessionId, answers)`: server-side scoring (`scoreAnswer`), idempotent per `(session, questionIndex)`, batch + rate limits, sub-mode check per session type | `learning.service.ts` |
| Sub-modes enum | `BUILDING, DEFINITION, INPUT, PAIR, SPEED_TEST` | `src/app.types.ts` |
| Word selection | `getWords(mode)` – **20 random words** from the cached pool for *both* modes (`// todo` for learning) | `learning.service.ts#getWords`, `words.service.ts#getNextWords` |
| Stats | XP, streak, learned today/week/month/year, Speed Test progress | `user-data.service.ts` |
| Client engine | `GlobalLearningContext`: session start, word queue, `recordAnswer` (batched, retried, flushed on background) | `english-vocab-app/context/GlobalLearningContext.tsx` |
| Speed Test | Full game on top of the engine | `context/SpeedModeContext.tsx`, `components/speed-mode/*` |
| Learning lobby | Start screen → `startSession("LEARNING")` | `app/(app)/modes/learning-mode-lobby.tsx` |
| Learning screens (WIP) | `PairModeScreen` + drag & drop board, `DefinitionModeScreen`, `InputModeScreen`, `WordsIndicator` (static) | `components/learning-mode/*` |

### Gaps

- `LearningMode.tsx` always renders `PairModeScreen`; nothing switches between modes or moves to the next task.
- None of the learning screens call `recordAnswer`, so learning answers are never saved.
- There is no per-user, per-word progress (learned? which review stage? when is it due?). Everything would have to be
  recomputed from raw `LearnEntry` rows.
- No spaced-repetition scheduling, no review flow, no session recap.
- Test mode `[3]` and Word building `[6]` don't exist as learning screens; there is no `TEST` sub-mode.
- No lifebuoys or "show answer" in any screen.
- `WordsIndicator` shows 20 hard-coded colours.
- `DragDropBoard` has lint errors (refs read during render, setState in effects, `getInitialPosition` used before it is
  declared).

### Where the design doc and the existing code disagree (decide before Phase 3)

| Mode | LearnEnglish.md says | Code does now | Proposal |
|---|---|---|---|
| `[1]` Definition | definition → guess the **Polish** word | definition → pick the **English** word | Keep the code's version (the definition is English, so the answer is too); offer the Polish answer as a later variant |
| `[2]` Input | Polish word → fill a **blank in an English phrase** | Polish word + definition → type the English word | Do the blank-in-example version when the word has an example containing it; fall back to the current version otherwise |
| `[4]` Pair | 4 English words + 4 translations | 4 words, drag translations onto them | Same thing, keep it |

---

## 1. Core concepts (shared vocabulary for the rest of the plan)

- **Session**: one run of Learning Mode with **10, 15 or 20 words** (picked in the lobby, default 20).
- **New word**: the user has no progress for it yet (`stage = 0`).
- **Review word**: learned before and now due (`nextReviewAt <= now`).
- **Task**: one thing on screen. Most tasks cover one word; a Pair task covers 4.
- **Stage** (spaced repetition, from the "Review flow" section of the doc):

| Stage | Meaning | Next due after it is passed |
|---|---|---|
| 0 | new / not learned | – |
| 1 | learned in a session (first appearance) | first review after +3–7 days |
| 2 | first review passed (or new word marked "I already know this") | second review after +14–21 days |
| 3 | second review passed | third, final review after +60 days |
| 4 | third review passed → **mastered** | never shown again |

Every interval is counted from the session that reached the stage, so the second review is 14–21 days after the
first review, not after the first session.

A word that fails its review (practice slots or speed check not passed, e.g. the session was quit after a wrong answer
or the 12-attempt cap was hit) drops back one stage (minimum 1) and is due again the next day.

- **Strong vs weak correct**: correct without help is *strong*. Correct after using a lifebuoy is *weak*: it is saved
  but doesn't count towards "learned". "Show answer" always counts as wrong.

---

## 2. Phases

### Phase 1 – Backend: word progress and scheduling

**Goal:** the server knows, per user and word, the stage, when it's due and how often each sub-mode was answered
correctly. It updates this from scored answers.

1. **Add the `TEST` sub-mode** to `LearningSubMode` (`src/app.types.ts`), allowed only in `LEARNING` sessions (it is
   already covered by `Object.values(LearningSubMode)` in `ALLOWED_SUB_MODES`).
2. **New entity `WordProgress`** (`src/learn-status/entity/word-progress.entity.ts`):
   - `user` (FK) and `word` (FK), unique together
   - `stage: number` (0–4), `nextReviewAt: Date | null`, `lastSeenAt: Date`
   - `modeStats: json`, e.g. `{ PAIR: { correct: 2, wrong: 1 }, ... }`, used to pick "the mode this word has been
     practised least in" (the doc's "field in the database for each learning mode")
   - `lapses: number` (how many times a review failed)
   - indexes: `(user, nextReviewAt)` for "what is due" and `(user, stage)` for stats
   - register it in `app.module.ts` and `learning.module.ts`
3. **Extend `GivenAnswerInput`** with
   - `hintsUsed: Int = 0`
   - `revealed: Boolean = false` ("show answer" was pressed)
   - `phase: LearningPhase` (`INTRO | PRACTICE | SPEED_CHECK`), stored on `LearnEntry` so the session can be evaluated
     afterwards

   Score as today, then `strong = correct && hintsUsed === 0 && !revealed`. Store `hintsUsed`, `revealed` and `phase`
   on `LearnEntry`.
4. **Session evaluation** – new `LearningProgressService.evaluateSession(session)`:
   - Load the session's `LearnEntry` rows grouped by word.
   - A word is **passed** in the session if it has a strong-correct `SPEED_CHECK` answer *and* passed both practice
     slots: one strong PRACTICE answer in `TEST`/`DEFINITION` and a second, different strong PRACTICE answer in
     `DEFINITION`/`INPUT`/`BUILDING` (`passedPracticeSlots`, see the engine rules in Phase 2). Otherwise it is
     **struggled**.
   - New word passed → stage 1, due in `random(3, 7)` days ("already known" → stage 2, due in `random(14, 21)` days).
   - Review word passed → stage + 1, due according to the table above (stage 4 → `nextReviewAt = null`, mastered).
   - Review word struggled → `stage = max(1, stage - 1)`, `lapses + 1`, due tomorrow.
   - New word struggled → stays stage 0 (it gets offered again in a later session).
   - Update `modeStats` from every answer.
   - Run it in one transaction and mark the session `evaluated = true` (new column) so it never runs twice.
5. **When evaluation runs**:
   - in `endSession` (the normal path)
   - in `startSession` for any older session that is still unevaluated (app killed, phone died)
   - not after every `saveAnswers` batch: it is cheaper, and a half-finished session shouldn't move stages
6. **`endSession` returns a recap** instead of `Boolean` (a new `SessionSummaryDto`):
   - `learned: [WordEntity]`, `struggled: [WordEntity]`
   - `scheduled: [{ word, stage, nextReviewAt }]`
   - `correctAnswers`, `allAnswers`, `expGained`
   - this needs a client codegen update; the Speed Test `finishSession` can ignore the result
7. **Remove `WordLearnStatusDto` from learning words** once `progress` (Phase 1.8) replaces it, or keep it for Speed
   Test only.
8. **Learning word selection** – `WordsService.getLearningWords(user)`:
   - due reviews first: `WordProgress where user = :u and stage between 1 and 3 and nextReviewAt <= now order by
     nextReviewAt limit 12` (cap reviews so every session has some new words; make 12 a constant)
   - fill up to 20 with new words from the cached `WordPool`, skipping words that already have progress, reported
     words and banned words (reuse `pickQuestions` with an extended exclusion set)
   - if there aren't enough new words, fill with more due reviews, then with stage-1 words that are not due yet
   - return `GameWord` with a new `progress { stage, isReview, modeStats }` field instead of `wordLearnStatus`
   - make `learning.service.ts#getWords` call it for `LearningMode.LEARNING`; Speed Test keeps `getNextWords`
9. **User data**: add `learningProgress { newAvailable, dueToday, inReview, mastered }` to `UserDataDto` so the home
   screen and lobby can show "8 words to review today".
10. **Tests** (`learning-progress.service.spec.ts`, plus `words.service.spec.ts`):
    - stage transitions for new/review × passed/struggled, including stage 4 (mastered, no date) and the minimum of 1
   - `passedPracticeSlots`: one answer can't pass both slots, INTRO answers don't count
    - weak and revealed answers don't count as strong
    - evaluation is idempotent (`evaluated` flag)
    - selection: reviews first and capped, new words fill up, banned and reported words are excluded, short pools
      still return a session
11. **DB note:** `synchronize` only runs in development. Before production this needs real TypeORM migrations; at the
    latest, add a migration for `WordProgress` and the new `LearnEntry` columns here.

**Done when:** you can start a learning session in GraphQL, save answers, call `endSession`, get a recap back, see
`WordProgress` rows with the right stages and due dates, and the next `getWords(LEARNING)` puts due reviews first.

---

### Phase 2 – Client: the session engine (pure logic, no UI)

**Goal:** one testable module decides what the user sees next. The screens only render a task and report the result.

1. **New module** `english-vocab-app/learning/engine.ts` (plain TypeScript, no React):

   ```ts
   type Phase = "INTRO" | "PRACTICE" | "SPEED_CHECK" | "DONE"
   type Task =
     | { kind: "PAIR"; words: LearningWord[] }               // 4 words
     | { kind: "TEST" | "DEFINITION" | "INPUT" | "BUILDING" | "SPEED_TEST"; word: LearningWord; promptLanguage: "en" | "pl" }
   type WordState = {
     word: LearningWord            // GameWord + progress from the server
     isReview: boolean
     strongCorrect: number         // in this session
     correctInARow: number
     wrong: number
     seenModes: Record<SubMode, number>
     introFailed: boolean
     speedPassed: boolean
   }
   createSession(words): EngineState
   nextTask(state): Task | null
   applyResult(state, task, results: { wordId, correct, strong }[]): EngineState
   summary(state)                  // for the indicator and a local recap fallback
   ```

2. **Rules** (taken from "Learning flow" and "Review flow" in the doc, with numbers so they can be tuned):
   - **INTRO** (new words only; reviews skip it): each new word appears once in `PAIR`, `TEST` or `DEFINITION`.
     Group them into Pair tasks of 4 where possible; leftovers (fewer than 4) get `TEST` or `DEFINITION` (only words
     with a `definition_en`). A wrong answer sets `introFailed`.
   - **PRACTICE**: every word (new, review or "already known") gets **two tasks**, in this order:
     - slot A: `TEST` or `DEFINITION`
     - slot B: `DEFINITION`, `INPUT` or `BUILDING`, not the mode that passed slot A when another one is available
     - only a strong answer passes a slot; otherwise the same slot comes back later, in a mode of that slot not used
       yet this session when possible
     - mode choice inside a slot: least seen in this session, then least practised before (server `modeStats`)
     - `DEFINITION` only for words with a definition, `BUILDING` only when the answer fits the tiles
     - no `PAIR` in practice (only in INTRO)
     - spacing: never show the same word twice in a row; keep at least `MIN_GAP = 3` other tasks between repeats when
       possible
     - a word is finished in PRACTICE once both slots are passed
   - **SPEED_CHECK**: every word gets a `SPEED_TEST` task; a wrong answer puts it back at the end of the queue until it
     is answered correctly (the doc says "unless the user gives correct answer").
   - **DONE** when every word has `speedPassed`.
   - Safety valve: if a word needs more than `MAX_ATTEMPTS = 12` tasks, mark it struggled and stop repeating it, so a
     session can't go on forever.
3. **Random choice through an injected RNG** (`createSession(words, rng = Math.random)`), so tests are deterministic.
4. **Tests**: add Jest to the app (`jest-expo` preset, `npm test` script) and cover:
   - new words go through INTRO, reviews skip it
   - two practice tasks per word (slot A then slot B, different modes); weak and revealed answers don't pass a slot
   - a failed slot repeats in another mode of the same slot
   - no back-to-back repeats; repeats are spaced
   - speed check repeats until correct
   - `MAX_ATTEMPTS` ends the loop
   - pairing with fewer than 4 open words falls back to single tasks
   - definition mode is skipped for words without a definition

**Done when:** the engine tests pass and a scripted "user" (all correct, all wrong, mixed) always reaches `DONE`.

---

### Phase 3 – Client: Learning Mode screen and context

**Goal:** a playable session with the existing screens, saving every answer.

1. **`LearningModeContext`** (`context/LearningModeContext.tsx`) holds the engine state:
   - after `startSession("LEARNING")` and the first word fetch, build `createSession(wordsQueue)` (use a `getWords`
     result that includes `progress`; one fetch per session, no refills)
   - expose `currentTask`, `submitResult(task, answers)`, `phase`, `progress` (for the indicator) and `finished`
   - `submitResult` calls `recordAnswer(word, answer, subMode, { prompt, distractors, hintsUsed, revealed, phase })`
     for each answered word (extend `recordAnswer` options and `GivenAnswerInput`) and uses the returned client-side
     guess for instant feedback, then `applyResult`
   - when `finished`, `finishSession()` → keep the recap from `endSession` (change `finishSession` to return it)
2. **`LearningMode.tsx`** becomes a switch over `currentTask.kind` that renders the right screen, with a shared
   "result → Continue" footer and a transition between tasks (re-key the screen per task).
3. **Common screen props** so every mode is a plain component:

   ```ts
   type ModeScreenProps<T extends Task> = {
     task: T
     onResult: (answers: { word: LearningWord; answer: string; hintsUsed: number; revealed: boolean }[]) => void
   }
   ```

   Screens no longer read `wordsQueue[0]` themselves.
4. **Wire up the existing screens:**
   - `DefinitionModeScreen`: prompt = `definition_en`, options = `word_en + similarEnWords`; call `onResult` on the
     first tap, after a short delay to show the green/red colours. Build the options once per task, not on every
     render.
   - `InputModeScreen`: finish the `// todo` – a "Check" button (and Enter on the keyboard) instead of checking 500 ms
     after typing stops, using the same 2-typo tolerance as the server; then show the correct spelling. Prompt =
     `word_pl`.
   - `PairModeScreen` / `DragDropBoard`: when all 4 are placed, show which pairs were right (the code already has
     `revealAnswer`), then call `onResult` with 4 answers (prompt = the left word shown, answer = the dropped
     translation). Fix the lint errors here: initialise item data from `words` with `useMemo` or a key-based reset
     instead of setState in an effect, move `getInitialPosition` above its first use, and don't read refs during
     render.
5. **Test mode `[3]`** (new `TestModeScreen`): Polish word → 4 English options (and the reverse when
   `promptLanguage = "en"`). Reuse the speed-mode `Answer` component without the timer, or the definition-mode
   `Answer`.
6. **Speed check step**: reuse the speed-mode question screen in "single question" mode (timer, answers, explanation),
   without the 10-question session and streak logic. Extract a `SpeedQuestion` component out of
   `MainQuestionScreen` for this.
7. **`WordsIndicator`**: render the engine's 20 words with real colours, e.g. grey = not seen, blue = in progress,
   red = struggling (wrong ≥ 2), green = done; highlight the word of the current task.
8. **Leaving mid-session**: the back button asks "Quit session? Your progress so far is saved." Answers are already
   flushed; the session is evaluated on the next `startSession` (Phase 1.5).

**Done when:** you can play a 20-word session end to end with Pair, Test, Definition, Input and the speed check; all
answers appear in `LearnEntry`; `WordProgress` is updated after the session.

---

### Phase 4 – Word building mode `[6]`

1. New `BuildingModeScreen`: show the prompt (English or Polish word), shuffled letter tiles of the translation, tap to
   append and tap to remove, plus a Check button.
   - Handle multi-word answers and spaces: render gaps and don't shuffle spaces.
   - Handle Polish diacritics (ą, ę, ł, …): no normalising; the tiles are the exact letters.
   - Add 2–3 decoy letters on harder difficulties (optional).
2. Lifebuoys: "next letter" (each use +1 `hintsUsed`) and "show definition".
3. Add `BUILDING` to the engine's practice modes. Skip it for answers longer than ~16 letters or with more than two
   words.

**Done when:** building tasks show up in practice and their answers are scored correctly by the server (exact match
after normalising).

---

### Phase 5 – Lifebuoys and "Show answer"

Lifebuoys from the doc, per mode:

| Mode | Lifebuoys |
|---|---|
| Definition `[1]` | show the English word (when the answer is Polish), show ABCD options (only if the mode starts as free input) |
| Input `[2]` | show the English definition, switch to ABCD |
| Test `[3]` | show the definition |
| Pair `[4]` | long-press to see the definition (already exists; free, doesn't count as a hint) |
| Building `[6]` | show the definition, next letter (repeatable) |
| All | **Show answer** → `revealed = true`, counts as wrong |

1. Shared `Lifebuoys` bar component: icon buttons, each one used counts as a hint.
2. Every screen passes `hintsUsed` / `revealed` to `onResult`.
3. The server stores them (Phase 1.3); the engine treats hinted answers as weak (Phase 2).
4. Optional XP rule in `UserDataService.handleWordLearnedEvent`: 1 XP for strong correct, 0 for weak.

---

### Phase 6 – Recap screen and progress UI

1. **Recap screen** at the end of a session, from `SessionSummaryDto`:
   - score (correct / all), XP gained
   - "Learned" list, "Struggled with" list
   - "Scheduled for review": word + "in 2 days" / "in 6 days" …
   - buttons: Back to home, Start another session
2. **"New" / "Review" label** on each task (from `isReview`), as the doc asks ("words have a label…").
3. **Lobby**: show `learningProgress` (due reviews, new words available, mastered) from `getUserData`; disable Start
   with a message if the pool is empty.
4. **Home**: the daily goal section can use `learnedToday` + due reviews; show the last played mode correctly for
   `LEARNING`.

---

### Phase 7 – Visual polish (from "Other features")

1. Speed check / Speed Test pressure styling: background colour that shifts as time runs out, a pulsing timer and
   haptics (`expo-haptics` is already installed) in the last second.
2. Transitions between tasks, and a confetti or level-up moment on the recap screen.
3. Standalone **Word Builders** game: the mode-selector card currently opens Speed Mode. Point it at a lobby plus a
   scored endless run of `BuildingModeScreen` tasks, using a `BUILDING` session type (add it to `LearningMode` and
   `ALLOWED_SUB_MODES`).

---

## 3. API changes at a glance

```graphql
enum LearningSubMode { BUILDING DEFINITION INPUT PAIR SPEED_TEST TEST }
enum LearningPhase   { INTRO PRACTICE SPEED_CHECK }

input GivenAnswerInput {
  word_id: Int!
  questionIndex: Int!
  prompt: String!
  answer: String!
  learnMode: LearningSubMode!
  distractors: [String!]! = []
  hintsUsed: Int! = 0          # new
  revealed: Boolean! = false   # new
  phase: LearningPhase         # new (null for Speed Test)
}

type WordProgressDto { stage: Int!  isReview: Boolean!  nextReviewAt: DateTime  modeStats: JSON }
type GameWord { word: WordEntity!  similarEnWords: [String!]!  similarPlWords: [String!]!
                wordLearnStatus: WordLearnStatusDto!  progress: WordProgressDto }   # progress: new

type ScheduledWordDto { word: WordEntity!  stage: Int!  nextReviewAt: DateTime }
type SessionSummaryDto { learned: [WordEntity!]!  struggled: [WordEntity!]!  scheduled: [ScheduledWordDto!]!
                         correctAnswers: Int!  allAnswers: Int!  expGained: Int! }

type LearningProgressDto { newAvailable: Int!  dueToday: Int!  inReview: Int!  mastered: Int! }
type UserDataDto { ...  learningProgress: LearningProgressDto! }                    # new field

type Mutation { endSession(sessionId: Int!): SessionSummaryDto! }                   # was Boolean
```

After each API change: regenerate `src/schema.gql`, run `npm run codegen` in the backend, and update
`english-vocab-app/graphql/learning.graphql`.

---

## 4. Suggested order and size

| # | Phase | Depends on | Rough size |
|---|---|---|---|
| 1 | Backend progress + scheduling | – | L |
| 2 | Client engine + tests | 1 (types only; can start in parallel with mocks) | M |
| 3 | Learning screen wired up | 1, 2 | L |
| 4 | Word building | 3 | M |
| 5 | Lifebuoys + show answer | 3 (4 for building hints) | S–M |
| 6 | Recap + progress UI | 1, 3 | M |
| 7 | Polish + standalone Word Builders | 4, 6 | S–M |

A minimal first release is phases 1–3 plus the recap screen from phase 6: playable sessions with real scheduling.

---

## 5. Open questions

1. **Self-rating** – the doc mentions marking words as learned ("bad / good / excellent"). Proposal: an "I already know
   this" button during INTRO that turns a new word into a review word (needs 2 in a row and skips INTRO). Do you want
   that, or a full rating screen?
   ANSWER: Your proposal is good
2. **Definition mode answer language** – keep English (current code), or Polish (the doc)?
   ANSWER: Polish
3. **Input mode** – blank-in-example (the doc) or type the translation (current code), or both?
   ANSWER: type the translation
4. **Mastered words** – never shown again, or a long maintenance interval (e.g. +60 days)?
   ANSWER: long maintenance interval
   UPDATE 2026-11-29: never shown again after the third review (60 days)
5. **Targets** – are 3 strong correct for new words and 2 in a row for reviews right? They are constants, so easy to
   tune.
   ANSWER: yes
   UPDATE 2026-11-29: replaced by two practice slots per word (a failed slot repeats)
6. **Session length** – fixed at 20, or let the user pick 10/20/30 in the lobby?
   ANSWER: let user pick 10, 15, 20

## 6. Style
Make sure each screen will match current app look, make it look cool