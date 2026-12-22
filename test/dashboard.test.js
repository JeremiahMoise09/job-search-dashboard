import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { areaOf, cleanUrl, companySize, leadKey, normalizeLead } from '../src/leads.js';
import { addDays, openStore } from '../src/store.js';
import { importInbox } from '../src/inbox.js';
import { createApp } from '../src/http.js';
import { buildWorkbook } from '../src/xlsx.js';
import { inflateRawSync } from 'node:zlib';

const DAY = '2027-01-30';
const store = () => openStore(':memory:', { today: () => DAY });
const job = { title: 'Help Desk Technician', company: 'Acme', city: 'Miami', url: 'https://example.com/1' };

test('sorts locations into areas', () => {
  assert.equal(areaOf('Dania Beach (hybrid)'), 'South Florida');
  assert.equal(areaOf('Tampa, FL'), 'Florida');
  assert.equal(areaOf('Remote'), 'Remote');
  assert.equal(areaOf('Austin, TX'), 'Out of state');
  assert.equal(areaOf('Not listed'), 'Not listed');
});

test('matches company size by whole name', () => {
  assert.equal(companySize('Apple Inc'), 'Biggest names');
  assert.equal(companySize("Applebee's"), 'Smaller companies');
  assert.equal(companySize('Cloudflare'), 'Mid-size companies');
});

test('blocks unsafe links and trims tracking', () => {
  assert.equal(cleanUrl('javascript:alert(1)'), '');
  assert.equal(cleanUrl('https://www.linkedin.com/jobs/view/abc-1?refId=x'), 'https://www.linkedin.com/jobs/view/abc-1');
  assert.throws(() => normalizeLead({ ...job, url: 'javascript:alert(1)' }), /link must start/);
});

test('the same job from two sites is one lead, two cities are two leads', () => {
  const key = extra => leadKey(normalizeLead({ ...job, ...extra }));
  assert.equal(key({}), key({ title: 'Help Desk Technician (Tier 1)', url: 'https://other.com/9' }));
  assert.notEqual(key({}), key({ city: 'Doral' }));
});

test('importing again keeps my stage and notes', () => {
  const s = store();
  const { id } = s.add(job);
  s.update(id, { status: 'to_apply', notes: 'Call Monday' });
  assert.deepEqual(s.add({ ...job, why: 'changed' }), { id, added: false });
  assert.equal(s.get(id).status, 'to_apply');
  assert.equal(s.get(id).notes, 'Call Monday');
});

test('importing again adds a fit and a newly found graduation rule', () => {
  const s = store();
  const { id } = s.add({ ...job, kind: 'internship', gradNote: 'No rule found' });
  s.add({ ...job, match: 'strong', gradStatus: 'conflict', gradNote: 'Graduate after December 2027' });
  s.add({ ...job, match: 'stretch', gradNote: 'No rule found' });
  const lead = s.get(id);
  assert.deepEqual([lead.fit, lead.grad_status, lead.grad_note], ['strong', 'conflict', 'Graduate after December 2027']);
});

test('applying sets the date and a follow-up one week later, across a month end', () => {
  const s = store();
  const { id } = s.add(job);
  const lead = s.update(id, { status: 'applied' });
  assert.equal(lead.applied_on, DAY);
  assert.equal(lead.follow_up_on, '2027-02-06');
  assert.equal(addDays('2027-12-28', 7), '2028-01-04');
});

test('undo can put the stage and dates back', () => {
  const s = store();
  const { id } = s.add(job);
  s.update(id, { status: 'applied' });
  const lead = s.update(id, { status: 'new', applied_on: '', follow_up_on: '' });
  assert.deepEqual([lead.status, lead.applied_on, lead.follow_up_on], ['new', '', '']);
});

test('rejects bad updates', () => {
  const s = store();
  const { id } = s.add(job);
  assert.throws(() => s.update(id, { status: 'hired' }), /Unknown status/);
  assert.throws(() => s.update(id, { url: 'x' }), /can't be changed/);
  assert.throws(() => s.update(id, { title: ' ' }), /needs a title/);
  assert.throws(() => s.update(id, { applied_on: 'soon' }), /Dates must/);
  assert.throws(() => s.update(999, { status: 'new' }), /not in the dashboard/);
});

test('renaming a job updates its area and it is still recognized later', () => {
  const s = store();
  const { id } = s.add(job);
  const lead = s.update(id, { title: 'Help Desk Tech', company: 'Apple', location: 'Austin, TX' });
  assert.deepEqual([lead.area, lead.size], ['Out of state', 'Biggest names']);
  assert.equal(s.add({ ...job, url: '' }).added, false);
});

test('the Excel file holds both sheets, real dates, links and safe text', () => {
  const s = store();
  s.update(s.add({ ...job, title: '=1+1 <Tech> & "Co"\u0001' }).id, { status: 'applied' });
  s.add({ ...job, kind: 'internship', title: 'Intern', url: 'https://example.com/2' });
  const file = buildWorkbook(s.list());
  const parts = {};
  for (let at = 0; file.readUInt32LE(at) === 0x04034b50;) {
    const [size, name] = [file.readUInt32LE(at + 18), file.readUInt16LE(at + 26)];
    const start = at + 30 + name;
    parts[file.toString('utf8', at + 30, start)] = inflateRawSync(file.subarray(start, start + size)).toString();
    at = start + size;
  }
  const jobs = parts['xl/worksheets/sheet1.xml'];
  assert.match(jobs, /=1\+1 &lt;Tech&gt; &amp; &quot;Co&quot;<\/t>/);
  assert.match(jobs, /<v>46417<\/v>/); // Jan 30, 2027
  assert.match(parts['xl/worksheets/sheet2.xml'], /Intern</);
  assert.match(parts['xl/worksheets/_rels/sheet1.xml.rels'], /https:\/\/example\.com\/1" TargetMode="External/);
});

test('imports each inbox file once and survives broken ones', () => {
  const folder = mkdtempSync(join(tmpdir(), 'inbox-'));
  try {
    const s = store();
    writeFileSync(join(folder, '2027-01-05-a.json'), JSON.stringify({ kind: 'internship', source: 'Test', items: [job, { company: 'No title' }] }));
    writeFileSync(join(folder, 'broken.json'), '{ nope');
    const first = importInbox(s, folder);
    assert.equal(first.added, 1);
    assert.equal(first.problems.length, 2);
    assert.equal(s.list()[0].kind, 'internship');
    assert.equal(s.list()[0].found, '2027-01-05');
    assert.equal(importInbox(s, folder).added, 0);
  } finally { rmSync(folder, { recursive: true }); }
});

test('the API works and only answers to this PC', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'inbox-'));
  const s = store();
  let workbook;
  const app = createApp({ store: s, inbox: folder, openWorkbook: content => { workbook = content; return 'x.xlsx'; } });
  await new Promise(done => app.listen(0, '127.0.0.1', done));
  const { port } = app.address();
  const call = (method, path, body, headers = {}) => new Promise((done, fail) => {
    const req = request({ port, host: '127.0.0.1', method, path, agent: false, headers: { 'Content-Type': 'application/json', ...headers } }, res => {
      let text = '';
      res.on('data', c => { text += c; }).on('end', () => done({ status: res.statusCode, text }));
    });
    req.on('error', fail).end(body && JSON.stringify(body));
  });
  try {
    const made = await call('POST', '/api/leads', job);
    assert.equal(made.status, 201);
    assert.equal((await call('POST', '/api/leads', job)).status, 200);
    const { id } = JSON.parse(made.text).lead;
    assert.equal(JSON.parse((await call('PATCH', `/api/leads/${id}`, { status: 'applied' })).text).lead.status, 'applied');
    assert.equal(JSON.parse((await call('GET', '/api/leads')).text).leads.length, 1);
    assert.equal((await call('GET', '/')).status, 200);
    assert.equal(JSON.parse((await call('POST', '/api/excel', {})).text).file, 'x.xlsx');
    assert.equal(workbook.subarray(0, 2).toString(), 'PK');
    assert.equal((await call('POST', '/api/excel', {}, { 'Content-Type': 'text/plain' })).status, 400);
    assert.equal((await call('GET', '/../.env')).status, 404);
    assert.equal((await call('GET', '/api/leads', null, { Host: 'evil.example' })).status, 403);
    assert.equal((await call('POST', '/api/leads', job, { 'Content-Type': 'text/plain' })).status, 400);
  } finally { app.close(); s.close(); rmSync(folder, { recursive: true }); }
});

test('strong fits come first, newest first; stretch below, newest first; later graduation last', async () => {
  const { SHEETS } = await import('../public/sheets.js');
  const lead = (id, fit, found, extra = {}) => ({ id, kind: 'internship', fit, found, area: 'Out of state', grad_status: '', ...extra });
  const leads = [
    lead(1, 'stretch', '2026-12-20', { area: 'South Florida' }),
    lead(2, 'strong', '2026-12-10', { area: 'South Florida' }),
    lead(3, 'strong', '2026-12-20'),
    lead(4, '', '2026-12-25'),
    lead(5, 'stretch', '2026-12-25'),
    lead(6, 'strong', '2026-12-30', { grad_status: 'conflict' }),
  ];
  const internships = SHEETS.find(s => s.id === 'internships');
  assert.deepEqual([...leads].sort(internships.order).map(l => l.id), [3, 2, 4, 5, 1, 6]);
  const jobs = SHEETS.find(s => s.id === 'jobs');
  const asJobs = leads.slice(0, 3).map(l => ({ ...l, kind: 'job', project: l.id === 2 ? 'Lab' : '' }));
  assert.deepEqual(asJobs.sort(jobs.order).map(l => l.id), [2, 3, 1]); // my project's jobs stay on top
  asJobs.find(l => l.id === 2).status = 'closed';
  assert.deepEqual(asJobs.sort(jobs.order).map(l => l.id), [3, 1, 2]); // closed ones drop to the bottom, even project jobs
});
