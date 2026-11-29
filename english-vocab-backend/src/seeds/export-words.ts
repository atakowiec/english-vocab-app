/**
 * `npm run export:words` – writes every word and scraper status from the database in .env to
 * seeds/words.json.gz. Run it after scraping new words, then commit the file.
 */
import { exportWords, openCliDataSource, SEED_FILE, writeSeedFile } from './word-seed';

async function main() {
  const dataSource = await openCliDataSource();
  try {
    const seed = await exportWords(dataSource);
    writeSeedFile(seed);
    console.log(`Exported ${seed.words.length} words and ${seed.wordStatuses.length} scraper statuses to ${SEED_FILE}`);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
