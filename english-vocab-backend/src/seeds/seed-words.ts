/**
 * `npm run seed:words` – upserts seeds/words.json.gz into the database from .env.
 * Run the migrations first (`npm run db:setup` does both).
 *
 * `--if-empty` seeds only when the database has no words yet. The Docker image uses it on every
 * start, so a new server gets the word list without an extra step and later starts cost nothing.
 */
import { openCliDataSource, readSeedFile, SEED_FILE, seedWords } from './word-seed';

async function main() {
  const ifEmpty = process.argv.includes('--if-empty');
  const dataSource = await openCliDataSource();
  try {
    if (await dataSource.showMigrations()) {
      throw new Error('The database has pending migrations. Run `npm run migration:run` first.');
    }

    if (ifEmpty) {
      const [row] = await dataSource.query<{ n: string | number }[]>('SELECT COUNT(*) AS n FROM `word`');
      if (Number(row.n) > 0) {
        console.log(`Words already seeded (${row.n} words), skipping.`);
        return;
      }
    }

    const seed = readSeedFile();
    console.log(`Seeding from ${SEED_FILE} (exported ${seed.exportedAt})`);
    const result = await seedWords(dataSource, seed);
    console.log(
      `Words: ${result.wordsInserted} new, ${result.wordsInFile - result.wordsInserted} already there (${result.wordsInFile} in file)`,
    );
    console.log(
      `Scraper statuses: ${result.statusesInserted} new, ${result.statusesInFile - result.statusesInserted} already there`,
    );
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
