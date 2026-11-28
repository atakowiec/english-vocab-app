import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import WordEntity from '../../words/word.entity';
import { User } from '../../user/user.entity';

/**
 * A class that represents a single entry in user's learning.
 * It literally represents a single given answer.
 * Contains e.g., a word, a date and the game mode that the user was playing
 */
@Entity()
@Index(['user', 'sessionId', 'questionIndex'], { unique: true })
// Per-user lookups: answer counts per word (getNextWords) and stats/streaks by date (getUserData).
@Index(['user', 'word'])
@Index(['user', 'date'])
export default class WordLearnEntry {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => WordEntity, (word) => word.learnStatuses)
  @JoinColumn({ name: 'wordId' })
  word: WordEntity;

  @ManyToOne(() => User, (user) => user.wordLearnEntries)
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column()
  correct: boolean;

  @Column()
  date: Date;

  @Column()
  mode: string;

  @Column({ nullable: true })
  sessionId?: string;

  @Column({ type: 'int', nullable: true })
  questionIndex?: number;
}
