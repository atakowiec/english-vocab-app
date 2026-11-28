import { Field, Int, ObjectType } from '@nestjs/graphql';
import { LearningSubMode } from '../../app.types';

@ObjectType()
export class ModeStatDto {
  @Field(() => LearningSubMode)
  mode: LearningSubMode;

  @Field(() => Int)
  correct: number;

  @Field(() => Int)
  wrong: number;
}

/** The user's spaced-repetition state for a word, sent with learning words. */
@ObjectType()
export default class WordProgressDto {
  /** 0 = new, 1–3 = in review, 4 = mastered. */
  @Field(() => Int)
  stage: number;

  /** The word was learned before (it is in this session as a review). */
  @Field()
  isReview: boolean;

  @Field(() => Date, { nullable: true })
  nextReviewAt: Date | null;

  @Field(() => [ModeStatDto])
  modeStats: ModeStatDto[];
}
