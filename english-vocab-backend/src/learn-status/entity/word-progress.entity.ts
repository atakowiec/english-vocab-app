import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../user/user.entity';
import WordEntity from '../../words/dto/word.entity';
import type { ModeStats } from '../learning-progress.types';

/**
 * How far a user is with one word (spaced repetition), updated after each learning session.
 *
 * Stages: 0 = not learned, 1 = learned once, 2 / 3 = first / second review passed,
 * 4 = mastered (comes back after a long maintenance interval).
 */
@Entity()
@Index(['user', 'word'], { unique: true })
@Index(['user', 'nextReviewAt'])
@Index(['user', 'stage'])
export default class WordProgress {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ManyToOne(() => WordEntity, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'wordId' })
  word: WordEntity;

  @Column({ type: 'int', default: 0 })
  stage: number;

  /** When the word is due for its next review; null while it is not learned. */
  @Column({ type: 'datetime', nullable: true })
  nextReviewAt: Date | null;

  @Column({ type: 'datetime', nullable: true })
  lastSeenAt: Date | null;

  /** Correct / wrong answers per sub-mode, used to pick the mode a word was practised least in. */
  @Column('json', { nullable: true })
  modeStats: ModeStats | null;

  /** Failed reviews. */
  @Column({ type: 'int', default: 0 })
  lapses: number;

  /** When the user first met the word. */
  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
