import { Field, InputType, Int } from '@nestjs/graphql';

/**
 * A single answer given by the user during a session. Correctness is always
 * decided by the server from `prompt` and `answer`, never trusted from the client.
 */
@InputType()
export class GivenAnswerInput {
  @Field(() => Int)
  word_id: number;

  @Field()
  sessionId: string;

  @Field(() => Int)
  questionIndex: number;

  @Field()
  prompt: string;

  @Field()
  answer: string;
}

/** An answer after server-side scoring; this is what the `words.learned` event carries. */
export type ScoredAnswer = GivenAnswerInput & {
  correct: boolean;
  date: Date;
  learnMode: LearnMode;
};
