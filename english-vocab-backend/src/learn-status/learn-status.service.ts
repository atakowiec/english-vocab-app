import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { User } from '../user/user.entity';
import { InjectRepository } from '@nestjs/typeorm';
import WordLearnEntry from './dto/word-learn-entry.entity';
import { In, Repository } from 'typeorm';
import { GivenAnswerInput } from './dto/given-answer.input';
import { EventEmitter2 } from '@nestjs/event-emitter';
import WordEntity from '../words/word.entity';

@Injectable()
export class LearnStatusService {
  private readonly logger = new Logger(LearnStatusService.name);

  constructor(
    @InjectRepository(WordLearnEntry)
    private readonly learnEntryRepository: Repository<WordLearnEntry>,
    private readonly eventEmitter: EventEmitter2,
  ) {
    // empty
  }

  async saveAnswers(user: User, answers: GivenAnswerInput[]) {
    this.logger.log(`Saving ${answers.length} answers for user ${user.id}`);

    if (!answers.length) {
      this.eventEmitter.emit('words.learned', user, answers);
      return;
    }

    if (answers.length > 50) throw new BadRequestException('Answer batches cannot exceed 50 entries');

    const isSessionBatch = answers.some((answer) => answer.sessionId !== undefined);
    if (isSessionBatch) {
      if (
        answers.some((answer) =>
          !answer.sessionId ||
          answer.questionIndex === undefined ||
          answer.prompt === undefined ||
          answer.answer === undefined,
        ) ||
        new Set(answers.map((answer) => `${answer.sessionId}:${answer.questionIndex}`)).size !== answers.length ||
        new Set(answers.map((answer) => answer.sessionId)).size !== 1
      ) {
        throw new BadRequestException('A session batch must contain complete answers from one session');
      }

      const sessionId = answers[0].sessionId!;
      const wordIds = [...new Set(answers.map((answer) => answer.word_id))];
      const words = await this.learnEntryRepository.manager.find(WordEntity, { where: { id: In(wordIds) } });
      const wordsById = new Map(words.map((word) => [word.id, word]));
      if (words.length !== wordIds.length) throw new NotFoundException('One or more answer words do not exist');

      const acceptedAnswers: GivenAnswerInput[] = [];
      await this.learnEntryRepository.manager.transaction(async (manager) => {
        const indexes = answers.map((answer) => answer.questionIndex!);
        const existing = await manager.find(WordLearnEntry, {
          where: { user: { id: user.id }, sessionId, questionIndex: In(indexes) },
        });
        const existingIndexes = new Set(existing.map((entry) => entry.questionIndex));
        const entries: Partial<WordLearnEntry>[] = [];

        for (const answer of answers) {
          const word = wordsById.get(answer.word_id)!;
          const expected = answer.prompt === word.word_en
            ? word.word_pl
            : answer.prompt === word.word_pl
              ? word.word_en
              : null;
          if (expected === null) throw new BadRequestException('Prompt does not match the referenced word');

          const normalized = {
            ...answer,
            correct: answer.answer!.trim().toLocaleLowerCase() === expected.trim().toLocaleLowerCase(),
            date: new Date(),
            learnMode: 'SPEED_MODE',
          } as GivenAnswerInput;

          if (!existingIndexes.has(answer.questionIndex!)) {
            acceptedAnswers.push(normalized);
            entries.push({
              user,
              word,
              correct: normalized.correct,
              date: normalized.date,
              mode: 'SPEED_MODE',
              sessionId,
              questionIndex: answer.questionIndex,
            });
          }
        }

        if (entries.length) {
          await manager.createQueryBuilder().insert().into(WordLearnEntry).values(entries).orIgnore().execute();
        }
      });

      if (acceptedAnswers.length) this.eventEmitter.emit('words.learned', user, acceptedAnswers);
      return;
    }

    const normalizedAnswers: GivenAnswerInput[] = [];
    for (const answer of answers) {
      if (answer.correct === undefined || answer.date === undefined || answer.learnMode === undefined) {
        throw new BadRequestException('Legacy answers require correct, date, and learnMode fields');
      }
      await this.learnEntryRepository.save({
        user,
        word: {
          id: answer.word_id,
        },
        date: answer.date,
        correct: answer.correct,
        mode: answer.learnMode.toString(),
      });
      normalizedAnswers.push(answer);
    }

    this.eventEmitter.emit('words.learned', user, normalizedAnswers);
  }
}
