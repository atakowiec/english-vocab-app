import { registerEnumType } from '@nestjs/graphql';

export enum LearningMode {
  SPEED_TEST = 'SPEED_TEST',
  LEARNING = 'LEARNING',
}

/** The question type a single answer was given in (a learning session mixes several). */
export enum LearningSubMode {
  BUILDING = 'BUILDING',
  DEFINITION = 'DEFINITION',
  INPUT = 'INPUT',
  PAIR = 'PAIR',
  SPEED_TEST = 'SPEED_TEST',
  TEST = 'TEST',
}

/** The part of a learning session an answer was given in. */
export enum LearningPhase {
  /** First look at new words (Pair, Test or Definition). */
  INTRO = 'INTRO',
  /** Two tasks per word (Test/Definition, then Definition/Input/Building); a failed one repeats. */
  PRACTICE = 'PRACTICE',
  /** Final Speed Test round; a word repeats until it is answered correctly. */
  SPEED_CHECK = 'SPEED_CHECK',
}

export enum Language {
  EN = 'en',
  PL = 'pl',
}

registerEnumType(LearningMode, {
  name: 'LearningMode',
});

registerEnumType(LearningSubMode, {
  name: 'LearningSubMode',
});

registerEnumType(LearningPhase, {
  name: 'LearningPhase',
});

registerEnumType(Language, {
  name: 'Language',
});
