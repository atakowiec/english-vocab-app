import { Field, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export default class WordLearnStatusDto {
  @Field(() => Int)
  allAnswers: number;

  @Field(() => Int)
  correctAnswers: number;

  @Field(() => Int)
  incorrectAnswers: number;
}
