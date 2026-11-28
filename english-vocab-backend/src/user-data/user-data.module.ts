import { Module } from '@nestjs/common';
import { UserDataService } from './user-data.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../user/user.entity';
import { UserDataResolver } from './user-data.resolver';
import LearnEntry from '../learn-status/entity/learn-entry.entity';
import { LearningModule } from '../learn-status/learning.module';

@Module({
  imports: [TypeOrmModule.forFeature([User, LearnEntry]), LearningModule],
  providers: [UserDataService, UserDataResolver],
  exports: [UserDataService],
})
export class UserDataModule {}
