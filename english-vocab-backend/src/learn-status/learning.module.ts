import { Module } from '@nestjs/common';
import { LearningService } from './learning.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import LearnEntry from './entity/learn-entry.entity';
import { LearningResolver } from './learning.resolver';
import LearningSession from './entity/learning-session.entity';
import { WordsModule } from '../words/words.module';
import WordProgress from './entity/word-progress.entity';
import DailyActivity from './entity/daily-activity.entity';
import { LearningProgressService } from './learning-progress.service';
import { DictionaryService } from './dictionary.service';
import { DictionaryResolver } from './dictionary.resolver';

@Module({
  imports: [TypeOrmModule.forFeature([LearnEntry, LearningSession, WordProgress, DailyActivity]), WordsModule],
  providers: [LearningService, LearningProgressService, LearningResolver, DictionaryService, DictionaryResolver],
  exports: [LearningService, LearningProgressService],
})
export class LearningModule {}
