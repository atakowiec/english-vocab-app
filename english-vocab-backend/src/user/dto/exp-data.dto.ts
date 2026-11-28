import { Field, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export default class ExpDataDto {
  @Field(() => Int)
  level: number;

  @Field(() => Int)
  currentExp: number;

  @Field(() => Int)
  requiredExp: number;
}
