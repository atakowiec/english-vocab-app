import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { User } from '../user/user.entity';
import { AchievementsService } from './achievements.service';
import { AchievementsDto } from './dto/achievement.dto';

@Resolver()
@UseGuards(GqlAuthGuard)
export class AchievementsResolver {
  constructor(private readonly achievementsService: AchievementsService) {}

  /** Every achievement with the user's progress; anything newly earned is unlocked first. */
  @Query(() => AchievementsDto)
  async achievements(@CurrentUser() user: User): Promise<AchievementsDto> {
    return await this.achievementsService.list(user.id);
  }

  /** The app has shown the unlock celebration for these. */
  @Mutation(() => Boolean)
  async markAchievementsSeen(
    @CurrentUser() user: User,
    @Args({ name: 'ids', type: () => [String] }) ids: string[],
  ): Promise<boolean> {
    return await this.achievementsService.markSeen(user.id, ids);
  }
}
