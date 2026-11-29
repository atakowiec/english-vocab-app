import { Args, Int, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { User } from '../user/user.entity';
import { DictionaryService } from './dictionary.service';
import { MyWordsDto, WordListFilter } from './dto/my-words.dto';

@Resolver()
@UseGuards(GqlAuthGuard)
export class DictionaryResolver {
  constructor(private readonly dictionaryService: DictionaryService) {
    // empty
  }

  /** The words the user has met in Learning Mode, with their progress (searchable, paged). */
  @Query(() => MyWordsDto)
  async myWords(
    @CurrentUser() user: User,
    @Args('filter', { type: () => WordListFilter, defaultValue: WordListFilter.ALL }) filter: WordListFilter,
    @Args('search', { type: () => String, nullable: true }) search: string | null,
    @Args('offset', { type: () => Int, defaultValue: 0 }) offset: number,
    @Args('limit', { type: () => Int, defaultValue: 30 }) limit: number,
  ): Promise<MyWordsDto> {
    return await this.dictionaryService.getMyWords(user, filter, search, offset, limit);
  }
}
