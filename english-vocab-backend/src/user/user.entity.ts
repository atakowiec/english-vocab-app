import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { Field, Int, ObjectType } from '@nestjs/graphql';
import LearningSession from '../learn-status/entity/learning-session.entity';
import LearnEntry from '../learn-status/entity/learn-entry.entity';

@ObjectType()
@Entity()
export class User {
  @Field(() => Int)
  @PrimaryGeneratedColumn()
  id: number;

  @Field()
  @Column({ unique: true })
  email: string;

  @Field()
  @Column({ unique: true })
  name: string;

  @Column()
  password: string;

  @OneToMany(() => LearningSession, (session) => session.user)
  sessions: LearningSession[];

  @OneToMany(() => LearnEntry, (entry) => entry.user)
  learnEntries: LearnEntry[];

  @Column({ default: 0 })
  exp: number;

  /** IANA time zone the app reported (e.g. "Europe/Warsaw"); decides what "today" means for the user. */
  @Column({ type: 'varchar', length: 64, default: 'Europe/Warsaw' })
  timezone: string;

  /** Unused streak freezes (0 to MAX_STREAK_FREEZES); each one covers a missed day. */
  @Column({ default: 0 })
  streakFreezes: number;

  /** Local day ("YYYY-MM-DD") the last freeze was earned, so a milestone day awards only once. */
  @Column({ type: 'varchar', length: 10, nullable: true })
  streakFreezeEarnedOn: string | null;

  /** Most Speed Test answers right in a row, ever (the Lightning achievements). */
  @Column({ default: 0 })
  bestSpeedStreak: number;

  /** Part of every token; bumped when the password changes, which signs out all other devices. */
  @Column({ default: 0 })
  tokenVersion: number;

  /** bcrypt hash of the emailed password reset code, while a reset is pending. */
  @Column({ type: 'varchar', length: 60, nullable: true })
  passwordResetHash: string | null;

  @Column({ type: 'datetime', nullable: true })
  passwordResetExpiresAt: Date | null;

  /** Wrong codes entered for the pending reset; the code stops working after a few. */
  @Column({ default: 0 })
  passwordResetAttempts: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
