import { Module } from '@nestjs/common';
import { UserDataService } from './user-data.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../user/user.entity';
import { UserDataResolver } from './user-data.resolver';
import LearnEntry from '../learn-status/entity/learn-entry.entity';
import DailyActivity from '../learn-status/entity/daily-activity.entity';
import { LearningModule } from '../learn-status/learning.module';
import { AchievementsModule } from '../achievements/achievements.module';

@Module({
  imports: [TypeOrmModule.forFeature([User, LearnEntry, DailyActivity]), LearningModule, AchievementsModule],
  providers: [UserDataService, UserDataResolver],
  exports: [UserDataService],
})
export class UserDataModule {}
