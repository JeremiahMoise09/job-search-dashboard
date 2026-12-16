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
  assert.throws(() => s.update(id, { title: 'x' }), /can't be changed/);
  assert.throws(() => s.update(id, { applied_on: 'soon' }), /Dates must/);
  assert.throws(() => s.update(999, { status: 'new' }), /not in the dashboard/);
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
  const app = createApp({ store: s, inbox: folder });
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
    assert.equal((await call('GET', '/../.env')).status, 404);
    assert.equal((await call('GET', '/api/leads', null, { Host: 'evil.example' })).status, 403);
    assert.equal((await call('POST', '/api/leads', job, { 'Content-Type': 'text/plain' })).status, 400);
  } finally { app.close(); s.close(); rmSync(folder, { recursive: true }); }
});
