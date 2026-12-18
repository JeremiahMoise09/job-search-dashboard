// Builds a tailored resume for each job my finished projects were planned from (the green rows).
//   npm run resumes              jobs whose project is done
//   npm run resumes -- --all     every green job, even if the project is still being built
//   npm run resumes -- --id 173  one job, green or not
// Each resume is saved in data/resumes as HTML and PDF, with a short report of missing keywords.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openStore } from '../src/store.js';
import { labelProjects, projectFor, readProjects } from '../src/projects.js';
import { planResume, renderResume } from '../src/resume.js';

const here = name => fileURLToPath(new URL(`../${name}`, import.meta.url));
if (existsSync(here('.env'))) process.loadEnvFile(here('.env'));
const args = process.argv.slice(2);
const onlyId = Number(args[args.indexOf('--id') + 1]) || 0;

const profileFile = here('data/resume/profile.json');
if (!existsSync(profileFile)) {
  console.error('No resume profile. Copy sample/resume-profile.json to data/resume/profile.json and fill it in.');
  process.exit(1);
}
const profile = JSON.parse(readFileSync(profileFile, 'utf8'));
const store = openStore(here('data/jobs.db'));
const projects = readProjects(process.env.PLANS_DIR, process.env.PROJECTS_DIR);
const leads = labelProjects(store.list(), projects).filter(lead =>
  onlyId ? lead.id === onlyId : lead.project_state === 'done' || (args.includes('--all') && lead.project));

if (!leads.length) {
  console.log(onlyId ? `No job with id ${onlyId}.`
    : 'No green jobs with a finished project yet. Use --all to include projects still being built.');
  process.exit(0);
}

// Edge is on every Windows PC, and its headless mode prints a page to PDF without opening a window.
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const css = readFileSync(here('public/resume.css'), 'utf8');
const out = here('data/resumes');
mkdirSync(out, { recursive: true });
const safe = text => text.replace(/[^\w ,.&()-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

// Edge sometimes finishes writing the PDF a moment after it exits, and once in a while not at all,
// so wait for the file and try a second time before giving up.
function printPdf(html, pdfFile) {
  rmSync(pdfFile, { force: true });
  for (let attempt = 1; attempt <= 2; attempt++) {
    const profileDir = mkdtempSync(join(tmpdir(), 'resume-edge-'));
    try {
      execFileSync(edge, ['--headless', '--disable-gpu', '--no-pdf-header-footer', `--user-data-dir=${profileDir}`,
        `--print-to-pdf=${pdfFile}`, pathToFileURL(html).href], { stdio: 'ignore', timeout: 60_000 });
    } catch {}
    for (let waited = 0; waited < 10_000 && !existsSync(pdfFile); waited += 250) execFileSync('powershell', ['-NoProfile', '-Command', 'Start-Sleep -Milliseconds 250']);
    // Edge's helper processes can hold the folder for a moment after it exits.
    try { rmSync(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch {}
    if (existsSync(pdfFile)) return attempt === 1 ? 'PDF saved' : 'PDF saved on the second try';
  }
  return 'PDF failed';
}

for (const lead of leads) {
  const plan = planResume(profile, lead, { project: projectFor(lead, projects)?.folder });
  const name = safe(`${lead.company} - ${lead.title}`);
  const html = join(out, `${name}.html`);
  writeFileSync(html, renderResume(profile, lead, plan, { styles: css, report: false }));
  writeFileSync(join(out, `${name} - report.txt`), [
    `${lead.title} at ${lead.company} (${plan.family} job)`,
    `Keywords covered: ${plan.coverage}% (${plan.met.length} of ${plan.needed.length}). A recruiter wants 75%.`,
    `Missing: ${plan.missing.join(', ') || 'none'}`,
    plan.hasPosting ? '' : 'No full posting saved: paste it into the job details for a closer match.',
    ...plan.warnings, ...plan.checks,
  ].filter(Boolean).join('\n') + '\n');

  const pdf = edge ? printPdf(html, join(out, `${name}.pdf`)) : 'no PDF (Edge not found)';
  console.log(`${name}: ${plan.coverage}% of keywords, ${pdf}. Missing: ${plan.missing.join(', ') || 'none'}`);
}
console.log(`Saved in ${out}`);
store.close();
