import { Field, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class ActivityDayDto {
  /** "YYYY-MM-DD", the user's local day. */
  @Field()
  day: string;

  @Field(() => Int)
  answers: number;

  @Field(() => Int)
  correctAnswers: number;

  /** No answers, but a streak freeze covered the day. */
  @Field()
  frozen: boolean;
}

/** Practice days for the Profile calendar. Days without answers are left out. */
@ObjectType()
export class ActivityCalendarDto {
  /** Oldest first, within the requested range. */
  @Field(() => [ActivityDayDto])
  days: ActivityDayDto[];

  /** Days with answers in the requested range (frozen days don't count). */
  @Field(() => Int)
  activeDays: number;

  /** The longest run of consecutive practice days ever. */
  @Field(() => Int)
  longestStreak: number;
}
