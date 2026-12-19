// Starts the dashboard. "node server.js --demo" uses made-up jobs and saves nothing.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localDate, openStore } from './src/store.js';
import { labelProjects, projectFor, readProjects } from './src/projects.js';
import { importInbox } from './src/inbox.js';
import { buildMissing, saveResume } from './src/resume-files.js';
import { aiPlan } from './src/ai-resume.js';
import { checkDeadlines } from './src/deadline.js';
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
  openFile(file);
  return name;
}
function openFile(file) {
  if (process.env.NO_OPEN) return; // for tests: don't pop files open on the screen
  const opener = { win32: 'explorer.exe', darwin: 'open' }[process.platform] ?? 'xdg-open';
  spawn(opener, [file], { detached: true, stdio: 'ignore' }).on('error', error => console.error(error.message)).unref();
}

// Read fresh every time, so the highlights follow my plans and PROGRESS.md files.
const plans = demo ? here('sample/plans') : process.env.PLANS_DIR;
const projectFolder = demo ? here('sample/projects') : process.env.PROJECTS_DIR;
const projects = () => readProjects(plans, projectFolder);

// My resume facts stay private in data/. Read fresh each time so edits show on the next build.
const profileFile = demo ? here('sample/resume-profile.json') : here('data/resume/profile.json');
const resumeProfile = () => (existsSync(profileFile) ? JSON.parse(readFileSync(profileFile, 'utf8')) : null);

// "Make resume PDF": save the tailored resume for one job and open it.
const resumeFolder = demo ? join(tmpdir(), 'job-search-demo-resumes') : here('data/resumes');
// Your own resume file, imported with scripts/import-resume.mjs (private).
const baseFile = here('data/resume/base.json');
const baseResume = () => (existsSync(baseFile) ? JSON.parse(readFileSync(baseFile, 'utf8')) : null);
// "Build resume" and "Make resume PDF" ask Claude when .env has RESUME_AI=claude. Automatic builds never do.
const aiResume = !demo && process.env.RESUME_AI === 'claude'
  ? (lead, project) => aiPlan({ profile: resumeProfile(), base: baseResume(), lead, project, cacheDir: here('data/resume/ai-answers') })
  : null;

// kind: 'pdf' ("Make resume PDF") or 'docx' ("Build resume and export to Word"). Opens the file it made.
async function makeResume(lead, kind = 'pdf') {
  const project = projectFor(lead, projects())?.folder;
  let ai = null;
  if (aiResume) { try { ai = await aiResume(lead, project); } catch (error) { console.log(`Claude was not used for ${lead.title}: ${error.message}`); } }
  const r = await saveResume({ profile: ai?.profile ?? resumeProfile(), lead, project, outDir: resumeFolder, pdf: kind === 'pdf', ...(ai ? { plan: ai.plan } : {}) });
  if (kind === 'pdf' && r.pdf.startsWith('PDF saved')) openFile(r.pdfFile);
  if (kind === 'docx' && r.docx === 'Word file saved') openFile(r.docxFile);
  return { name: r.name, pdf: r.pdf, docx: r.docx, ai: Boolean(ai), warnings: r.warnings, passAt: r.passAt, family: r.family, coverage: r.coverage, missing: r.missing, hasPosting: r.hasPosting };
}

// Automatic: every 30 minutes, take in new jobs from the inbox (n8n puts them there) and make a PDF for
// every green job that has none, or whose PDF is older than my last profile change.
let building = false;
async function autoResumes() {
  if (demo || building || !existsSync(profileFile)) return;
  building = true;
  try {
    const imported = importInbox(store, inbox);
    const made = await buildMissing({ profile: resumeProfile(), profileTime: statSync(profileFile).mtimeMs,
      leads: labelProjects(store.list(), projects()), projects: projects(), outDir: resumeFolder, projectFor });
    const dates = await checkDeadlines(store, { limit: 25 });
    if (dates.found) console.log(`${new Date().toTimeString().slice(0, 5)} found ${dates.found} deadlines in ${dates.checked} postings`);
    if (imported.added || made.length) console.log(`${new Date().toTimeString().slice(0, 5)} took in ${imported.added} new jobs, made ${made.length} resumes${made.map(r => `\n  ${r.name}: ${r.coverage}%, ${r.pdf}`).join('')}`);
  } catch (error) { console.error(`Automatic resumes: ${error.message}`); }
  building = false;
}
if (!demo) { setTimeout(autoResumes, 60_000); setInterval(autoResumes, 30 * 60_000); }

const app = createApp({ store, inbox, demo, openWorkbook, projects, resumeProfile, makeResume, aiResume, theme: demo ? null : here('data/theme') });
app.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${port} is busy. The dashboard may already be running: http://localhost:${port}` : error.message);
  process.exit(1);
});
app.listen(port, '127.0.0.1', () => {
  console.log(`Dashboard is running at http://localhost:${port}${demo ? ' (demo data)' : ''}`);
  console.log(`Watching for new jobs in ${inbox}`);
});
