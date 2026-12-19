// "Build resume" with Claude: rewrites your bullets for one job posting, using your real resume, the
// trained rules for the job's family, and everything said and shown in every recruiter video's notes.
// The app's own checks and score run on the result, like on a resume built without AI.
//
// Needs @anthropic-ai/sdk and zod, and Claude credentials (`ant auth login`, or ANTHROPIC_API_KEY in .env).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { familyFor, planResume, GROUPS } from './resume.js';
import { loadVideos, matchTips } from './video-tips.js';

// Haiku 5.5 is the cheapest Claude model, so the credits last. Set RESUME_MODEL=claude-opus-5-5 in .env
// for a stronger (about 40 times pricier) model.
export const MODEL = process.env.RESUME_MODEL || 'claude-haiku-5-5';

// Your resume facts from both places: the builder profile (projects, Home Depot, FIU, certifications)
// and your own resume file (tutoring, IT work, research group, coursework).
export function mergeFacts(profile, base) {
  const fromBase = (base?.entries ?? []).map(e => ({
    kind: e.kind === 'job' ? 'job' : 'project', title: e.title || e.org, org: e.title ? e.org : '', dates: e.dates, bullets: e.bullets,
  }));
  const seen = new Set();
  const certifications = [...(profile.certifications ?? []), ...(base?.certifications ?? [])].filter(c => !seen.has(c.toLowerCase()) && seen.add(c.toLowerCase()));
  return { ...profile, certifications, coursework: base?.coursework ?? '', entries: [...(profile.entries ?? []), ...fromBase] };
}

// Everything said and every list shown, from every video, in a fixed order so the prompt cache can reuse it.
export function videoLibrary(videos = loadVideos()) {
  return [...videos].sort((a, b) => a.id.localeCompare(b.id)).map(v => [
    `<video id="${v.id}" title="${v.title.replace(/"/g, "'")}">`,
    ...v.lists.map(l => `[list on screen ${l.time}]\n${l.text}`),
    ...v.pieces.map(p => `[${p.time}] ${p.text}`),
    '</video>',
  ].join('\n')).join('\n\n');
}

const RULES = `You rewrite a job seeker's resume bullets for one job posting. You work from:
1. FACTS: the person's real jobs, projects, schools, dates and certifications.
2. FAMILY RULES: the keyword list a recruiter (the Headless Headhunter) looks for in this kind of job, and his rules.
3. VIDEO NOTES: everything this recruiter said and every qualification list he showed in his videos.
4. PLANNED SKILLS: skills the person does not have yet but says they will learn within weeks.

Rules:
- Keep every employer, school, job title, date, degree and certification exactly as in FACTS. Never invent an employer, a degree, a certification, a clearance or a number (no made-up percentages, counts or money).
- You may work PLANNED SKILLS into bullets of projects or jobs where they fit. List every planned skill you used in planned_skills_used.
- Write qualifications, not keyword lists: each bullet says what was done, with which tools, and the result. Under 300 characters.
- Cover as many of the family's keywords and the posting's own requirements as the facts and planned skills allow. Use a keyword once per entry.
- Follow the recruiter's rules from the video notes, such as: no skills or summary section; the tech stack in the first half of the first bullet for software jobs; at most 3 bullets for an internship entry; avoid "hot dogs" (real tech the job does not ask for); write "machine learning", not "ML".
- Return every entry from FACTS that helps this job, most relevant first, with 2 to 4 bullets each. Leave out entries that do not help.
- For each entry you return, copy its id and its title from FACTS exactly. Do not add the org or dates to the title.
- In tips_used, name the video id and time of each recruiter tip you followed.`;

// Builds the request. The rules and video notes come first and are cached; the job and facts change per click.
export function buildRequest({ facts, lead, family, library, ranked = [] }) {
  const job = [
    `JOB: ${lead.title} at ${lead.company}`,
    `RESUME GROUP: ${family.group}. FAMILY: ${family.name}.`,
    `FAMILY KEYWORDS (core): ${family.core.join(', ')}`,
    `FAMILY KEYWORDS (bonus): ${family.bonus.join(', ')}`,
    family.hotDogs?.length ? `HOT DOGS for this family: ${family.hotDogs.map(([n]) => n).join(', ')}` : '',
    family.note ? `FAMILY NOTE: ${family.note}` : '',
    `POSTING:\n${[lead.requirements, lead.posting].filter(Boolean).join('\n\n') || '(only the title is saved)'}`,
    ranked.length ? `VIDEO PIECES THAT MATCH THIS POSTING BEST (id time):\n${ranked.slice(0, 40).map(t => `${t.id} ${t.time}`).join(', ')}` : '',
  ].filter(Boolean).join('\n\n');
  const factsText = JSON.stringify({
    education: facts.education, certifications: facts.certifications, coursework: facts.coursework,
    entries: facts.entries.map((e, id) => ({ id, ...e })).filter(e => !e.draft).map(({ id, kind, title, org, dates, bullets }) => ({ id, kind, title, org, dates, bullets })),
  }, null, 1);
  return {
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'medium' },
    system: [
      { type: 'text', text: RULES },
      { type: 'text', text: `VIDEO NOTES (all videos):\n\n${library}`, cache_control: { type: 'ephemeral' } }, // 5 minutes: cheaper to write than 1 hour
    ],
    messages: [{ role: 'user', content: `${job}\n\nFACTS:\n${factsText}\n\nPLANNED SKILLS: ${(facts.planned ?? []).join(', ') || 'none'}` }],
  };
}

// Keeps only entries that exist in FACTS (matched by id, else by title), with their real title, org and dates.
export function checkAnswer(answer, facts) {
  const key = s => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const byTitle = new Map(facts.entries.map(e => [key(e.title), e]));
  const find = e => (Number.isInteger(e.id) && !facts.entries[e.id]?.draft && facts.entries[e.id]) || byTitle.get(key(e.title)) || byTitle.get(key(e.title?.split(' | ')[0]));
  const dropped = [];
  const entries = [];
  for (const e of answer.entries ?? []) {
    const real = find(e);
    if (!real) { dropped.push(e.title); continue; }
    entries.push({ ...real, bullets: e.bullets.map(b => b.trim()).filter(Boolean) });
  }
  return { entries, dropped };
}

let sdk;
async function loadSdk() {
  if (!sdk) {
    const [{ default: Anthropic }, { z }, { zodOutputFormat }] = await Promise.all([
      import('@anthropic-ai/sdk'), import('zod'), import('@anthropic-ai/sdk/helpers/zod')]);
    const Answer = z.object({
      entries: z.array(z.object({ id: z.number().int(), title: z.string(), bullets: z.array(z.string()) })),
      planned_skills_used: z.array(z.string()),
      tips_used: z.array(z.object({ video: z.string(), time: z.string(), tip: z.string() })),
    });
    sdk = { Anthropic, format: zodOutputFormat(Answer) };
  }
  return sdk;
}

// Asks Claude for the rewritten entries, then plans, checks and scores them like any resume.
//   client: optional, for tests (anything with messages.parse)
//   cacheDir: optional folder that keeps each answer, so opening the same resume again costs nothing.
//   An answer is reused only when everything sent to Claude is the same (job, facts, notes, model).
export async function aiPlan({ profile, base, lead, project, client, videos = loadVideos(), cacheDir }) {
  const facts = mergeFacts(profile, base);
  const family = familyFor(lead);
  const before = planResume(facts, lead, { project });
  facts.planned = before.added;
  const ranked = matchTips({ wanted: before.needed.concat(family.bonus), words: [...family.name.split(/\W+/), ...lead.title.split(/\W+/)], videos }).ranked;
  const request = buildRequest({ facts, lead, family, library: videoLibrary(videos), ranked });
  const saved = cacheDir && join(cacheDir, createHash('sha256').update(JSON.stringify(request)).digest('hex').slice(0, 24) + '.json');
  let response = saved && existsSync(saved) ? { ...JSON.parse(readFileSync(saved, 'utf8')), reused: true } : null;
  if (!response) {
    let format;
    if (!client) { const s = await loadSdk(); client = new s.Anthropic(); format = s.format; }
    else format = { type: 'test' };
    response = await client.messages.parse({ ...request, output_config: { ...request.output_config, format } });
    if (saved && response.stop_reason !== 'refusal' && response.parsed_output) {
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(saved, JSON.stringify({ stop_reason: response.stop_reason, parsed_output: response.parsed_output, usage: response.usage }));
    }
  }
  if (response.stop_reason === 'refusal') throw new Error('Claude declined to write this resume. Build it without AI instead.');
  if (response.stop_reason === 'max_tokens') throw new Error('Claude ran out of room before finishing. Try again.');
  const answer = response.parsed_output;
  if (!answer) throw new Error('Claude did not return a resume in the expected shape. Try again.');
  const { entries, dropped } = checkAnswer(answer, facts);
  const rewritten = { ...facts, entries };
  const plan = planResume(rewritten, lead, { project });
  plan.ai = {
    model: MODEL, before: before.coverage, plannedUsed: answer.planned_skills_used, tipsUsed: answer.tips_used, dropped,
    videos: videos.length, usage: response.usage, reused: Boolean(response.reused),
  };
  if (dropped.length) plan.warnings.push(`Claude returned entries that are not in your facts, so they were left out: ${dropped.join(', ')}.`);
  return { plan, profile: rewritten };
}

export const groupsInfo = GROUPS;
