// Builds a tailored resume for each job my finished projects were planned from (the green rows).
//   npm run resumes              jobs whose project is done
//   npm run resumes -- --all     every green job, even if the project is still being built
//   npm run resumes -- --id 173  one job, green or not
// Each resume is saved in data/resumes as HTML and PDF, with a short report of missing keywords.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.js';
import { labelProjects, projectFor, readProjects } from '../src/projects.js';
import { saveResume } from '../src/resume-files.js';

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

const out = here('data/resumes');
for (const lead of leads) {
  const r = await saveResume({ profile, lead, project: projectFor(lead, projects)?.folder, outDir: out });
  console.log(`${r.name}: ${r.coverage}% of keywords, ${r.pdf}. Missing: ${r.missing.join(', ') || 'none'}`);
}
console.log(`Saved in ${out}`);
store.close();
