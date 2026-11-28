import { Field, ObjectType } from '@nestjs/graphql';
import WordEntity from './word.entity';
import WordLearnStatusDto from './word-learn-status.dto';
import WordProgressDto from '../../learn-status/dto/word-progress.dto';

/**
 * A GraphQL object type representing a game word, including all the data needed for the frontend
 * like all the word information, similar words for test mode, etc.
 */
@ObjectType()
export default class GameWord {
  @Field(() => WordEntity)
  word: WordEntity;

  @Field(() => WordLearnStatusDto)
  wordLearnStatus: WordLearnStatusDto;

  @Field(() => [String])
  similarEnWords: string[];

  @Field(() => [String])
  similarPlWords: string[];

  /** Only for learning words. */
  @Field(() => WordProgressDto, { nullable: true })
  progress?: WordProgressDto | null;
}
