import './load-env.js';
import { createDb } from './client.js';
import { verifyCards } from './verify-cards.js';

const rebuild = process.argv.includes('--rebuild');
const databaseUrl = process.env['DATABASE_URL'];

if (!databaseUrl) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}

const handle = createDb(databaseUrl);

try {
  const result = await verifyCards(handle.db, { rebuild });
  console.log(
    `Checked ${result.usersChecked} user(s), ${result.cardsChecked} card(s). Drift count: ${result.drifts.length}.`
  );

  for (const d of result.drifts) {
    if (d.kind === 'mismatch') {
      console.error(`  MISMATCH user=${d.userId} card=${d.cardId} fields=[${d.fields.join(', ')}]`);
    } else {
      console.error(`  ${d.kind.toUpperCase()} user=${d.userId} card=${d.cardId}`);
    }
  }

  if (result.rebuilt) {
    console.log('Rebuild complete.');
  } else if (result.drifts.length > 0) {
    console.error('Drift detected. Re-run with --rebuild to repair user_card from review_event.');
    process.exitCode = 1;
  }
} finally {
  await handle.close();
}
