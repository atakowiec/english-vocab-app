import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import WordEntity from './dto/word.entity';
import { In, MoreThan, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import GameWord from './dto/game-word.dto';
import { User } from '../user/user.entity';
import { WordReport } from './dto/word-report.entity';
import LearnEntry from '../learn-status/entity/learn-entry.entity';
import { PoolWord, WordPool } from './word-pool';
import { wordContentKey } from './word-content-key';

export { normalizeAnswer } from './word-pool';

/** Must match the reasons offered by the app's ReportModal. */
export const REPORT_REASONS = ['Spam', 'Offensive content', 'Incorrect information', 'Other'] as const;
/** A word is hidden for everyone only after this many different users reported it. */
export const REPORTS_NEEDED_TO_BAN = 3;
export const MAX_REPORTS_PER_USER_PER_DAY = 20;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const WORDS_PER_BATCH = 20;
/** How long the in-memory word pool is reused before it is reloaded from the database. */
export const WORD_POOL_TTL_MS = 5 * 60 * 1000;

@Injectable()
export class WordsService {
  private readonly logger = new Logger(WordsService.name);
  private pool: WordPool | null = null;
  private poolLoading: Promise<WordPool> | null = null;

  constructor(
    @InjectRepository(WordEntity)
    private readonly repository: Repository<WordEntity>,
    @InjectRepository(WordReport)
    private readonly reportRepository: Repository<WordReport>,
  ) {
    // empty
  }

  /**
   * Saves a word, filling in its content key. A new word whose content already exists is not
   * stored twice; the existing row is returned instead.
   */
  async save(
    word: Omit<WordEntity, 'id' | 'contentKey' | 'createdAt' | 'updatedAt'> & { id?: number },
  ): Promise<WordEntity> {
    const contentKey = wordContentKey(word);
    if (word.id === undefined) {
      const existing = await this.repository.findOne({ where: { contentKey } });
      if (existing) return existing;
    }

    const saved = await this.repository.save({ ...word, contentKey });
    this.invalidateWordPool();
    return saved;
  }

  /** Forces the next request to reload the word pool (after words are added or banned). */
  invalidateWordPool() {
    this.pool = null;
  }

  /** Non-banned words (id, texts, type, base word only), cached for WORD_POOL_TTL_MS. */
  async getWordPool(): Promise<WordPool> {
    if (this.pool && Date.now() - this.pool.loadedAt < WORD_POOL_TTL_MS) return this.pool;

    // Concurrent requests share one load.
    this.poolLoading ??= this.repository
      .createQueryBuilder('word')
      .select(['word.id', 'word.word_en', 'word.word_pl', 'word.base_word_en', 'word.type'])
      .where('word.banned = false')
      .getMany()
      .then((rows) => {
        this.pool = new WordPool(rows);
        this.logger.debug(`Loaded word pool with ${rows.length} words`);
        return this.pool;
      })
      .finally(() => {
        this.poolLoading = null;
      });

    return this.poolLoading;
  }

  /** English options for a question that shows the Polish word. */
  async findSimilarEnWords(word: PoolWord): Promise<PoolWord[]> {
    return (await this.getWordPool()).distractors(word, 'word_en');
  }

  /** Polish options for a question that shows the English word. */
  async findSimilarPlWords(word: PoolWord): Promise<PoolWord[]> {
    return (await this.getWordPool()).distractors(word, 'word_pl');
  }

  async getAll() {
    return await this.repository.find();
  }

  /** The word of the day is the same for everyone, so it is looked up once per day. */
  private wordOfTheDay: { day: number; word: WordEntity } | null = null;

  async getWordOfTheDay() {
    const now = new Date();
    const localMillis = now.getTime() - now.getTimezoneOffset() * 60_000;
    const dayOfTheCentury = Math.floor(localMillis / 86_400_000) * 69;
    if (this.wordOfTheDay?.day === dayOfTheCentury) return this.wordOfTheDay.word;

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

    this.wordOfTheDay = { day: dayOfTheCentury, word };
    return word;
  }

  /**
   * 20 random words for the user, with wrong answers and the user's answer counts.
   * Random picks and distractors come from the cached word pool, so this runs three small indexed
   * queries (reported words, the words themselves, answer counts) instead of one ORDER BY RAND()
   * full-table query per word.
   */
  async getNextWords(user: User): Promise<GameWord[]> {
    this.logger.log(`Generating next words for user ${user.id}`);
    const pool = await this.getWordPool();

    const excluded = await this.getReportedWordIds(user);
    const ids = pool.pickQuestions(WORDS_PER_BATCH, excluded).map((word) => word.id);
    const result = await this.buildGameWords(user, ids);

    this.logger.log(`Prepared ${result.length} game words for user ${user.id}`);
    return result;
  }

  /** Words the user reported; they are not shown to that user again while they wait for more reports. */
  async getReportedWordIds(user: User): Promise<Set<number>> {
    const reported = await this.reportRepository
      .createQueryBuilder('report')
      .select('report.wordId', 'wordId')
      .where('report.userId = :userId', { userId: user.id })
      .getRawMany<{ wordId: number | string }>();
    return new Set(reported.map((row) => Number(row.wordId)));
  }

  /**
   * Full words with wrong answers (from the cached pool) and the user's answer counts, in the
   * order of `ids`. Words banned since the pool was loaded are left out.
   */
  async buildGameWords(user: User, ids: number[]): Promise<GameWord[]> {
    if (!ids.length) return [];
    const pool = await this.getWordPool();

    const [words, counts] = await Promise.all([
      this.repository.find({ where: { id: In(ids), banned: false } }),
      this.repository.manager
        .createQueryBuilder(LearnEntry, 'entry')
        .select('entry.wordId', 'wordId')
        .addSelect('COUNT(*)', 'allAnswers')
        .addSelect('SUM(CASE WHEN entry.correct THEN 1 ELSE 0 END)', 'correctAnswers')
        .where('entry.userId = :userId', { userId: user.id })
        .andWhere('entry.wordId IN (:...ids)', { ids })
        .groupBy('entry.wordId')
        .getRawMany<{ wordId: number | string; allAnswers: number | string; correctAnswers: number | string }>(),
    ]);

    const countsByWord = new Map(counts.map((row) => [Number(row.wordId), row]));
    const byId = new Map(words.map((word) => [word.id, word]));

    const result: GameWord[] = [];
    for (const id of ids) {
      const word = byId.get(id);
      if (!word) continue; // banned since the pool was loaded

      const count = countsByWord.get(id);
      const allAnswers = Number(count?.allAnswers ?? 0);
      const correctAnswers = Number(count?.correctAnswers ?? 0);

      result.push({
        word,
        similarEnWords: pool.distractors(word, 'word_en').map((w) => w.word_en),
        similarPlWords: pool.distractors(word, 'word_pl').map((w) => w.word_pl),
        wordLearnStatus: { allAnswers, correctAnswers, incorrectAnswers: allAnswers - correctAnswers },
      });
    }

    return result;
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
        this.invalidateWordPool();
        this.logger.warn(`Word ${wordId} banned after ${reporters} reports`);
      }
    });
  }
}
