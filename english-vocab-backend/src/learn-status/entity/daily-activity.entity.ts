import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, ValueTransformer } from 'typeorm';
import { User } from '../../user/user.entity';

/** DATE columns arrive as a Date at UTC midnight (driver timezone 'Z'); keep them as "YYYY-MM-DD". */
const dayTransformer: ValueTransformer = {
  to: (value: string) => value,
  from: (value: Date | string | null) => (value instanceof Date ? value.toISOString().slice(0, 10) : value),
};

/**
 * One row per user per day they answered anything, the day being their local calendar day when
 * they answered. Kept up to date when answers are saved, so the streak and "played today" read a
 * few small rows instead of the user's whole answer history.
 */
@Entity()
@Index(['user', 'day'], { unique: true })
export default class DailyActivity {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  /** "YYYY-MM-DD" in the user's time zone. */
  @Column({ type: 'date', transformer: dayTransformer })
  day: string;

  @Column({ default: 0 })
  answers: number;

  @Column({ default: 0 })
  correctAnswers: number;

  /** A missed day covered by a streak freeze: it keeps the streak going but doesn't add to it. */
  @Column({ default: false })
  frozen: boolean;
}
