// Links jobs to the portfolio project that was planned from them.
// A plan is a markdown file with a "Jobs This Proves You For" table. The project itself is a folder
// with a PROGRESS.md checklist. A plan counts once its folder exists, so ideas I never started are ignored.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const words = text => String(text ?? '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9+]+/g, ' ').trim();
const COMPANY_ENDINGS = / (inc|llc|corp|co|ltd|lp|pa|p a|company|corporation)$/;
const companyWords = text => {
  let name = words(text);
  while (COMPANY_ENDINGS.test(name)) name = name.replace(COMPANY_ENDINGS, '');
  return name;
};
const has = (text, part) => part !== '' && ` ${text} `.includes(` ${part} `);

export function readPlan(text) {
  const name = text.match(/^# (?:Today's Project: )?(.+)$/m)?.[1].replace(/\s*\(.*\)\s*$/, '').trim();
  const table = text.split(/^## Jobs This Proves You For\s*$/m)[1]?.split(/^## /m)[0] ?? '';
  const jobs = table.split('\n').filter(line => line.trim().startsWith('|')).slice(2)
    .map(line => line.split('|').map(cell => words(cell)))
    .map(([, company, role]) => ({ company, role }));
  return { name, jobs, mentions: folder => new RegExp(`[\\\\/]${folder}(?![\\w-])`, 'i').test(text) };
}

export function readProgress(text) {
  const phases = text.match(/^- \[[ x]\] .*$/gmi)?.filter(line => /phase \d/i.test(line)) ?? [];
  const done = phases.filter(line => /^- \[x\]/i.test(line)).length;
  return { done, total: phases.length, finished: phases.length > 0 && done === phases.length };
}

export function readProjects(plansFolder, projectsFolder) {
  if (!plansFolder || !projectsFolder || !existsSync(plansFolder) || !existsSync(projectsFolder)) return [];
  const folders = readdirSync(projectsFolder, { withFileTypes: true })
    .filter(f => f.isDirectory() && existsSync(join(projectsFolder, f.name, 'PROGRESS.md'))).map(f => f.name);
  const projects = [];
  for (const file of readdirSync(plansFolder).filter(f => f.endsWith('.md')).sort()) {
    const plan = readPlan(readFileSync(join(plansFolder, file), 'utf8'));
    const folder = plan.name && plan.jobs.length && folders.find(plan.mentions);
    if (folder) projects.push({ name: plan.name, folder, jobs: plan.jobs, ...readProgress(readFileSync(join(projectsFolder, folder, 'PROGRESS.md'), 'utf8')) });
  }
  // Projects I'm still working on come first, then the newest.
  return projects.reverse().sort((a, b) => a.finished - b.finished);
}

// One table row can name several companies and roles, so look for this job's company and title inside the row.
export function projectFor(lead, projects) {
  const company = companyWords(lead.company);
  const short = company.split(' ').slice(0, 3).join(' '); // "Bayview Florida Westside Hospital" is written "Bayview Florida Westside"
  const title = words(lead.title);
  return projects.find(p => p.jobs.some(job => (has(job.company, company) || (short.includes(' ') && has(job.company, short))) && has(job.role, title)));
}

export function labelProjects(leads, projects) {
  return leads.map(lead => {
    const p = projectFor(lead, projects);
    return { ...lead, project: p ? p.name : '', project_state: p ? (p.finished ? 'done' : 'building') : '',
      project_progress: p ? (p.finished ? 'Project done. Ready to apply.' : `${p.done} of ${p.total} phases done`) : '' };
  });
}
