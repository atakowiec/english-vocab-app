import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { User } from '../user/user.entity';
import { InjectRepository } from '@nestjs/typeorm';
import WordLearnEntry from './dto/word-learn-entry.entity';
import { In, MoreThan, Repository } from 'typeorm';
import { GivenAnswerInput, ScoredAnswer } from './dto/given-answer.input';
import { EventEmitter2 } from '@nestjs/event-emitter';
import WordEntity from '../words/word.entity';
import { normalizeAnswer } from '../words/words.service';

export const MAX_ANSWERS_PER_BATCH = 50;
/**
 * Upper bound on answers a user can submit per minute. A Speed Test question takes at
 * least ~4 seconds (answer + explanation + transition), so a real player stays well below this.
 */
export const MAX_ANSWERS_PER_MINUTE = 20;
const MAX_QUESTION_INDEX = 1000;
const MAX_TEXT_LENGTH = 255;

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

    if (!answers.length) return;
    if (answers.length > MAX_ANSWERS_PER_BATCH) {
      throw new BadRequestException(`Answer batches cannot exceed ${MAX_ANSWERS_PER_BATCH} entries`);
    }

    this.validateBatch(answers);

    const recentAnswers = await this.learnEntryRepository.count({
      where: { user: { id: user.id }, date: MoreThan(new Date(Date.now() - 60_000)) },
    });
    if (recentAnswers + answers.length > MAX_ANSWERS_PER_MINUTE) {
      this.logger.warn(`Answer rate limit hit for user ${user.id} (${recentAnswers} in the last minute)`);
      throw new HttpException('Too many answers, slow down', HttpStatus.TOO_MANY_REQUESTS);
    }

    const sessionId = answers[0].sessionId;
    const wordIds = [...new Set(answers.map((answer) => answer.word_id))];
    const words = await this.learnEntryRepository.manager.find(WordEntity, { where: { id: In(wordIds) } });
    const wordsById = new Map(words.map((word) => [word.id, word]));
    if (words.length !== wordIds.length) throw new NotFoundException('One or more answer words do not exist');

    const acceptedAnswers: ScoredAnswer[] = [];
    await this.learnEntryRepository.manager.transaction(async (manager) => {
      const indexes = answers.map((answer) => answer.questionIndex);
      const existing = await manager.find(WordLearnEntry, {
        where: { user: { id: user.id }, sessionId, questionIndex: In(indexes) },
      });
      const existingIndexes = new Set(existing.map((entry) => entry.questionIndex));
      const entries: Partial<WordLearnEntry>[] = [];

      for (const answer of answers) {
        const word = wordsById.get(answer.word_id)!;
        const expected =
          answer.prompt === word.word_en ? word.word_pl : answer.prompt === word.word_pl ? word.word_en : null;
        if (expected === null) throw new BadRequestException('Prompt does not match the referenced word');

        const scored: ScoredAnswer = {
          ...answer,
          correct: normalizeAnswer(answer.answer) === normalizeAnswer(expected),
          date: new Date(),
          learnMode: 'SPEED_MODE',
        };

        if (!existingIndexes.has(answer.questionIndex)) {
          acceptedAnswers.push(scored);
          entries.push({
            user,
            word,
            correct: scored.correct,
            date: scored.date,
            mode: scored.learnMode,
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
  }

  /** A batch must contain complete, well-formed answers from exactly one session. */
  private validateBatch(answers: GivenAnswerInput[]) {
    const invalid = answers.some(
      (answer) =>
        !Number.isInteger(answer.word_id) ||
        answer.word_id <= 0 ||
        typeof answer.sessionId !== 'string' ||
        !answer.sessionId ||
        answer.sessionId.length > MAX_TEXT_LENGTH ||
        !Number.isInteger(answer.questionIndex) ||
        answer.questionIndex < 0 ||
        answer.questionIndex >= MAX_QUESTION_INDEX ||
        typeof answer.prompt !== 'string' ||
        answer.prompt.length > MAX_TEXT_LENGTH ||
        typeof answer.answer !== 'string' ||
        answer.answer.length > MAX_TEXT_LENGTH,
    );
    const duplicateIndexes =
      new Set(answers.map((answer) => `${answer.sessionId}:${answer.questionIndex}`)).size !== answers.length;
    const multipleSessions = new Set(answers.map((answer) => answer.sessionId)).size !== 1;

    if (invalid || duplicateIndexes || multipleSessions) {
      throw new BadRequestException('A session batch must contain complete answers from one session');
    }
  }
}
