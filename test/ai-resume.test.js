import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aiPlan, buildRequest, mergeFacts, videoLibrary, MODEL } from '../src/ai-resume.js';
import { familyFor } from '../src/resume.js';

const profile = {
  name: 'Sam Doe', contact: ['555 0100'], education: [{ degree: 'BS Computer Science', school: 'State U', status: 'May 2026' }],
  certifications: ['CompTIA A+'],
  entries: [{ kind: 'project', title: 'Service Desk Lab', org: 'Home lab', dates: 'Dec 2026', bullets: ['Built a lab.'] }],
};
const base = { certifications: ['comptia a+', 'Coursera: AI'], coursework: 'Networks', entries: [{ kind: 'job', org: 'Shop', title: 'Clerk', dates: 'June 2024 - Present', bullets: ['Helped customers.'] }] };
const lead = { title: 'IT Help Desk Technician', company: 'Acme', requirements: 'Active Directory, ticketing', posting: '' };
const videos = [{ id: 'v1', title: 'Help desk video', lists: [{ time: '0:00', text: 'IT Support\nTroubleshooting' }], pieces: [{ time: '0:05', text: 'You need troubleshooting.' }] }];

test('merges both resumes without duplicate certifications', () => {
  const f = mergeFacts(profile, base);
  assert.deepEqual(f.certifications, ['CompTIA A+', 'Coursera: AI']);
  assert.deepEqual(f.entries.map(e => [e.kind, e.title, e.org]), [['project', 'Service Desk Lab', 'Home lab'], ['job', 'Clerk', 'Shop']]);
});

test('the request caches the rules and every video, and puts the job after them', () => {
  const req = buildRequest({ facts: mergeFacts(profile, base), lead, family: familyFor(lead), library: videoLibrary(videos) });
  assert.equal(req.model, MODEL);
  assert.equal(req.system.at(-1).cache_control.type, 'ephemeral');
  assert.match(req.system.at(-1).text, /You need troubleshooting/);
  assert.match(req.messages[0].content, /IT Help Desk Technician at Acme/);
  assert.doesNotMatch(req.system.map(s => s.text).join(''), /Acme/, 'nothing per-job in the cached part');
});

test('keeps real entries with their real dates and drops invented ones', async () => {
  let sent;
  const client = { messages: { parse: async req => { sent = req; return {
    stop_reason: 'end_turn', usage: {},
    parsed_output: { entries: [
      { title: 'Clerk', bullets: ['Resolved customer issues with troubleshooting and Active Directory account resets.'] },
      { title: 'Senior Engineer at Google', bullets: ['Invented.'] },
    ], planned_skills_used: ['Active Directory'], tips_used: [{ video: 'v1', time: '0:05', tip: 'troubleshooting' }] },
  }; } } };
  const { plan } = await aiPlan({ profile, base, lead, client, videos });
  assert.ok(sent.messages[0].content.includes('PLANNED SKILLS'));
  const items = plan.sections.flatMap(s => s.items);
  assert.deepEqual(items.map(i => [i.entry.title, i.entry.org, i.entry.dates]), [['Clerk', 'Shop', 'June 2024 - Present']]);
  assert.deepEqual(plan.ai.dropped, ['Senior Engineer at Google']);
  assert.ok(plan.warnings.some(w => /not in your facts/.test(w)));
  assert.ok(plan.met.includes('Active Directory'));
});

test('a refusal becomes a plain error', async () => {
  const client = { messages: { parse: async () => ({ stop_reason: 'refusal', usage: {} }) } };
  await assert.rejects(aiPlan({ profile, base, lead, client, videos }), /declined/);
});

test('finds entries by id even when Claude adds org and dates to the title', async () => {
  const client = { messages: { parse: async () => ({
    stop_reason: 'end_turn', usage: {},
    parsed_output: { entries: [
      { id: 0, title: 'Service Desk Lab | Home lab | Dec 2026', bullets: ['Reset passwords in Active Directory for lab users.'] },
      { id: 99, title: 'Clerk | Shop | June 2024 - Present', bullets: ['Helped customers with troubleshooting.'] },
    ], planned_skills_used: [], tips_used: [] },
  }) } };
  const { plan } = await aiPlan({ profile, base, lead, client, videos });
  const items = plan.sections.flatMap(s => s.items).map(i => [i.entry.title, i.entry.org]);
  assert.deepEqual(items.sort(), [['Clerk', 'Shop'], ['Service Desk Lab', 'Home lab']].sort());
  assert.deepEqual(plan.ai.dropped, []);
});

test('the same request is answered from the saved copy, without calling Claude again', async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const cacheDir = mkdtempSync(tmpdir() + '/ai-answers-');
  let calls = 0;
  const client = { messages: { parse: async () => { calls++; return { stop_reason: 'end_turn', usage: { output_tokens: 5 },
    parsed_output: { entries: [{ id: 1, title: 'Clerk', bullets: ['Helped customers with troubleshooting.'] }], planned_skills_used: [], tips_used: [] } }; } } };
  const first = await aiPlan({ profile, base, lead, client, videos, cacheDir });
  const second = await aiPlan({ profile, base, lead, client, videos, cacheDir });
  assert.equal(calls, 1);
  assert.equal(first.plan.ai.reused, false);
  assert.equal(second.plan.ai.reused, true);
  assert.equal(second.plan.coverage, first.plan.coverage);
  await aiPlan({ profile, base, lead: { ...lead, requirements: 'Python' }, client, videos, cacheDir });
  assert.equal(calls, 2, 'a changed posting asks Claude again');
});
