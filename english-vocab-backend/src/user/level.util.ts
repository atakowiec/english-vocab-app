/** XP needed for level 2; each next level needs 20% more. */
const FIRST_LEVEL_XP = 10;
const LEVEL_GROWTH = 1.2;

export type LevelProgress = { level: number; currentExp: number; requiredExp: number };

/** The level for a total amount of XP, and the progress within it. */
export function levelFromExp(exp: number): LevelProgress {
  let level = 1;
  let requiredExp = FIRST_LEVEL_XP;
  let currentExp = exp;

  while (currentExp >= requiredExp) {
    level++;
    currentExp -= requiredExp;
    requiredExp = Math.floor(requiredExp * LEVEL_GROWTH);
  }

  return { level, currentExp, requiredExp };
}
