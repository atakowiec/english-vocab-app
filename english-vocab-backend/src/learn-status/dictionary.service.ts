import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { User } from '../user/user.entity';
import WordProgress from './entity/word-progress.entity';
import { MyWordsDto, WordListCountsDto, WordListFilter } from './dto/my-words.dto';
import { MAX_STAGE } from './learning-progress.service';
import type { ModeStats } from './learning-progress.types';

export const MY_WORDS_MAX_LIMIT = 50;
const MAX_SEARCH_LENGTH = 64;

/** `LIKE` pattern matching `text` anywhere, with the wildcards in it escaped. */
export function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function sumStats(stats: ModeStats | string | null): { correct: number; wrong: number } {
  const parsed: ModeStats | null = typeof stats === 'string' ? (JSON.parse(stats) as ModeStats) : stats;
  return Object.values(parsed ?? {}).reduce(
    (sum, mode) => ({ correct: sum.correct + (mode?.correct ?? 0), wrong: sum.wrong + (mode?.wrong ?? 0) }),
    { correct: 0, wrong: 0 },
  );
}

/** The user's own words (everything they met in Learning Mode) for the dictionary screen. */
@Injectable()
export class DictionaryService {
  constructor(
    @InjectRepository(WordProgress)
    private readonly progressRepository: Repository<WordProgress>,
  ) {
    // empty
  }

  async getMyWords(
    user: User,
    filter: WordListFilter,
    search: string | null | undefined,
    offset: number,
    limit: number,
  ): Promise<MyWordsDto> {
    const term = (search ?? '').trim().slice(0, MAX_SEARCH_LENGTH);
    const safeOffset = Math.max(0, Math.floor(offset));
    const safeLimit = Math.min(MY_WORDS_MAX_LIMIT, Math.max(1, Math.floor(limit)));

    // The list loads the words; the counts only need them for the search.
    const base = (withWords: boolean) => {
      const query = this.progressRepository.createQueryBuilder('progress');
      if (withWords) query.innerJoinAndSelect('progress.word', 'word');
      else query.innerJoin('progress.word', 'word');
      query.where('progress.userId = :userId', { userId: user.id });
      if (term) {
        query.andWhere('(word.word_en LIKE :term OR word.word_pl LIKE :term)', { term: containsPattern(term) });
      }
      return query;
    };

    const listQuery = this.applyFilter(base(true), filter);
    // Reviews: the soonest first. Otherwise the most recently practised first.
    if (filter === WordListFilter.REVIEW) {
      listQuery.orderBy('progress.nextReviewAt', 'ASC');
    } else {
      listQuery.orderBy('progress.lastSeenAt', 'DESC');
    }
    listQuery.addOrderBy('progress.id', 'DESC').skip(safeOffset).take(safeLimit);

    const [[rows, total], counts] = await Promise.all([listQuery.getManyAndCount(), this.getCounts(base(false))]);

    return {
      total,
      counts,
      items: rows.map((row) => ({
        word: row.word,
        stage: row.stage,
        nextReviewAt: row.nextReviewAt,
        lastSeenAt: row.lastSeenAt,
        ...sumStats(row.modeStats),
      })),
    };
  }

  private applyFilter(query: SelectQueryBuilder<WordProgress>, filter: WordListFilter) {
    switch (filter) {
      case WordListFilter.LEARNING:
        return query.andWhere('progress.stage = 0');
      case WordListFilter.REVIEW:
        return query.andWhere('progress.stage BETWEEN 1 AND :last', { last: MAX_STAGE - 1 });
      case WordListFilter.MASTERED:
        return query.andWhere('progress.stage >= :max', { max: MAX_STAGE });
      default:
        return query;
    }
  }

  private async getCounts(query: SelectQueryBuilder<WordProgress>): Promise<WordListCountsDto> {
    const raw = await query
      .select('COUNT(*)', 'all')
      .addSelect('COALESCE(SUM(CASE WHEN progress.stage = 0 THEN 1 ELSE 0 END), 0)', 'learning')
      .addSelect(
        `COALESCE(SUM(CASE WHEN progress.stage BETWEEN 1 AND ${MAX_STAGE - 1} THEN 1 ELSE 0 END), 0)`,
        'review',
      )
      .addSelect(`COALESCE(SUM(CASE WHEN progress.stage >= ${MAX_STAGE} THEN 1 ELSE 0 END), 0)`, 'mastered')
      .getRawOne<Record<keyof WordListCountsDto, string | number | null>>();

    return {
      all: Number(raw?.all ?? 0),
      learning: Number(raw?.learning ?? 0),
      review: Number(raw?.review ?? 0),
      mastered: Number(raw?.mastered ?? 0),
    };
  }
}
