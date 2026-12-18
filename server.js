// Starts the dashboard. "node server.js --demo" uses made-up jobs and saves nothing.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localDate, openStore } from './src/store.js';
import { readProjects } from './src/projects.js';
import { createApp } from './src/http.js';

const here = name => fileURLToPath(new URL(name, import.meta.url));
if (existsSync(here('.env'))) process.loadEnvFile(here('.env'));

const demo = process.argv.includes('--demo');
const port = Number(process.env.PORT) || 4170;
const inbox = demo ? here('sample') : resolve(here('.'), process.env.INBOX_DIR || 'data/inbox');
if (!demo) mkdirSync(here('data'), { recursive: true });

const store = openStore(demo ? ':memory:' : here('data/jobs.db'));

// Each copy gets its own name, so changes saved in an older Excel copy are never overwritten.
const excelFolder = demo ? tmpdir() : here('data/excel');
function openWorkbook(content) {
  mkdirSync(excelFolder, { recursive: true });
  const time = new Date().toTimeString().slice(0, 8).replaceAll(':', '.');
  const name = `Job Search ${localDate()} ${time}.xlsx`;
  const file = join(excelFolder, name);
  writeFileSync(file, content);
  const opener = { win32: 'explorer.exe', darwin: 'open' }[process.platform] ?? 'xdg-open';
  spawn(opener, [file], { detached: true, stdio: 'ignore' }).on('error', error => console.error(error.message)).unref();
  return name;
}

// Read fresh every time, so the highlights follow my plans and PROGRESS.md files.
const plans = demo ? here('sample/plans') : process.env.PLANS_DIR;
const projectFolder = demo ? here('sample/projects') : process.env.PROJECTS_DIR;
const projects = () => readProjects(plans, projectFolder);

// My resume facts stay private in data/. Read fresh each time so edits show on the next build.
const profileFile = demo ? here('sample/resume-profile.json') : here('data/resume/profile.json');
const resumeProfile = () => (existsSync(profileFile) ? JSON.parse(readFileSync(profileFile, 'utf8')) : null);

const app = createApp({ store, inbox, demo, openWorkbook, projects, resumeProfile, theme: demo ? null : here('data/theme') });
app.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${port} is busy. The dashboard may already be running: http://localhost:${port}` : error.message);
  process.exit(1);
});
app.listen(port, '127.0.0.1', () => {
  console.log(`Dashboard is running at http://localhost:${port}${demo ? ' (demo data)' : ''}`);
  console.log(`Watching for new jobs in ${inbox}`);
});
