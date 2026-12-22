/** Read-only checks against a running deployment: `node scripts/smoke.ts <base-url>`. */
const base = process.argv[2]?.replace(/\/$/, '');
if (!base) throw new Error('Usage: node scripts/smoke.ts <base-url>');

type Check = { path: string; status: number; type: string; body?: string };

const checks: Check[] = [
  { path: '/api/v1/health', status: 200, type: 'application/json', body: '"db":"up"' },
  { path: '/', status: 200, type: 'text/html', body: 'id="root"' },
  { path: '/app/session', status: 200, type: 'text/html', body: 'id="root"' },
  { path: '/api/v1/nope', status: 404, type: 'application/problem+json' },
  { path: '/assets/missing.js', status: 404, type: 'application/problem+json' },
];

if (process.env['SMOKE_PWA'] === 'true') {
  checks.push(
    { path: '/sw.js', status: 200, type: 'javascript' },
    { path: '/manifest.webmanifest', status: 200, type: 'application/manifest+json' }
  );
} else {
  console.log('SKIP service worker and manifest (set SMOKE_PWA=true once P2-08 has landed)');
}

async function run({ path, status, type, body }: Check): Promise<string | null> {
  try {
    const res = await fetch(base + path, {
      headers: { accept: 'text/html,application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    if (res.status !== status) return `status ${res.status}, expected ${status}`;
    if (!res.headers.get('content-type')?.includes(type)) return `not ${type}`;
    if (body && !text.includes(body)) return `body lacks ${body}`;
    return null;
  } catch (error) {
    return String(error);
  }
}

let failed = false;
for (const check of checks) {
  let problem = await run(check);
  // A cold instance and a suspended database may need a few seconds.
  for (let attempt = 1; problem && attempt < 6; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    problem = await run(check);
  }
  console.log(problem ? `FAIL ${check.path}: ${problem}` : `ok   ${check.path}`);
  failed ||= problem !== null;
}
process.exit(failed ? 1 : 0);
