/**
 * Fails if a migration that already exists on the base commit was changed,
 * renamed or deleted. New files are fine, and the journal may only grow.
 * Usage: `node scripts/check-migrations.ts <base-ref>`
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const DIR = 'packages/db/drizzle';
const JOURNAL = `${DIR}/meta/_journal.json`;
const base = process.argv[2];
if (!base) throw new Error('Usage: node scripts/check-migrations.ts <base-ref>');

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' });
const entries = (json: string) => (JSON.parse(json) as { entries: unknown[] }).entries;

const problems: string[] = [];
const diff = git('diff', '--name-status', '--no-renames', base, 'HEAD', '--', DIR);

for (const line of diff.split('\n').filter(Boolean)) {
  const [status, path] = line.split('\t') as [string, string];
  if (status === 'A') continue;
  if (status === 'M' && path === JOURNAL) {
    const before = entries(git('show', `${base}:${JOURNAL}`));
    const after = entries(readFileSync(JOURNAL, 'utf8'));
    const kept = JSON.stringify(after.slice(0, before.length)) === JSON.stringify(before);
    if (kept) continue;
  }
  problems.push(`${status} ${path}`);
}

if (problems.length > 0) {
  console.error('Deployed migrations are frozen. Add a new migration instead:');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log('Existing migrations are unchanged.');
