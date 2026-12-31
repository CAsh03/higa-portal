/** `bun run local`: the whole app on this computer, with no outside accounts. */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { publishableKey, sampleLogins, samplePassword, startBackend } from './backend';

const root = resolve(import.meta.dirname, '..');
const dataDir = join(root, '.local');
if (process.argv.includes('--reset')) rmSync(dataDir, { recursive: true, force: true });

const appUrl = 'http://localhost:3000';
const backend = await startBackend({ dataDir, appUrl });
const cronSecret = randomBytes(24).toString('hex');
const realKey = process.env['SCRAPECREATORS_API_KEY'];
const app = spawn(process.execPath, ['run', 'dev', '--port', '3000', '--strictPort'], {
  cwd: root, stdio: 'inherit',
  env: {
    ...process.env,
    VITE_LOCAL_COPY: realKey ? 'real-stats' : 'practice-stats',
    VITE_SUPABASE_URL: backend.url, SUPABASE_URL: backend.url,
    VITE_SUPABASE_PUBLISHABLE_KEY: publishableKey, SUPABASE_PUBLISHABLE_KEY: publishableKey,
    SUPABASE_SERVICE_ROLE_KEY: backend.serviceKey, CRON_SECRET: cronSecret,
    ...(realKey ? {} : { SCRAPECREATORS_API_KEY: 'practice', SCRAPECREATORS_BASE_URL: `${backend.url}/practice-stats` }),
  },
});

console.log(`
  App       ${appUrl}
  Mailbox   ${backend.url}/mail  (reset and sign-in links)
  Agency    ${sampleLogins.agency}
  Creator   ${sampleLogins.creator}
  Brand     ${sampleLogins.brand}
  Password  ${samplePassword}
  Stats     ${realKey ? 'real, using your ScrapeCreators key' : 'practice numbers, not real'}
  Data is kept in .local. Start fresh with: bun run local --reset
`);

// Online, GitHub Actions triggers this every hour.
const refresh = () => fetch(`${appUrl}/api/cron/refresh-post-stats`, { method: 'POST', headers: { authorization: `Bearer ${cronSecret}` } }).catch(() => {});
const firstCheck = setTimeout(refresh, 15_000);
const timer = setInterval(refresh, 3_600_000);

let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  clearTimeout(firstCheck);
  clearInterval(timer);
  app.kill();
  await backend.close();
  process.exit(code);
}
app.on('exit', (code) => void stop(code ?? 0));
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
