import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { CurrentUser } from '../auth/current-user.decorator';
import { User } from '../user/user.entity';
import { UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { GqlAuthGuard } from '../auth/auth.guard';
import { GqlThrottlerGuard } from '../auth/gql-throttler.guard';
import { GivenAnswerInput } from './dto/given-answer.input';
import { LearningService } from './learning.service';
import GameWord from '../words/dto/game-word.dto';
import { LearningMode } from '../app.types';

@Resolver()
@UseGuards(GqlAuthGuard)
export class LearningResolver {
  constructor(private readonly learningService: LearningService) {
    // empty
  }

  /** Starts a session of the given mode and returns its id (answers are saved against it). */
  @Mutation(() => Int)
  @UseGuards(GqlThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async startSession(
    @CurrentUser() user: User,
    @Args('mode', { type: () => LearningMode }) mode: LearningMode,
  ): Promise<number> {
    return (await this.learningService.startSession(user, mode)).id;
  }

  @Mutation(() => Boolean)
  async endSession(
    @CurrentUser() user: User,
    @Args('sessionId', { type: () => Int }) sessionId: number,
  ): Promise<boolean> {
    await this.learningService.endSession(user, sessionId);
    return true;
  }

  @Mutation(() => Boolean)
  async saveAnswers(
    @CurrentUser() user: User,
    @Args('sessionId', { type: () => Int }) sessionId: number,
    @Args({ name: 'answers', type: () => [GivenAnswerInput] }) answers: GivenAnswerInput[],
  ): Promise<boolean> {
    await this.learningService.saveAnswers(user, sessionId, answers);
    return true;
  }

  @Query(() => [GameWord])
  async getWords(
    @CurrentUser() user: User,
    @Args('mode', { type: () => LearningMode }) mode: LearningMode,
  ): Promise<GameWord[]> {
    return await this.learningService.getWords(mode, user);
  }
}
