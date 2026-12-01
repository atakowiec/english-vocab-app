import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import WordEntity from './dto/word.entity';
import { WordsService } from './words.service';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { User } from '../user/user.entity';
import { Throttle } from '@nestjs/throttler';
import { GqlThrottlerGuard } from '../auth/gql-throttler.guard';

@Resolver()
export class WordsResolver {
  constructor(private readonly wordsService: WordsService) {
    // empty
  }

  /** Public (no login needed), so it is rate limited per client. */
  @Query(() => WordEntity)
  @UseGuards(GqlThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async wordOfTheDay(): Promise<WordEntity> {
    return await this.wordsService.getWordOfTheDay();
  }

  @Mutation(() => Boolean)
  @UseGuards(GqlAuthGuard)
  async saveWordReport(
    @Args('wordId', { type: () => Int }) wordId: number,
    @Args('reason') reason: string,
    @CurrentUser() user: User,
  ): Promise<boolean> {
    await this.wordsService.saveWordReport(wordId, reason, user);

    return true;
  }
}
