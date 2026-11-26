import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { LearnMode } from './learn-mode';
import { User } from '../user/user.entity';
import { InjectRepository } from '@nestjs/typeorm';
import WordLearnEntry from './word-learn-entry.entity';
import { In, Repository } from 'typeorm';
import ModeProgressDto from './mode-progress.dto';
import { GivenAnswerInput } from './given-answer.input';
import WordEntity from '../words/word.entity';

@Injectable()
export class LearnStatusService {
  private readonly logger = new Logger(LearnStatusService.name);

  constructor(
    @InjectRepository(WordLearnEntry)
    private readonly learnEntryRepository: Repository<WordLearnEntry>,
  ) {
    // empty
  }

  async getUserProgress(learnMode: LearnMode, user: User): Promise<ModeProgressDto> {
    return {
      streak: this.getStreak(learnMode, user),
      allAnswers: 0, // todo
      allWords: 0, // todo
      correctAnswers: 0, // todo
    };
  }

  getStreak(learnMode: LearnMode, user: User): number {
    return 9; // todo
  }

  async saveAnswers(user: User, answers: GivenAnswerInput[]) {
    this.logger.log(`Saving ${answers.length} answers for user ${user.id}`);
    if (answers.length > 50) throw new BadRequestException('Answer batches cannot exceed 50 entries');
    if (!answers.length) return;
    const sessionId = answers[0].sessionId;
    if (
      !sessionId ||
      answers.some((a) => a.sessionId !== sessionId) ||
      new Set(answers.map((a) => a.questionIndex)).size !== answers.length
    )
      throw new BadRequestException('A batch must contain unique question indexes from one session');

    const wordIds = [...new Set(answers.map((a) => a.word_id))];

    await this.learnEntryRepository.manager.transaction(async (manager) => {
      const words = await manager.find(WordEntity, { where: { id: In(wordIds) } });
      const wordsById = new Map(words.map((word) => [word.id, word]));

      if (words.length !== wordIds.length) throw new NotFoundException('One or more answer words do not exist');

      for (const answer of answers) {
        const word = wordsById.get(answer.word_id)!;
        const expected =
          answer.prompt === word.word_en ? word.word_pl : answer.prompt === word.word_pl ? word.word_en : null;
        if (expected === null || !wordIds.includes(answer.word_id))
          throw new BadRequestException('Prompt does not match the referenced word');
        await manager
          .createQueryBuilder()
          .insert()
          .into(WordLearnEntry)
          .values({
            user,
            word,
            correct: answer.answer.trim().toLocaleLowerCase() === expected.trim().toLocaleLowerCase(),
            date: new Date(),
            mode: 'SPEED_MODE',
            sessionId,
            questionIndex: answer.questionIndex,
          })
          .orIgnore()
          .execute();
      }
    });
  }
}
