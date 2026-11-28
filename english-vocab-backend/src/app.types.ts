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

registerEnumType(Language, {
  name: 'Language',
});
