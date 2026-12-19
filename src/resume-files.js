// Saves a tailored resume for one job as HTML, PDF and a short report in data/resumes.
// Used by "npm run resumes", by the "Make resume PDF" button, and by the automatic build of new green jobs.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { planResume, renderResume } from './resume.js';

const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const CSS = readFileSync(new URL('../public/resume.css', import.meta.url), 'utf8');
const FILL = readFileSync(new URL('../public/resume-fill.js', import.meta.url), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));

export const resumeName = lead => `${lead.company} - ${lead.title}`.replace(/[^\w ,.&()-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
export const resumePdf = (outDir, lead) => join(outDir, `${resumeName(lead)}.pdf`);

// Edge's headless mode prints a page to PDF without opening a window. It sometimes finishes writing the file
// a moment after it exits, and once in a while not at all, so wait for the file and try a second time.
export async function printPdf(htmlFile, pdfFile, edge = EDGE) {
  if (!edge) return 'no PDF (Edge not found)';
  rmSync(pdfFile, { force: true });
  for (let attempt = 1; attempt <= 2; attempt++) {
    const profileDir = mkdtempSync(join(tmpdir(), 'resume-edge-'));
    await new Promise(done => execFile(edge, ['--headless', '--disable-gpu', '--no-pdf-header-footer', `--user-data-dir=${profileDir}`,
      `--print-to-pdf=${pdfFile}`, pathToFileURL(htmlFile).href], { timeout: 60_000 }, () => done()));
    for (let waited = 0; waited < 10_000 && !existsSync(pdfFile); waited += 250) await sleep(250);
    // Edge's helper processes can hold the folder for a moment after it exits.
    try { rmSync(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch {}
    if (existsSync(pdfFile)) return attempt === 1 ? 'PDF saved' : 'PDF saved on the second try';
  }
  return 'PDF failed';
}

export async function saveResume({ profile, lead, project, outDir, edge = EDGE, plan = planResume(profile, lead, { project }) }) {
  const name = resumeName(lead);
  mkdirSync(outDir, { recursive: true });
  const html = join(outDir, `${name}.html`);
  writeFileSync(html, renderResume(profile, lead, plan, { styles: CSS, script: FILL, report: false }));
  writeFileSync(join(outDir, `${name} - report.txt`), [
    `${lead.title} at ${lead.company} (${plan.family} job)`,
    `Keywords covered: ${plan.coverage}% (${plan.met.length} of ${plan.needed.length}). A recruiter wants ${plan.passAt}%.`,
    `Missing: ${plan.missing.join(', ') || 'none'}`,
    plan.added.length ? `Planned skills to add (you will learn them) (${plan.coverageWithAdded}% with them): ${plan.added.join(', ')}` : '',
    plan.hasPosting ? '' : 'No full posting saved: paste it into the job details for a closer match.',
    ...plan.warnings, ...plan.checks,
  ].filter(Boolean).join('\n') + '\n');
  const pdf = await printPdf(html, join(outDir, `${name}.pdf`), edge);
  return { name, pdf, pdfFile: join(outDir, `${name}.pdf`), family: plan.family, group: plan.group, passAt: plan.passAt, coverage: plan.coverage,
    missing: plan.missing, warnings: [...plan.warnings, ...plan.checks], hasPosting: plan.hasPosting };
}

// Builds resumes for green jobs that have no PDF yet, or whose PDF is older than my last profile change.
export async function buildMissing({ profile, profileTime = 0, leads, projects, outDir, projectFor, edge = EDGE }) {
  const made = [];
  for (const lead of leads) {
    const pdf = resumePdf(outDir, lead);
    if (!lead.project || (existsSync(pdf) && statSync(pdf).mtimeMs >= profileTime)) continue;
    made.push(await saveResume({ profile, lead, project: projectFor(lead, projects)?.folder, outDir, edge }));
  }
  return made;
}
