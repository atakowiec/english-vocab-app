import { Field, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export default class ModeProgressDto {
  @Field(() => Int)
  streak: number;

  @Field(() => Int)
  correctAnswers: number;

  @Field(() => Int)
  allAnswers: number;
}
