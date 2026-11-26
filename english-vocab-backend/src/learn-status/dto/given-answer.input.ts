import { Field, GraphQLISODateTime, InputType, Int } from '@nestjs/graphql';

@InputType()
export class GivenAnswerInput {
  @Field()
  word_id: number;

  @Field({ nullable: true })
  correct?: boolean;

  @Field(() => GraphQLISODateTime, { nullable: true })
  date?: Date;

  @Field({ nullable: true })
  learnMode?: LearnMode;

  @Field({ nullable: true })
  sessionId?: string;

  @Field(() => Int, { nullable: true })
  questionIndex?: number;

  @Field({ nullable: true })
  prompt?: string;

  @Field({ nullable: true })
  answer?: string;
}
