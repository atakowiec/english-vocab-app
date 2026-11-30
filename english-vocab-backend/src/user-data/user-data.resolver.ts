import { Args, Int, Query, Resolver } from '@nestjs/graphql';
import UserDataDto from '../user/dto/user-data.dto';
import { Logger, UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { User } from '../user/user.entity';
import { UserDataService } from './user-data.service';
import { ActivityCalendarDto } from '../user/dto/activity-calendar.dto';

/** A year plus a few days, so the calendar's first week is full. */
const MAX_CALENDAR_DAYS = 380;

@Resolver()
export class UserDataResolver {
  readonly logger = new Logger(UserDataResolver.name);
  constructor(private readonly userDataService: UserDataService) {
    // empty
  }

  @Query(() => UserDataDto)
  @UseGuards(GqlAuthGuard)
  async getUserData(@CurrentUser() user: User): Promise<UserDataDto> {
    this.logger.log(`Getting user data for user ${user.id}`);
    const userData = await this.userDataService.getUserData(user);
    this.logger.log(`Got user data for user ${user.id}`);
    this.logger.debug(JSON.stringify(userData));

    return userData;
  }

  /** Practice days of the last `days` days (at most a bit over a year) for the Profile calendar. */
  @Query(() => ActivityCalendarDto)
  @UseGuards(GqlAuthGuard)
  async activityCalendar(
    @CurrentUser() user: User,
    @Args('days', { type: () => Int, defaultValue: 371 }) days: number,
  ): Promise<ActivityCalendarDto> {
    const range = Math.min(MAX_CALENDAR_DAYS, Math.max(7, Math.floor(days) || 7));
    return await this.userDataService.getActivityCalendar(user, range);
  }
}
