import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDeadline, postingSource, checkDeadline, deadlineUrgency, checkDeadlines } from '../src/deadline.js';
import { openStore } from '../src/store.js';

const today = '2026-12-19';

test('finds deadlines written in different ways', () => {
  assert.equal(findDeadline('Application deadline: January 15, 2027.', today).deadline, 'Jan 15, 2027');
  assert.equal(findDeadline('Please apply by 2/1/2027 to be considered', today).deadline, 'Feb 1, 2027');
  assert.equal(findDeadline('Applications close on 31 March 2027', today).deadline, 'Mar 31, 2027');
  assert.equal(findDeadline('Closing date: 2027-01-05', today).deadline, 'Jan 5, 2027');
  assert.equal(findDeadline('Deadline: Jan 10', today).deadline, 'Jan 10, 2027', 'no year means the next Jan 10');
  assert.equal(findDeadline('Applications accepted until December 1, 2026', today).deadline, 'Dec 1, 2026 (passed)');
  assert.equal(findDeadline('We review applications on a rolling basis.', today).deadline, 'Rolling');
  assert.equal(findDeadline('Start date: June 1, 2027. Great team.', today).deadline, 'Not listed', 'a start date is not a deadline');
});

test('reads job sites through their public APIs and skips sites that block it', () => {
  assert.match(postingSource('https://job-boards.greenhouse.io/acme/jobs/12345').url, /boards-api\.greenhouse\.io\/v1\/boards\/acme\/jobs\/12345/);
  assert.match(postingSource('https://jobs.ashbyhq.com/acme/abc-123').url, /api\.ashbyhq\.com\/posting-api\/job-board\/acme/);
  assert.match(postingSource('https://jobs.lever.co/acme/abc-123').url, /api\.lever\.co\/v0\/postings\/acme\/abc-123/);
  assert.equal(postingSource('https://acme.wd5.myworkdayjobs.com/en-US/careers/job/x'), null);
  assert.equal(postingSource('https://www.linkedin.com/jobs/view/1'), null);
});

test('a removed posting is marked closed, a blocked one "could not check"', async () => {
  const gone = await checkDeadline({ url: 'https://example.com/job' }, { today, fetchFn: async () => ({ status: 404, ok: false }) });
  assert.equal(gone.deadline, 'Closed (posting removed)');
  const blocked = await checkDeadline({ url: 'https://acme.wd1.myworkdayjobs.com/x/job/y' }, { today });
  assert.match(blocked.deadline, /Could not check/);
});

test('saves found deadlines but never replaces one I typed', async () => {
  const store = openStore(':memory:', { today: () => today });
  const a = store.add({ title: 'IT Intern', company: 'A', url: 'https://example.com/a', fit: 'strong' }).id;
  const b = store.add({ title: 'SOC Intern', company: 'B', url: 'https://example.com/b' }).id;
  store.update(b, { deadline: 'Feb 2, 2027' });
  const page = '<html><body>' + 'About the role. '.repeat(20) + 'Apply by January 20, 2027.</body></html>';
  const r = await checkDeadlines(store, { today, pause: 0, fetchFn: async () => ({ status: 200, ok: true, text: async () => page }) });
  assert.deepEqual(r, { checked: 1, found: 1 });
  assert.equal(store.get(a).deadline, 'Jan 20, 2027');
  assert.match(store.get(a).posting, /Apply by January 20/);
  assert.equal(store.get(b).deadline, 'Feb 2, 2027');
  assert.equal(store.needsDeadline(10).length, 0, 'checked jobs are not read again');
});

test('colors deadlines by how soon they are', () => {
  assert.equal(deadlineUrgency('Dec 24, 2026', today), 'soon');
  assert.equal(deadlineUrgency('Jan 1, 2027', today), 'near');
  assert.equal(deadlineUrgency('Mar 1, 2027', today), '');
  assert.equal(deadlineUrgency('Dec 1, 2026 (passed)', today), 'passed');
  assert.equal(deadlineUrgency('Rolling', today), '');
});
