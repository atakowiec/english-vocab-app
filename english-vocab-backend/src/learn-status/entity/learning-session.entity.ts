import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../../user/user.entity';
import LearnEntry from './learn-entry.entity';
import { LearningMode } from '../../app.types';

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

  @OneToMany(() => LearnEntry, (entry) => entry.session)
  learnEntries: LearnEntry[];
}
