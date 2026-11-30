import { Field, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class AchievementDto {
  /** e.g. "streak-3" (a track tier) or "night-owl" (special). */
  @Field()
  id: string;

  /** null for special achievements. */
  @Field(() => String, { nullable: true })
  trackId: string | null;

  @Field(() => String, { nullable: true })
  trackName: string | null;

  /** 1 (Bronze) to 5 (Diamond); null for special achievements. */
  @Field(() => Int, { nullable: true })
  tier: number | null;

  @Field(() => String, { nullable: true })
  tierName: string | null;

  /** "???" for a special achievement that is still locked. */
  @Field()
  title: string;

  /** What to do; the hint for a locked special achievement. */
  @Field()
  description: string;

  /** Ionicons name. */
  @Field()
  icon: string;

  /** XP added when it unlocks. */
  @Field(() => Int)
  xp: number;

  @Field(() => Int, { nullable: true })
  threshold: number | null;

  /** Current value toward the threshold (capped at it). */
  @Field(() => Int)
  progress: number;

  /** Unit of the progress, e.g. "words". */
  @Field(() => String, { nullable: true })
  unit: string | null;

  @Field()
  unlocked: boolean;

  @Field(() => Date, { nullable: true })
  unlockedAt: Date | null;

  /** A special achievement that is still hidden. */
  @Field()
  secret: boolean;
}

@ObjectType()
export class AchievementsDto {
  @Field(() => [AchievementDto])
  achievements: AchievementDto[];

  @Field(() => Int)
  unlocked: number;

  @Field(() => Int)
  total: number;

  /** XP earned from achievements so far. */
  @Field(() => Int)
  xpEarned: number;
}
