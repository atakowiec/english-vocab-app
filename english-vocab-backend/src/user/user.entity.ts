import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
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
}
