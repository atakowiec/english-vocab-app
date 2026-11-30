import { Field, Int, ObjectType } from '@nestjs/graphql';
import ModeProgressDto from '../../learn-status/dto/mode-progress.dto';
import ExpDataDto from './exp-data.dto';
import LearningStatsDto from './learning-stats.dto';
import LearningProgressDto from '../../learn-status/dto/learning-progress.dto';
import { LearningMode } from '../../app.types';
import { AchievementDto } from '../../achievements/dto/achievement.dto';

/**
 * A class that holds all the information about logged-in user
 * Like streaks, progress wtc
 */
@ObjectType()
export default class UserDataDto {
  @Field(() => Int)
  userId: number;

  @Field(() => Int)
  streak: number;

  /** Whether the user answered anything today; false with a streak > 0 means the streak is at risk. */
  @Field()
  playedToday: boolean;

  /** Unused streak freezes (at most 2). */
  @Field(() => Int)
  streakFreezes: number;

  /** The latest day a freeze covered ("YYYY-MM-DD"), to tell the user it saved their streak. */
  @Field(() => String, { nullable: true })
  lastFrozenDay: string | null;

  @Field(() => String, { nullable: true })
  lastPlayedMode: LearningMode | null;

  @Field(() => LearningStatsDto)
  learningStats: LearningStatsDto;

  @Field(() => ExpDataDto)
  expData: ExpDataDto;

  @Field(() => ModeProgressDto)
  speedModeProgress: ModeProgressDto;

  @Field(() => LearningProgressDto)
  learningProgress: LearningProgressDto;

  /** Achievements unlocked since the app last showed them (to celebrate, then mark as seen). */
  @Field(() => [AchievementDto])
  newAchievements: AchievementDto[];
}
