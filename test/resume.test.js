import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkBullet, familyOf, groupOf, keywordsIn, planResume, renderResume } from '../src/resume.js';
import { openStore } from '../src/store.js';

const profile = JSON.parse(readFileSync(new URL('../sample/resume-profile.json', import.meta.url), 'utf8'));
const helpDesk = { title: 'IT Help Desk Technician', company: 'Acme', requirements: 'Active Directory and Microsoft 365. Bilingual Spanish a plus.' };

test('finds keywords as whole words, including past tense', () => {
  const found = keywordsIn('Troubleshot DNS and Remote Desktop problems on Windows 11 machines');
  for (const k of ['Troubleshooting', 'DNS', 'Remote support', 'Windows', 'Operating systems']) assert.ok(found.has(k), k);
  assert.ok(!keywordsIn('a macbook and a vlan').has('macOS'));
  assert.ok(keywordsIn('so they could solve the same problem').has('Problem solving'));
});

test('sorts job titles into families', () => {
  assert.equal(familyOf('SOC Analyst I').name, 'SOC analyst');
  assert.equal(familyOf('Security Operations Intern').name, 'SOC analyst');
  assert.equal(familyOf('Cybersecurity Intern, Summer 2027').name, 'SOC analyst');
  assert.equal(familyOf('Level 1 Service Desk Technician').name, 'Help desk');
});

test('checks bullets against the rules', () => {
  assert.deepEqual(checkBullet('Troubleshot Windows DNS problems over Remote Desktop to get the user working again.'), []);
  const notes = checkBullet('Responsible for improving speed by 45%');
  assert.ok(notes.some(n => n.includes('percentage')));
  assert.ok(notes.some(n => n.includes('past-tense')));
  assert.ok(notes.some(n => n.includes('keyword')));
});

test('builds a plan from my bullets only and reports what is missing', () => {
  const plan = planResume(profile, helpDesk);
  assert.equal(plan.family, 'Help desk');
  const used = plan.sections.flatMap(s => s.items.flatMap(i => i.bullets.map(b => b.text)));
  const mine = profile.entries.flatMap(e => e.bullets);
  assert.ok(used.length > 0 && used.every(text => mine.includes(text)), 'every bullet comes from the profile');
  assert.ok(plan.met.includes('Active Directory') && plan.met.includes('Degree'));
  assert.ok(plan.fromPosting.includes('Spanish') && plan.missing.includes('Spanish'));
  assert.equal(plan.coverage, Math.round(plan.met.length / plan.needed.length * 100));
  assert.ok(plan.sections.some(s => s.title === 'Experience'), 'a job is always kept');
});

test('a resume has no skills or summary section, and escapes text', () => {
  const plan = planResume(profile, { ...helpDesk, company: '<script>x</script>' });
  const html = renderResume(profile, { ...helpDesk, company: '<script>x</script>' }, plan);
  assert.ok(!/<h2>(Skills|Summary)/i.test(html));
  assert.ok(!html.includes('<script>x'));
  assert.ok(html.includes('Education and Certifications'));
  assert.ok(!renderResume(profile, helpDesk, plan, { report: false }).includes('class="report"'));
});

test('saves a pasted posting and uses it', () => {
  const store = openStore(':memory:');
  const { id } = store.add({ title: 'SOC Analyst', company: 'Acme', url: 'https://example.com/soc' });
  const lead = store.update(id, { posting: 'Monitor Splunk alerts and follow NIST.' });
  assert.equal(lead.posting, 'Monitor Splunk alerts and follow NIST.');
  const plan = planResume(profile, lead);
  assert.ok(plan.hasPosting);
  assert.ok(plan.needed.includes('SIEM') && plan.needed.includes('Compliance'));
});

test('software engineer intern family: any one language counts, security titles stay SOC', () => {
  assert.equal(familyOf('Software Engineer Intern').name, 'Software engineer intern');
  assert.equal(familyOf('Backend Developer').name, 'Software engineer intern');
  assert.equal(familyOf('Security Engineer').name, 'SOC analyst');
  const found = keywordsIn('Built a REST API in C# with SQL and fixed code review feedback with my team');
  for (const k of ['Programming language', 'APIs', 'SQL', 'Taking feedback', 'Teamwork']) assert.ok(found.has(k), k);
  assert.ok(!keywordsIn('Go to the store').has('Go'));
});

test('three resume groups: title decides first, then the Field from the job scouts', () => {
  const g = (title, field = '') => groupOf({ title, field });
  assert.equal(g('IT Help Desk Technician', 'Help Desk / IT Support'), 'Cybersecurity / IT');
  assert.equal(g('Cybersecurity Intern', 'Cybersecurity'), 'Cybersecurity / IT');
  assert.equal(g('IT Intern', 'IT / Cloud'), 'Cybersecurity / IT');
  assert.equal(g('IT Help Desk Specialist (Automation & AI)', 'Help Desk / IT Support'), 'Cybersecurity / IT');
  assert.equal(g('Software Engineer Intern', 'Software / Tech'), 'Software engineer intern');
  assert.equal(g('Firmware Intern', 'Embedded / Hardware'), 'Software engineer intern');
  assert.equal(g('Cloud Developer Intern', 'Cybersecurity'), 'Software engineer intern');
  assert.equal(g('Machine Learning Intern', 'Software / Tech'), 'Machine learning / data science intern');
  assert.equal(g('Research Intern', 'AI / Data'), 'Machine learning / data science intern');
  const plan = planResume({ name: 'Test', experience: [], projects: [] }, { title: 'Data Science Intern', company: 'X', field: 'AI / Data' });
  assert.equal(plan.group, 'Machine learning / data science intern');
  assert.equal(groupOf({ title: 'Data Analyst Intern', field: 'AI / Data' }), 'Machine learning / data science intern');
  const found = keywordsIn('Built a Tableau dashboard with SQL and pandas so stakeholders could see the data analysis');
  for (const k of ['Data visualization', 'SQL', 'Data libraries', 'Stakeholders', 'Data analysis']) assert.ok(found.has(k), k);
  assert.ok(!keywordsIn('Worked in R&D').has('R'));
});
