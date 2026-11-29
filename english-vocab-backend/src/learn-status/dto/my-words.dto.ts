import { Field, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import WordEntity from '../../words/dto/word.entity';

/** Which of the user's words the dictionary lists. */
export enum WordListFilter {
  ALL = 'ALL',
  /** Seen in a session but not learned yet (stage 0). */
  LEARNING = 'LEARNING',
  /** Learned, waiting for one of the three reviews (stage 1–3). */
  REVIEW = 'REVIEW',
  /** All reviews passed (stage 4). */
  MASTERED = 'MASTERED',
}

registerEnumType(WordListFilter, { name: 'WordListFilter' });

@ObjectType()
export class MyWordDto {
  @Field(() => WordEntity)
  word: WordEntity;

  /** 0 = learning, 1–3 = in review, 4 = mastered. */
  @Field(() => Int)
  stage: number;

  @Field(() => Date, { nullable: true })
  nextReviewAt: Date | null;

  @Field(() => Date, { nullable: true })
  lastSeenAt: Date | null;

  /** Answers over all practice modes. */
  @Field(() => Int)
  correct: number;

  @Field(() => Int)
  wrong: number;
}

@ObjectType()
export class WordListCountsDto {
  @Field(() => Int)
  all: number;

  @Field(() => Int)
  learning: number;

  @Field(() => Int)
  review: number;

  @Field(() => Int)
  mastered: number;
}

@ObjectType()
export class MyWordsDto {
  @Field(() => [MyWordDto])
  items: MyWordDto[];

  /** Words matching the filter and search (for paging). */
  @Field(() => Int)
  total: number;

  /** Words per filter for the current search, for the filter chips. */
  @Field(() => WordListCountsDto)
  counts: WordListCountsDto;
}
