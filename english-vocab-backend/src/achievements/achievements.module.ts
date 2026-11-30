import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../user/user.entity';
import DailyActivity from '../learn-status/entity/daily-activity.entity';
import WordProgress from '../learn-status/entity/word-progress.entity';
import LearningSession from '../learn-status/entity/learning-session.entity';
import LearnEntry from '../learn-status/entity/learn-entry.entity';
import UserAchievement from './user-achievement.entity';
import { AchievementsService } from './achievements.service';
import { AchievementsResolver } from './achievements.resolver';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserAchievement, User, DailyActivity, WordProgress, LearningSession, LearnEntry]),
  ],
  providers: [AchievementsService, AchievementsResolver],
  exports: [AchievementsService],
})
export class AchievementsModule {}
