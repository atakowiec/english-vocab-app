import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../../user/user.entity';
import LearnEntry from './learn-entry.entity';
import { LearningMode } from '../../app.types';
import type { SessionSummary } from '../learning-progress.types';

/**
 * A single "opening" of a learning mode by a user. Answers are saved against a session.
 */
@Entity()
@Index(['user', 'active'])
export default class LearningSession {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, (user) => user.sessions, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column()
  mode: LearningMode;

  @Column()
  session_start: Date;

  @Column()
  active: boolean;

  /** When the session stopped taking part (ended, evaluated, or replaced by a newer one). */
  @Column({ type: 'datetime', nullable: true })
  endedAt: Date | null;

  /** Word progress was updated from this session's answers (runs once). */
  @Column({ default: false })
  evaluated: boolean;

  /** New words the user marked as "I already know this" during the session. */
  @Column('json', { nullable: true })
  knownWordIds: number[] | null;

  /** Result of the evaluation, returned again if `endSession` is repeated. */
  @Column('json', { nullable: true })
  summary: SessionSummary | null;

  @OneToMany(() => LearnEntry, (entry) => entry.session)
  learnEntries: LearnEntry[];
}
