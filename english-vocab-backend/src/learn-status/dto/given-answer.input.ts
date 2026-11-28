import { Field, InputType, Int } from '@nestjs/graphql';
import { Language, LearningSubMode } from '../../app.types';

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
}

/** An answer after server-side scoring; this is what the `words.learned` event carries. */
export type ScoredAnswer = GivenAnswerInput & {
  correct: boolean;
  date: Date;
  language: Language;
};
