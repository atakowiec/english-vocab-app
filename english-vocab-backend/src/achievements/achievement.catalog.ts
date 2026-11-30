/**
 * Every achievement, as data. Tracks have five tiers that unlock as one number grows; special
 * achievements are one-off moments and stay hidden ("???") until unlocked.
 * Ids are stored in user_achievement: never rename or reuse one.
 */

/** 1 = Bronze … 5 = Diamond. Special achievements have no tier. */
export const TIER_NAMES = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'] as const;
/** XP for unlocking a tier (index = tier - 1). */
export const TIER_XP = [10, 25, 50, 100, 250] as const;
export const SPECIAL_XP = 40;

/** Numbers the achievements are measured by (see AchievementsService.collectStats). */
export type Metric =
  'longestStreak' | 'wordsLearned' | 'wordsMastered' | 'totalAnswers' | 'bestSpeedStreak' | 'perfectSessions' | 'level';

/** One-off moments, decided by rules in achievement-rules.ts. */
export type Moment = 'nightOwl' | 'earlyBird' | 'weekendWarrior' | 'iceAge' | 'comebackKid' | 'allModes';

type TierDef = { title: string; threshold: number };

export type TrackDef = {
  id: string;
  name: string;
  /** Ionicons name. */
  icon: string;
  metric: Metric;
  /** "{n} days in a row" – {n} becomes the threshold. */
  description: string;
  /** Unit after the progress number, e.g. "words". */
  unit: string;
  tiers: [TierDef, TierDef, TierDef, TierDef, TierDef];
};

export type SpecialDef = {
  id: string;
  moment: Moment;
  title: string;
  icon: string;
  description: string;
  /** Shown while locked, instead of the description. */
  hint: string;
};

export const TRACKS: TrackDef[] = [
  {
    id: 'streak',
    name: 'On Fire',
    icon: 'flame',
    metric: 'longestStreak',
    description: 'Practise {n} days in a row',
    unit: 'days',
    tiers: [
      { title: 'Spark', threshold: 3 },
      { title: 'Kindling', threshold: 7 },
      { title: 'Bonfire', threshold: 30 },
      { title: 'Wildfire', threshold: 100 },
      { title: 'Eternal Flame', threshold: 365 },
    ],
  },
  {
    id: 'vocabulary',
    name: 'Vocabulary',
    icon: 'book',
    metric: 'wordsLearned',
    description: 'Learn {n} words',
    unit: 'words',
    tiers: [
      { title: 'First Words', threshold: 10 },
      { title: 'Chatterbox', threshold: 50 },
      { title: 'Wordsmith', threshold: 150 },
      { title: 'Walking Dictionary', threshold: 500 },
      { title: 'Living Lexicon', threshold: 1500 },
    ],
  },
  {
    id: 'mastery',
    name: 'Mastery',
    icon: 'trophy',
    metric: 'wordsMastered',
    description: 'Master {n} words (all three reviews passed)',
    unit: 'mastered',
    tiers: [
      { title: 'Locked In', threshold: 1 },
      { title: 'Memory Palace', threshold: 10 },
      { title: 'Sharp Mind', threshold: 50 },
      { title: 'Grandmaster', threshold: 200 },
      { title: 'Sage', threshold: 1000 },
    ],
  },
  {
    id: 'dedication',
    name: 'Dedication',
    icon: 'chatbubbles',
    metric: 'totalAnswers',
    description: 'Give {n} answers',
    unit: 'answers',
    tiers: [
      { title: 'Warming Up', threshold: 100 },
      { title: 'Busy Bee', threshold: 500 },
      { title: 'Marathoner', threshold: 2000 },
      { title: 'Unstoppable', threshold: 10000 },
      { title: 'Legend', threshold: 50000 },
    ],
  },
  {
    id: 'lightning',
    name: 'Lightning',
    icon: 'flash',
    metric: 'bestSpeedStreak',
    description: 'Answer {n} Speed Test questions right in a row',
    unit: 'in a row',
    tiers: [
      { title: 'Quick Draw', threshold: 10 },
      { title: 'Lightning', threshold: 25 },
      { title: 'Supersonic', threshold: 50 },
      { title: 'Light Speed', threshold: 100 },
      { title: 'Time Bender', threshold: 200 },
    ],
  },
  {
    id: 'precision',
    name: 'Precision',
    icon: 'sparkles',
    metric: 'perfectSessions',
    description: 'Finish {n} Learning sessions without a single mistake',
    unit: 'perfect',
    tiers: [
      { title: 'Flawless', threshold: 1 },
      { title: 'Sharpshooter', threshold: 5 },
      { title: 'Sniper', threshold: 15 },
      { title: 'Perfectionist', threshold: 40 },
      { title: 'Untouchable', threshold: 100 },
    ],
  },
  {
    id: 'level',
    name: 'Level',
    icon: 'star',
    metric: 'level',
    description: 'Reach level {n}',
    unit: 'level',
    tiers: [
      { title: 'Rising Star', threshold: 5 },
      { title: 'Scholar', threshold: 10 },
      { title: 'Expert', threshold: 15 },
      { title: 'Virtuoso', threshold: 20 },
      { title: 'Legendary', threshold: 30 },
    ],
  },
];

export const SPECIALS: SpecialDef[] = [
  {
    id: 'night-owl',
    moment: 'nightOwl',
    title: 'Night Owl',
    icon: 'moon',
    description: 'Practised between midnight and 4 am',
    hint: 'Some words are best learned under the stars…',
  },
  {
    id: 'early-bird',
    moment: 'earlyBird',
    title: 'Early Bird',
    icon: 'sunny',
    description: 'Practised between 5 and 7 am',
    hint: 'The early bird catches the word.',
  },
  {
    id: 'weekend-warrior',
    moment: 'weekendWarrior',
    title: 'Weekend Warrior',
    icon: 'calendar',
    description: 'Practised on both Saturday and Sunday of a weekend',
    hint: 'No days off. Not even those two.',
  },
  {
    id: 'ice-age',
    moment: 'iceAge',
    title: 'Ice Age',
    icon: 'snow',
    description: 'A streak freeze saved your streak',
    hint: 'Sometimes it pays to keep something on ice.',
  },
  {
    id: 'comeback-kid',
    moment: 'comebackKid',
    title: 'Comeback Kid',
    icon: 'refresh-circle',
    description: 'Built a 3-day streak again after losing one of 7+ days',
    hint: 'Falling is part of it. Getting back up is the trick.',
  },
  {
    id: 'all-modes',
    moment: 'allModes',
    title: 'Jack of All Trades',
    icon: 'color-palette',
    description: 'Answered in all six task types',
    hint: 'Try a bit of everything.',
  },
];

/** "streak-3": tier 3 of the streak track. */
export function tierId(trackId: string, tier: number): string {
  return `${trackId}-${tier}`;
}

export function trackDescription(track: TrackDef, threshold: number): string {
  return track.description.replace('{n}', threshold.toLocaleString('en-US'));
}

export const TOTAL_ACHIEVEMENTS = TRACKS.length * TIER_NAMES.length + SPECIALS.length;
