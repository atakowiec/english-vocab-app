import { Field, Int, ObjectType } from '@nestjs/graphql';

/** Counts for the lobby and home screen. */
@ObjectType()
export default class LearningProgressDto {
  /** Words the user hasn't learned yet. */
  @Field(() => Int)
  newAvailable: number;

  /** Learned words due for a review by the end of today. */
  @Field(() => Int)
  dueToday: number;

  /** Words in stages 1–3. */
  @Field(() => Int)
  inReview: number;

  @Field(() => Int)
  mastered: number;
}
