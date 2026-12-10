// Two checks on a built Worker (run after `pnpm build:worker`):
//   1. Size: the compressed upload must stay under a budget below the Workers Free limit (3 MiB), so a new
//      dependency fails here instead of failing the deploy.
//   2. Secrets: the build copies `.env*` files into the bundle as fallback values. Secrets belong in `.dev.vars`
//      (local) and `wrangler secret put` (production); anything secret-looking that got bundled is reported.
// Usage: pnpm check:bundle            (fails on size; warns on secrets)
//        pnpm check:bundle --strict   (also fails on secrets — use this before a production deploy)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const BUDGET_KIB = 2.8 * 1024;
const strict = process.argv.includes('--strict');
let failed = false;

if (!existsSync('.open-next/worker.js')) {
  console.error('Build the worker first: pnpm build:worker');
  process.exit(1);
}

/* 1. Size ---------------------------------------------------------------------------------------------- */
let output = '';
try {
  output = execFileSync('pnpm', ['exec', 'wrangler', 'deploy', '--dry-run', '--outdir', '.wrangler/dry-run'], { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
} catch (error) {
  console.error('wrangler dry run failed:\n', error.stdout ?? '', error.stderr ?? '');
  process.exit(1);
}
const match = output.match(/gzip:\s*([\d.,]+)\s*KiB/i);
if (!match) {
  console.error('Could not read the compressed size from wrangler output:\n', output.slice(-600));
  process.exit(1);
}
const gzipKib = Number(match[1].replace(/,/g, ''));
const line = `Worker bundle: ${(gzipKib / 1024).toFixed(2)} MiB compressed (budget ${(BUDGET_KIB / 1024).toFixed(1)} MiB, platform limit 3 MiB on Workers Free)`;
if (gzipKib > BUDGET_KIB) {
  console.error(`FAIL  ${line}\n      Run \`node scripts/analyze-bundle.mjs\` to see what grew.`);
  failed = true;
} else console.log(`ok    ${line}`);

/* 2. Secrets ------------------------------------------------------------------------------------------- */
const envModule = '.open-next/cloudflare/next-env.mjs';
if (existsSync(envModule)) {
  const names = [...new Set([...readFileSync(envModule, 'utf8').matchAll(/"([A-Z][A-Z0-9_]*)"\s*:\s*"[^"]+"/g)].map((m) => m[1]))];
  const secret = names.filter((name) => /SECRET|_KEY$|TOKEN|PASSWORD|PRIVATE/.test(name));
  if (secret.length) {
    const report = `${secret.length} secret-looking value(s) are baked into the Worker bundle from a .env file: ${secret.join(', ')}\n      Move them to .dev.vars (local) / \`wrangler secret put\` (production), delete them from .env, and rebuild.`;
    if (strict) {
      console.error(`FAIL  ${report}`);
      failed = true;
    } else console.warn(`warn  ${report}`);
  } else console.log('ok    No secrets found in the bundled environment file.');
}

process.exit(failed ? 1 : 0);
