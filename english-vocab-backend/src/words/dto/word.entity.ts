import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { Field, Int, ObjectType } from '@nestjs/graphql';
import LearnEntry from '../../learn-status/entity/learn-entry.entity';

@Entity({ name: 'word' })
@ObjectType()
export default class WordEntity {
  @PrimaryGeneratedColumn()
  @Field(() => Int)
  id: number;

  @Column()
  @Field()
  word_en: string;

  @Column()
  @Field()
  word_pl: string;

  @Column({ nullable: true })
  @Field({ nullable: true })
  base_word_en?: string;

  @Column({ length: 1023, nullable: true })
  @Field({ nullable: true })
  definition_en?: string;

  @Column({ nullable: true })
  @Field({ nullable: true })
  type?: string;

  @Column('json')
  @Field(() => [String])
  tags: string[] = [];

  @Column('json')
  @Field(() => [String])
  examples: string[] = [];

  @Column('json')
  @Field(() => [String])
  other_forms: string[] = [];

  @Column('boolean', { default: false })
  @Field({ nullable: true })
  banned?: boolean;

  /** SHA-1 of word_en, word_pl, type and definition (see wordContentKey); unique, used by seeding. */
  @Column({ type: 'char', length: 40, unique: true })
  contentKey: string;

  @OneToMany(() => LearnEntry, (status) => status.word)
  learnEntries: LearnEntry[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
