/** Applies pending migrations without drizzle-kit, for the release step. */
import { ConfigError, loadDbConfig } from './config.js';
import { loadDotEnv } from './load-env.js';
import { migrateDatabaseFromURL } from './migrate.js';

async function main(): Promise<void> {
  loadDotEnv();
  await migrateDatabaseFromURL(loadDbConfig().DATABASE_URL);
  console.log('Migrations applied.');
}

main().catch((err: unknown) => {
  console.error(err instanceof ConfigError ? err.message : err);
  process.exitCode = 1;
});
