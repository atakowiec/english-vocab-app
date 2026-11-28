import { Field, Int, ObjectType } from '@nestjs/graphql';
import WordEntity from '../../words/dto/word.entity';

@ObjectType()
export class ScheduledWordDto {
  @Field(() => WordEntity)
  word: WordEntity;

  @Field(() => Int)
  stage: number;

  @Field(() => Date, { nullable: true })
  nextReviewAt: Date | null;
}

/** What happened in a session, for the recap screen. */
@ObjectType()
export default class SessionSummaryDto {
  @Field(() => [WordEntity])
  learned: WordEntity[];

  @Field(() => [WordEntity])
  struggled: WordEntity[];

  @Field(() => [ScheduledWordDto])
  scheduled: ScheduledWordDto[];

  @Field(() => Int)
  correctAnswers: number;

  @Field(() => Int)
  allAnswers: number;

  @Field(() => Int)
  expGained: number;
}
