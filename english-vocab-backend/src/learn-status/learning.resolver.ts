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
import SessionSummaryDto from './dto/session-summary.dto';
import { DEFAULT_SESSION_SIZE } from './learning-progress.service';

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

  /** Ends a session that was played to the end; learning sessions return the recap. */
  @Mutation(() => SessionSummaryDto)
  async endSession(
    @CurrentUser() user: User,
    @Args('sessionId', { type: () => Int }) sessionId: number,
  ): Promise<SessionSummaryDto> {
    return await this.learningService.endSession(user, sessionId);
  }

  /** "I already know this" for a new word in a learning session. */
  @Mutation(() => Boolean)
  async markWordKnown(
    @CurrentUser() user: User,
    @Args('sessionId', { type: () => Int }) sessionId: number,
    @Args('wordId', { type: () => Int }) wordId: number,
  ): Promise<boolean> {
    await this.learningService.markWordKnown(user, sessionId, wordId);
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
    @Args('count', { type: () => Int, defaultValue: DEFAULT_SESSION_SIZE }) count: number,
  ): Promise<GameWord[]> {
    return await this.learningService.getWords(mode, user, count);
  }
}
