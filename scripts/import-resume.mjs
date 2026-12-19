// Reads your own resume (.docx) and saves its parts to data/resume/base.json (private, gitignored).
//   node scripts/import-resume.mjs "X:/resume base template.docx"
import { mkdirSync, writeFileSync } from 'node:fs';
import { readResume } from '../src/base-resume.js';

const file = process.argv[2];
if (!file) { console.error('Give the path of your resume (.docx).'); process.exit(1); }
const base = await readResume(file);
base._note = `Imported from "${file}" on ${new Date().toISOString().slice(0, 10)}. Private. Import again after you change the file.`;
mkdirSync('data/resume', { recursive: true });
writeFileSync('data/resume/base.json', JSON.stringify(base, null, 2) + '\n');
console.log(`Saved data/resume/base.json: ${base.entries.length} jobs/activities, ${base.entries.reduce((n, e) => n + e.bullets.length, 0)} bullets, ${base.skills.length} skill lines, ${base.certifications.length} certifications.`);
for (const e of base.entries) console.log(`- ${e.kind}: ${e.org}${e.title ? ` (${e.title})` : ''}, ${e.dates || 'no dates'}, ${e.bullets.length} bullets`);
if (base.other.length) console.log(`Lines not placed: ${base.other.length}`);
