import { Module } from '@nestjs/common';
import { LearningService } from './learning.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import LearnEntry from './entity/learn-entry.entity';
import { LearningResolver } from './learning.resolver';
import LearningSession from './entity/learning-session.entity';
import { WordsModule } from '../words/words.module';
import WordProgress from './entity/word-progress.entity';
import { LearningProgressService } from './learning-progress.service';

@Module({
  imports: [TypeOrmModule.forFeature([LearnEntry, LearningSession, WordProgress]), WordsModule],
  providers: [LearningService, LearningProgressService, LearningResolver],
  exports: [LearningService, LearningProgressService],
})
export class LearningModule {}
