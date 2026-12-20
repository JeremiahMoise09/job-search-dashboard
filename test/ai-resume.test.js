import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aiPlan, buildRequest, focusedLibrary, mergeFacts, MODEL, REVIEW_MODEL } from '../src/ai-resume.js';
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

test('sends only the notes that fit the job, after scoring every video', () => {
  const many = [...videos, { id: 'v2', title: 'Data science video', lists: [{ time: '0:00', text: 'Pandas\nSQL' }], pieces: [{ time: '0:09', text: 'Learn pandas.' }] }];
  const ranked = [{ id: 'v1', kind: 'list', time: '0:00', text: 'IT Support\nTroubleshooting', score: 9 }, { id: 'v1', kind: 'said', time: '0:05', text: 'You need troubleshooting.', score: 5 }];
  const focus = focusedLibrary(many, ranked);
  assert.deepEqual(focus.bestVideos, ['v1']);
  assert.match(focus.text, /You need troubleshooting/);
  assert.doesNotMatch(focus.text, /pandas/, 'a video that does not fit is not sent');
  const req = buildRequest({ facts: mergeFacts(profile, base), lead, family: familyFor(lead), library: focus.text });
  assert.equal(req.model, MODEL);
  assert.match(req.messages[0].content, /IT Help Desk Technician at Acme/);
  assert.match(req.messages[0].content, /You need troubleshooting/);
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

test('Sonnet writes the draft, Haiku reviews it, and Haiku writes the draft if Sonnet declines', async () => {
  assert.equal(MODEL, 'claude-sonnet-5-5');
  assert.equal(REVIEW_MODEL, 'claude-haiku-5-5');
  const models = [];
  const answer = { entries: [{ id: 1, title: 'Clerk', bullets: ['Used problem solving to help customers.'] }], planned_skills_used: [], certifications_in_progress: [], tips_used: [] };
  const client = { messages: { parse: async req => { models.push(req.model); return models.length === 1 ? { stop_reason: 'refusal', usage: {} } : { stop_reason: 'end_turn', usage: {}, parsed_output: answer }; } } };
  const { plan } = await aiPlan({ profile, base, lead, client, videos });
  assert.deepEqual(models, [MODEL, REVIEW_MODEL, REVIEW_MODEL]);
  assert.match(plan.ai.model, /claude-haiku-5-5 draft/);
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
  const afterFirst = calls; // 1, or 2 when the review pass found something to fix
  const second = await aiPlan({ profile, base, lead, client, videos, cacheDir });
  assert.equal(calls, afterFirst, 'opening it again makes no call');
  assert.equal(first.plan.ai.reused, false);
  assert.equal(second.plan.ai.reused, true);
  assert.equal(second.plan.coverage, first.plan.coverage);
  await aiPlan({ profile, base, lead: { ...lead, requirements: 'Python' }, client, videos, cacheDir });
  assert.ok(calls > afterFirst, 'a changed posting asks Claude again');
});

test('certifications you are working toward are printed as in progress, never as earned', async () => {
  const { renderResume } = await import('../src/resume.js');
  const client = { messages: { parse: async () => ({ stop_reason: 'end_turn', usage: {},
    parsed_output: { entries: [{ id: 1, title: 'Clerk', bullets: ['Helped customers with troubleshooting.'] }], planned_skills_used: [],
      certifications_in_progress: ['CompTIA CySA+', 'CompTIA A+', 'Microsoft Certified Desktop Support'], tips_used: [] } }) } };
  const { plan, profile: used } = await aiPlan({ profile, base, lead, client, videos });
  assert.deepEqual(plan.ai.certsInProgress, ['CompTIA CySA+'], 'a held certification is not repeated, and a made-up name is dropped');
  const html = renderResume(used, lead, plan);
  assert.match(html, /In progress:<\/strong> CompTIA CySA\+/);
  assert.doesNotMatch(html, /Certifications:<\/strong>[^<]*CySA/);
});

test('an entry Claude cut to one bullet is topped up with your own bullets', async () => {
  const twoBullets = { ...base, entries: [{ ...base.entries[0], bullets: ['Helped customers.', 'Kept the shop tidy.'] }] };
  const client = { messages: { parse: async () => ({ stop_reason: 'end_turn', usage: {},
    parsed_output: { entries: [{ id: 1, title: 'Clerk', bullets: ['Resolved customer problems with troubleshooting.'] }], planned_skills_used: [], certifications_in_progress: [], tips_used: [] } }) } };
  const { profile: used } = await aiPlan({ profile, base: twoBullets, lead, client, videos });
  assert.deepEqual(used.entries.find(e => e.title === 'Clerk').bullets, ['Resolved customer problems with troubleshooting.', 'Helped customers.']);
});

test('the review pass sends the problems back once and keeps the fixed answer when it is better', async () => {
  const sent = [];
  const answers = [
    { entries: [{ id: 1, title: 'Clerk', bullets: ['Used problem solving to help customers.'] }], planned_skills_used: [], certifications_in_progress: [], tips_used: [] },
    { entries: [{ id: 1, title: 'Clerk', bullets: ['Resolved customer problems with troubleshooting and Active Directory resets.', 'Logged each request in a ticketing system.'] }], planned_skills_used: [], certifications_in_progress: [], tips_used: [] },
  ];
  const client = { messages: { parse: async req => { sent.push(req); return { stop_reason: 'end_turn', usage: {}, parsed_output: answers[sent.length - 1] }; } } };
  const { plan, profile: used } = await aiPlan({ profile, base, lead, client, videos });
  assert.equal(sent.length, 2);
  assert.equal(sent[0].model, MODEL);
  assert.equal(sent[1].model, REVIEW_MODEL);
  assert.match(sent[1].messages.at(-1).content, /skill label/);
  assert.equal(plan.ai.refined.kept, true);
  assert.match(used.entries.find(e => e.title === 'Clerk').bullets[0], /^Resolved/);
});

test('a review that adds a skill-label opener is not kept, and the draft is saved for comparing', async () => {
  const answers = [
    { entries: [{ id: 1, title: 'Clerk', bullets: ['Helped customers.'] }], planned_skills_used: [], certifications_in_progress: [], tips_used: [] },
    { entries: [{ id: 1, title: 'Clerk', bullets: ['Used problem solving to help customers with troubleshooting and Active Directory.', 'Logged requests in a ticketing system.'] }], planned_skills_used: [], certifications_in_progress: [], tips_used: [] },
  ];
  let n = 0;
  const client = { messages: { parse: async () => ({ stop_reason: 'end_turn', usage: {}, parsed_output: answers[n++] }) } };
  const { plan, profile: used } = await aiPlan({ profile, base, lead, client, videos });
  assert.equal(n, 2);
  assert.equal(plan.ai.refined.kept, false);
  assert.deepEqual(plan.ai.refined.draft, answers[0].entries);
  assert.doesNotMatch(used.entries.find(e => e.title === 'Clerk').bullets[0], /^Used problem solving/);
});
