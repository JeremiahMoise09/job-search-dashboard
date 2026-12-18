import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildMissing, resumePdf, saveResume } from '../src/resume-files.js';
import { createApp } from '../src/http.js';
import { openStore } from '../src/store.js';

const profile = JSON.parse(readFileSync(new URL('../sample/resume-profile.json', import.meta.url), 'utf8'));
const lead = { id: 1, title: 'IT Help Desk Technician', company: 'Acme', requirements: 'Active Directory', project: 'Lab' };

test('saves the resume page and report even without Edge', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'resumes-'));
  const r = await saveResume({ profile, lead, outDir, edge: null });
  assert.equal(r.pdf, 'no PDF (Edge not found)');
  assert.ok(existsSync(join(outDir, 'Acme - IT Help Desk Technician.html')));
  assert.match(readFileSync(join(outDir, 'Acme - IT Help Desk Technician - report.txt'), 'utf8'), /Keywords covered: \d+%/);
});

test('builds only green jobs without an up-to-date PDF', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'resumes-'));
  const other = { ...lead, id: 2, company: 'Beta' }, notGreen = { ...lead, id: 3, company: 'Gamma', project: null };
  writeFileSync(resumePdf(outDir, lead), 'old pdf');
  utimesSync(resumePdf(outDir, lead), new Date(2026, 0, 1), new Date(2026, 0, 1));
  const run = profileTime => buildMissing({ profile, profileTime, leads: [lead, other, notGreen], projects: [], outDir, projectFor: () => null, edge: null });
  assert.deepEqual((await run(new Date(2025, 0, 1).getTime())).map(r => r.name), ['Beta - IT Help Desk Technician']);
  // After I edit my profile, the older PDF is made again.
  assert.deepEqual((await run(Date.now())).map(r => r.name), ['Acme - IT Help Desk Technician', 'Beta - IT Help Desk Technician']);
});

test('the Make resume PDF route needs JSON and a profile', async () => {
  const store = openStore(':memory:');
  const { id } = store.add({ title: 'IT Help Desk Technician', company: 'Acme', url: 'https://example.com/1' });
  let asked;
  const app = createApp({ store, inbox: mkdtempSync(join(tmpdir(), 'inbox-')), resumeProfile: () => profile,
    makeResume: async l => { asked = l.company; return { pdf: 'PDF saved', coverage: 50, missing: [] }; } });
  await new Promise(done => app.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${app.address().port}/api/leads/${id}/resume`;
  assert.equal((await fetch(url, { method: 'POST' })).status, 400);
  const ok = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).pdf, 'PDF saved');
  assert.equal(asked, 'Acme');
  app.close();
});
