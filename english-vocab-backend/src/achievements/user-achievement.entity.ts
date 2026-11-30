import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../user/user.entity';

/** An achievement a user has unlocked (ids from achievement.catalog.ts). */
@Entity()
@Index(['user', 'achievementId'], { unique: true })
export default class UserAchievement {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ length: 64 })
  achievementId: string;

  @Column({ type: 'datetime' })
  unlockedAt: Date;

  /** The app has shown the unlock celebration. */
  @Column({ default: false })
  seen: boolean;
}
