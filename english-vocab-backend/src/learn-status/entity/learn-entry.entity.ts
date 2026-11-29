import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import WordEntity from '../../words/dto/word.entity';
import { User } from '../../user/user.entity';
import LearningSession from './learning-session.entity';
import { Language, LearningPhase, LearningSubMode } from '../../app.types';

/**
 * A single answer given by a user, scored by the server.
 * Contains e.g., a word, a date, the session and the sub-mode the user was playing.
 */
@Entity()
@Index(['session', 'questionIndex'], { unique: true })
// Per-user lookups: answer counts per word (getWords) and stats/streaks by date (getUserData).
@Index(['user', 'word'])
@Index(['user', 'date'])
export default class LearnEntry {
  @PrimaryGeneratedColumn()
  id: number;

  // Nullable so answers saved before learning sessions existed are kept.
  // Not named `sessionId`: that column held the old client-generated string id.
  @ManyToOne(() => LearningSession, (session) => session.learnEntries, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'learningSessionId' })
  session: LearningSession | null;

  // Answers go with their word and their user (deleting an account deletes its answers).
  @ManyToOne(() => WordEntity, (word) => word.learnEntries, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'wordId' })
  word: WordEntity;

  // Denormalized from the session so per-user stats don't need a join.
  @ManyToOne(() => User, (user) => user.learnEntries, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column()
  correct: boolean;

  @Column()
  date: Date;

  @Column()
  mode: LearningSubMode;

  @Column({ type: 'int', nullable: true })
  questionIndex: number | null;

  /** Language of the prompt the user saw. */
  @Column({ type: 'varchar', length: 2, nullable: true })
  language: Language | null;

  /** Wrong options that were shown, if any. */
  @Column('json', { nullable: true })
  distractors: string[] | null;

  /** Lifebuoys used before answering; a hinted correct answer is "weak". */
  @Column({ type: 'int', default: 0 })
  hintsUsed: number;

  /** The user pressed "Show answer" (always counts as wrong). */
  @Column({ default: false })
  revealed: boolean;

  @Column({ type: 'varchar', length: 16, nullable: true })
  phase: LearningPhase | null;
}
