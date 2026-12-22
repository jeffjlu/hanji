/** Applies pending migrations without drizzle-kit, for the release step. */
import { loadDbConfig } from './config.js';
import { loadDotEnv } from './load-env.js';
import { migrateDatabaseFromURL } from './migrate.js';

loadDotEnv();
await migrateDatabaseFromURL(loadDbConfig().DATABASE_URL);
console.log('Migrations applied.');
