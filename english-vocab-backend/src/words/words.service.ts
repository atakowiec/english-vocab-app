import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import WordEntity from './word.entity';
import { MoreThan, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import GameWord from './game-word.dto';
import { User } from '../user/user.entity';
import { WordReport } from './word-report.entity';

/** Must match the reasons offered by the app's ReportModal. */
export const REPORT_REASONS = ['Spam', 'Offensive content', 'Incorrect information', 'Other'] as const;
/** A word is hidden for everyone only after this many different users reported it. */
export const REPORTS_NEEDED_TO_BAN = 3;
export const MAX_REPORTS_PER_USER_PER_DAY = 20;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const WORDS_PER_BATCH = 20;
const DISTRACTOR_COUNT = 3;

/** Same normalization the answer check uses (see LearnStatusService). */
export function normalizeAnswer(text: string): string {
  return (text ?? '').trim().toLocaleLowerCase();
}

@Injectable()
export class WordsService {
  private readonly logger = new Logger(WordsService.name);
  constructor(
    @InjectRepository(WordEntity)
    private readonly repository: Repository<WordEntity>,
    @InjectRepository(WordReport)
    private readonly reportRepository: Repository<WordReport>,
  ) {
    // empty
  }

  async save(word: Omit<WordEntity, 'id'>) {
    return await this.repository.save(word);
  }

  /** English options for a question that shows the Polish word. */
  async findSimilarEnWords(word: WordEntity): Promise<WordEntity[]> {
    return this.findDistractors(word, 'word_en');
  }

  /** Polish options for a question that shows the English word. */
  async findSimilarPlWords(word: WordEntity): Promise<WordEntity[]> {
    return this.findDistractors(word, 'word_pl');
  }

  /**
   * Picks up to 3 wrong answers for `word`. Candidates must not be a correct answer themselves:
   * same text as the answer, or (for the other language) the same prompt, e.g. another English
   * word with the identical Polish translation. Similar-looking words (length/type) are preferred;
   * if there are not enough of them, any other words are used so a question always has options.
   */
  private async findDistractors(word: WordEntity, column: 'word_en' | 'word_pl'): Promise<WordEntity[]> {
    const promptColumn = column === 'word_en' ? 'word_pl' : 'word_en';
    const answer = word[column];

    const baseQuery = () =>
      this.repository
        .createQueryBuilder('word')
        .where('word.id != :id', { id: word.id })
        .andWhere('word.banned = false')
        .andWhere(`LOWER(TRIM(word.${column})) != LOWER(TRIM(:answer))`, { answer })
        .andWhere(`LOWER(TRIM(word.${promptColumn})) != LOWER(TRIM(:prompt))`, { prompt: word[promptColumn] });

    const similar = baseQuery().andWhere(`CHAR_LENGTH(word.${column}) BETWEEN :length_min AND :length_max`, {
      length_min: answer.length - 1,
      length_max: answer.length + 1,
    });
    // Columns can be NULL; "x != NULL" is never true in SQL, so only filter on values we have.
    if (word.base_word_en) {
      similar.andWhere('(word.base_word_en IS NULL OR word.base_word_en != :baseWord)', {
        baseWord: word.base_word_en,
      });
    }
    if (word.type) similar.andWhere('word.type = :type', { type: word.type });

    const picked = this.uniqueByText(await similar.orderBy('RAND()').limit(10).getMany(), column, answer);
    if (picked.length >= DISTRACTOR_COUNT) return picked.slice(0, DISTRACTOR_COUNT);

    const fallback = await baseQuery().orderBy('RAND()').limit(10).getMany();
    return this.uniqueByText([...picked, ...fallback], column, answer).slice(0, DISTRACTOR_COUNT);
  }

  private uniqueByText(words: WordEntity[], column: 'word_en' | 'word_pl', answer: string): WordEntity[] {
    const seen = new Set([normalizeAnswer(answer)]);
    return words.filter((candidate) => {
      const key = normalizeAnswer(candidate[column]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  async getAll() {
    return await this.repository.find();
  }

  async getWordOfTheDay() {
    const now = new Date();
    const localMillis = now.getTime() - now.getTimezoneOffset() * 60_000;
    const dayOfTheCentury = Math.floor(localMillis / 86_400_000) * 69;

    const all = await this.repository.count({ where: { banned: false } });
    if (!all) throw new NotFoundException('No words in the database');

    const word = await this.repository
      .createQueryBuilder('word')
      .where('word.banned = false')
      .orderBy('word.id')
      .offset(dayOfTheCentury % all)
      .limit(1)
      .getOne();

    if (!word) {
      throw new NotFoundException('No words in the database');
    }

    return word;
  }

  async getNextWords(_learnMode: LearnMode, user: User): Promise<GameWord[]> {
    this.logger.log(`Generating next words for user ${user.id}`);

    // Pick the random ids first, without joins: LIMIT on a joined query limits joined rows,
    // so a word with many past answers would use up several of the 20 slots.
    const idRows = await this.repository
      .createQueryBuilder('word')
      .select('word.id', 'id')
      .where('CHAR_LENGTH(word.word_en) < 20')
      .andWhere('word.banned = false')
      // Don't keep showing a word to the user who reported it while it waits for more reports.
      .andWhere(
        'NOT EXISTS (SELECT 1 FROM word_report report WHERE report.wordId = word.id AND report.userId = :userId)',
        { userId: user.id },
      )
      .orderBy('RAND()')
      .limit(WORDS_PER_BATCH)
      .getRawMany<{ id: number | string }>();

    const ids = idRows.map((row) => Number(row.id));
    if (!ids.length) return [];

    const loaded = await this.repository
      .createQueryBuilder('word')
      .leftJoinAndSelect('word.learnStatuses', 'learnStatus', 'learnStatus.userId = :userId', { userId: user.id })
      .whereInIds(ids)
      .getMany();
    const byId = new Map(loaded.map((word) => [word.id, word]));
    const randomWords = ids.map((id) => byId.get(id)).filter((word): word is WordEntity => !!word);

    this.logger.debug(`Fetched ${randomWords.length} random words for user ${user.id}`);

    const result: GameWord[] = [];

    for (const word of randomWords) {
      const similarWords = await this.findSimilarEnWords(word);
      const similarPlWords = await this.findSimilarPlWords(word);

      result.push({
        word,
        similarEnWords: similarWords.map((w) => w.word_en),
        similarPlWords: similarPlWords.map((w) => w.word_pl),
        wordLearnStatus: this.getLearnStatus(word),
      });
    }

    this.logger.log(`Prepared ${result.length} game words for user ${user.id}`);
    return result;
  }

  private getLearnStatus(word: WordEntity): { allAnswers: number; correctAnswers: number; incorrectAnswers: number } {
    const entries = (word as any)?.learnStatuses ?? [];
    let correct = 0;
    for (const entry of entries) {
      if (entry?.correct) correct += 1;
    }
    const all = entries.length;
    return {
      allAnswers: all,
      correctAnswers: correct,
      incorrectAnswers: all - correct,
    };
  }

  async saveWordReport(wordId: number, reason: string, user: User): Promise<void> {
    this.logger.log(`Saving word report for word ${wordId} by user ${user.id}`);

    if (!Number.isInteger(wordId) || wordId <= 0) throw new BadRequestException('Invalid word id');
    if (!(REPORT_REASONS as readonly string[]).includes(reason)) {
      throw new BadRequestException('Unknown report reason');
    }

    const word = await this.repository.findOne({ where: { id: wordId } });
    if (!word) {
      this.logger.warn(`Word with id ${wordId} not found`);
      return; // we don't need to tell the user that the word doesn't exist
    }

    await this.repository.manager.transaction(async (manager) => {
      const reports = manager.getRepository(WordReport);

      // One report per user per word; repeated reports are accepted silently.
      if (await reports.exists({ where: { word: { id: wordId }, user: { id: user.id } } })) return;

      const reportsToday = await reports.count({
        where: { user: { id: user.id }, createdAt: MoreThan(new Date(Date.now() - ONE_DAY_MS)) },
      });
      if (reportsToday >= MAX_REPORTS_PER_USER_PER_DAY) {
        throw new HttpException('Too many reports today, please try again tomorrow', HttpStatus.TOO_MANY_REQUESTS);
      }

      await reports.save({ word: { id: wordId }, user: { id: user.id }, reason });

      const raw = await reports
        .createQueryBuilder('report')
        .select('COUNT(DISTINCT report.userId)', 'reporters')
        .where('report.wordId = :wordId', { wordId })
        .getRawOne<{ reporters: string | number }>();
      const reporters = Number(raw?.reporters ?? 0);

      if (reporters >= REPORTS_NEEDED_TO_BAN && !word.banned) {
        await manager.update(WordEntity, { id: wordId }, { banned: true });
        this.logger.warn(`Word ${wordId} banned after ${reporters} reports`);
      }
    });
  }
}
