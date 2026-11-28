import { Field, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export default class LearningStatsDto {
  @Field(() => Int)
  learnedToday: number;

  @Field(() => Int)
  learnedThisWeek: number;

  @Field(() => Int)
  learnedThisMonth: number;

  @Field(() => Int)
  learnedThisYear: number;
}
