import { Field, InputType, Int } from '@nestjs/graphql';
import { Language, LearningPhase, LearningSubMode } from '../../app.types';

/**
 * A single answer given by the user during a learning session. Correctness is always
 * decided by the server from `prompt` and `answer`, never trusted from the client.
 */
@InputType()
export class GivenAnswerInput {
  @Field(() => Int)
  word_id: number;

  /** Position of the question within the session; makes retried batches idempotent. */
  @Field(() => Int)
  questionIndex: number;

  /** What the user was shown: the English word, the Polish word or the English definition. */
  @Field()
  prompt: string;

  @Field()
  answer: string;

  @Field(() => LearningSubMode)
  learnMode: LearningSubMode;

  /** Wrong options that were shown next to the correct one (empty for typed answers). */
  @Field(() => [String], { defaultValue: [] })
  distractors: string[];

  /** Lifebuoys used for this question. */
  @Field(() => Int, { defaultValue: 0 })
  hintsUsed: number;

  /** "Show answer" was pressed; the answer always counts as wrong. */
  @Field({ defaultValue: false })
  revealed: boolean;

  /** Learning sessions only. */
  @Field(() => LearningPhase, { nullable: true })
  phase?: LearningPhase | null;
}

/** An answer after server-side scoring; this is what the `words.learned` event carries. */
export type ScoredAnswer = GivenAnswerInput & {
  correct: boolean;
  /** Correct without lifebuoys; only these count towards learning a word and XP. */
  strong: boolean;
  date: Date;
  language: Language;
};
