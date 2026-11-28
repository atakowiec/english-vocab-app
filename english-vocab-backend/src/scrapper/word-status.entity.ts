import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity()
export default class WordStatus {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  word: string;

  @Column()
  fetched: boolean;

  /** The page could not be scraped; the word is skipped (reset fetched/failed to retry it). */
  @Column({ default: false })
  failed: boolean;
}
