# Database: migrations and seeding

The schema is managed by **TypeORM migrations** in `src/migrations/`. The word list comes from
**`seeds/words.json.gz`**, a versioned export that every environment is seeded from.
`DB_SYNCHRONIZE` stays `false`, in development too.

All commands run in `english-vocab-backend/` and use the database from `.env` (variables set
in the shell win, which is handy for pointing a command at another database).

| Command | What it does |
|---|---|
| `npm run db:setup` | Runs pending migrations, then seeds the words. Use it for a new database. |
| `npm run migration:run` | Applies pending migrations. |
| `npm run migration:revert` | Rolls back the latest migration. |
| `npm run migration:show` | Lists migrations and whether they have run. |
| `npm run migration:generate -- src/migrations/Name` | Creates a migration from the difference between the entities and the database. |
| `npm run migration:create -- src/migrations/Name` | Creates an empty migration (for data changes). |
| `npm run migration:check` | Fails if the entities changed without a migration (good for CI). |
| `npm run seed:words` | Upserts `seeds/words.json.gz`. Safe to run again. |
| `npm run export:words` | Writes all words and scraper statuses from the database to `seeds/words.json.gz`. |

The CLI runs on the compiled code (`dist/`), so these scripts run `nest build` first.

## New database

```sh
docker compose up -d          # in the repo root
npm run db:setup              # in english-vocab-backend/
```

## Dates and time zones

- Every datetime is stored in **UTC**: the driver runs with `timezone: 'Z'`, and the database
  session must be UTC too (`--default-time-zone=+00:00`, see `docker-compose.yml`). The app checks
  this at startup: it refuses to start in production otherwise, and warns in development.
  Recreate the container after changing the compose file: `docker compose up -d --force-recreate mysql`.
- "Today", "this week" and "due today" are computed in the **user's time zone** (`user.timezone`,
  sent by the app) with `src/utils/timezone.util.ts`, never with `CURDATE()`/`NOW()` in SQL.
- The `UtcTimes` migration converted older data, which was written in the app server's local time,
  from `DB_LEGACY_TIMEZONE` (default `Europe/Warsaw`) to UTC. Set `DB_LEGACY_TIMEZONE=UTC` before
  running it on a database whose app server already ran in UTC.
- `daily_activity` has one row per user per local day with answers (kept up to date in the same
  transaction that saves answers). The streak and "played today" read it instead of `learn_entry`.

## Changing an entity

1. Change the entity.
2. `npm run migration:generate -- src/migrations/AddSomething`
3. Read the generated SQL (TypeORM sometimes drops and re-creates a column where a rename was meant),
   then run `npx prettier --write src/migrations`.
4. `npm run migration:run`, then commit the entity and the migration together.

Data changes that existing databases also need (backfills, renamed values) go into a migration too,
via `migration:create`.

## Words

- `npm run seed:words` matches words by `contentKey` (SHA-1 of English word, Polish word, type and
  definition), so re-seeding never changes ids and never duplicates rows. It updates `base_word_en`,
  tags, examples and other forms of existing words, keeps their `banned` flag, and never turns a
  fetched scraper status back into not fetched.
- After scraping new words (`/scrapper/*`), run `npm run export:words` and commit the new
  `seeds/words.json.gz`.
- New words saved by the scraper get their `contentKey` in `WordsService.save`; a word whose content
  already exists is not stored twice.

The current seed was built from the September 2025 database dump: 14,075 words and 31,249 scraper
statuses. 82 rows of that dump were left out because they are not usable as questions: a Polish side that
is only a dash, usage notes instead of translations (e.g. "nie tłumaczy się", "(= …)"), and affixes
like `audio-` or `-less`.

Raw `*.sql` dumps in the repo root are git-ignored: they contain users and password hashes.

## Moving an existing development database

A database that was created with `DB_SYNCHRONIZE=true` has no migration history, so
`migration:run` would try to create tables that exist. Start it fresh:

1. If you scraped words that aren't in the seed yet, export them first: `npm run export:words`.
2. Recreate the database. With docker compose, `docker compose down -v` deletes the volume and
   **all data in it** (users, answers, progress).
3. `docker compose up -d`, then `npm run db:setup`.

## Production

- Take a backup before migrating: `mysqldump --single-transaction english_vocab_app > backup.sql`.
- Run `npm run migration:run` (and `npm run seed:words` on a new database) as a deploy step before
  starting the new version. The app never runs migrations itself.
