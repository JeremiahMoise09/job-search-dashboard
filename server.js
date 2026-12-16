// Starts the dashboard. "node server.js --demo" uses made-up jobs and saves nothing.
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './src/store.js';
import { createApp } from './src/http.js';

const here = name => fileURLToPath(new URL(name, import.meta.url));
if (existsSync(here('.env'))) process.loadEnvFile(here('.env'));

const demo = process.argv.includes('--demo');
const port = Number(process.env.PORT) || 4170;
const inbox = demo ? here('sample') : resolve(here('.'), process.env.INBOX_DIR || 'data/inbox');
if (!demo) mkdirSync(here('data'), { recursive: true });

const store = openStore(demo ? ':memory:' : here('data/jobs.db'));
const app = createApp({ store, inbox, demo });
app.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${port} is busy. The dashboard may already be running: http://localhost:${port}` : error.message);
  process.exit(1);
});
app.listen(port, '127.0.0.1', () => {
  console.log(`Dashboard is running at http://localhost:${port}${demo ? ' (demo data)' : ''}`);
  console.log(`Watching for new jobs in ${inbox}`);
});
