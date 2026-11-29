/**
 * `npm run seed:words` – upserts seeds/words.json.gz into the database from .env.
 * Run the migrations first (`npm run db:setup` does both).
 */
import { openCliDataSource, readSeedFile, SEED_FILE, seedWords } from './word-seed';

async function main() {
  const dataSource = await openCliDataSource();
  try {
    if (await dataSource.showMigrations()) {
      throw new Error('The database has pending migrations. Run `npm run migration:run` first.');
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
