import { Field, InputType, Int } from '@nestjs/graphql';

@InputType()
export class GivenAnswerInput {
  @Field()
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
