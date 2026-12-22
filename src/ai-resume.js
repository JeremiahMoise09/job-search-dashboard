// "Build resume" with Claude: rewrites your bullets for one job posting, using your real resume, the
// trained rules for the job's family, and everything said and shown in every recruiter video's notes.
// The app's own checks and score run on the result, like on a resume built without AI.
//
// Needs @anthropic-ai/sdk and zod, and Claude credentials (`ant auth login`, or ANTHROPIC_API_KEY in .env).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { familyFor, planResume, GROUPS, usedFor } from './resume.js';
import { loadVideos, matchTips } from './video-tips.js';

// Real certification names Claude may list as "in progress". It must pick from these, so it can't make one up.
export const REAL_CERTS = [
  'CompTIA A+', 'CompTIA Network+', 'CompTIA Security+', 'CompTIA CySA+', 'CompTIA PenTest+', 'CompTIA Linux+', 'CompTIA Cloud+', 'CompTIA Server+',
  'ISC2 Certified in Cybersecurity (CC)', 'Cisco CCNA', 'Cisco CyberOps Associate', 'Splunk Core Certified User', 'GIAC Security Essentials (GSEC)', 'ITIL 4 Foundation',
  'Google Cybersecurity Certificate', 'Google IT Support Certificate',
  'Microsoft 365 Certified: Endpoint Administrator Associate (MD-102)', 'Microsoft 365 Certified: Fundamentals (MS-900)',
  'Microsoft Certified: Azure Fundamentals (AZ-900)', 'Microsoft Certified: Security, Compliance, and Identity Fundamentals (SC-900)',
  'Microsoft Certified: Azure AI Fundamentals (AI-900)', 'Microsoft Certified: Azure Data Fundamentals (DP-900)',
  'AWS Certified Cloud Practitioner', 'AWS Certified Solutions Architect - Associate', 'AWS Certified AI Practitioner',
  'Google Cloud Associate Cloud Engineer', 'Google Data Analytics Certificate',
];

// Sonnet 5.5 writes the draft (that is where the quality is, about 15 cents a resume); Haiku 5.5, about 20 times
// cheaper, does the review pass, which only fixes problems the app found. Change either in .env:
// RESUME_MODEL (draft) and RESUME_REVIEW_MODEL (review). If the draft model declines, Haiku writes the draft instead.
export const MODEL = process.env.RESUME_MODEL || 'claude-sonnet-5-5';
export const REVIEW_MODEL = process.env.RESUME_REVIEW_MODEL || 'claude-haiku-5-5';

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

// The notes picked for one job. Every piece of every video is scored on your PC first (free); then only
// the best-fitting videos' on-screen lists and the best-scoring spoken pieces are sent to Claude.
//   ranked: from matchTips, best first
export function focusedLibrary(videos, ranked, { maxVideos = 3, listsPerVideo = 2, maxPieces = 80 } = {}) {
  const byVideo = new Map();
  for (const t of ranked) byVideo.set(t.id, (byVideo.get(t.id) ?? 0) + t.score);
  const best = [...byVideo].sort((a, b) => b[1] - a[1]).slice(0, maxVideos).map(([id]) => id);
  const pick = new Set();
  for (const id of best) ranked.filter(t => t.id === id && t.kind === 'list').slice(0, listsPerVideo).forEach(t => pick.add(t));
  ranked.filter(t => t.kind === 'said').slice(0, maxPieces).forEach(t => pick.add(t));
  const toSeconds = time => time.split(':').reduce((a, b) => a * 60 + Number(b), 0);
  const text = videos.filter(v => [...pick].some(t => t.id === v.id)).map(v => [
    `<video id="${v.id}" title="${v.title.replace(/"/g, "'")}">`,
    ...[...pick].filter(t => t.id === v.id).sort((a, b) => toSeconds(a.time) - toSeconds(b.time))
      .map(t => t.kind === 'list' ? `[list on screen ${t.time}]\n${t.text}` : `[${t.time}] ${t.text}`),
    '</video>',
  ].join('\n')).join('\n\n');
  return { text, bestVideos: best, sent: pick.size };
}

// Everything said and every list shown, from every video (kept for reference; resumes use focusedLibrary).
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
3. VIDEO NOTES: the qualification lists this recruiter showed and the things he said that fit this job best, picked from all his videos.
4. PLANNED SKILLS: skills the person does not have yet but says they will learn within weeks.

Rules:
- Keep every employer, school, job title, date, degree and certification exactly as in FACTS. Never invent an employer, a degree, a certification, a clearance or a number (no made-up percentages, counts or money).
- You may work PLANNED SKILLS into bullets of PROJECT entries (home lab, personal projects) where they fit. Never put a planned skill into a job, client or tutoring entry: that work already happened and must stay as it was. List every planned skill you used in planned_skills_used.
- Write qualifications, not keyword lists: each bullet says what was done, with which tools, and the result. Under 300 characters.
- Cover as many of the family's keywords and the posting's own requirements as the facts and planned skills allow. Use a keyword once per entry.
- Follow the recruiter's rules from the video notes, such as: no skills or summary section; the tech stack in the first half of the first bullet for software jobs; at most 3 bullets for an internship entry; avoid "hot dogs" (real tech the job does not ask for).
- Use the posting's exact words for tools and skills (if it says "ServiceNow" or "REST APIs", write that, not a synonym), so a recruiter's keyword search finds them.
- For terms a recruiter may search either way, write the full name with the short form after it the first time: "machine learning (ML)", "Security Information and Event Management (SIEM)", "security operations center (SOC)", "service level agreement (SLA)", "continuous integration/continuous deployment (CI/CD)", "retrieval-augmented generation (RAG)". After that the short form is fine. Do not spell out short forms everyone searches as they are: DNS, DHCP, TCP/IP, VPN, SQL, API, HTML, CSS, AWS.
- Aim for one page: pick only what helps this job, about 14 bullets at most in total. Put what the job asks for most in the first half of the page. Never drop a real job to save space.
- Always return every entry of kind "job" (real work history: an employer that paid the person, such as tutoring or IT work for offices), with 2 to 3 bullets about its real work, even when it is far from this job. A recruiter wants to see work history.
- Return the project entries that help this job, most relevant first, with 2 to 4 bullets each. Leave out projects that do not help.
- For each entry you return, copy its id and its title from FACTS exactly. Do not add the org or dates to the title.
- Every bullet must describe the real work of that entry. Never give an entry work it did not have (for example, tutoring math is not fixing software).
- Never write a keyword as a label ("Used Multitasking", "Provided Customer service"). Show it in the work: "handled several tickets at once", "explained the fix to a non-technical user".
- In certifications_in_progress, name up to 2 certifications from REAL CERTIFICATIONS that the posting or family keywords ask for and the person does not hold yet. Copy the name exactly. They are printed as "in progress", never as earned. Leave it empty when the posting asks for none.
- In tips_used, name the video id and time of each recruiter tip you followed.`;

// Builds the request. The rules and video notes come first and are cached; the job and facts change per click.
export function buildRequest({ facts, lead, family, library, needed = [] }) {
  const job = [
    `JOB: ${lead.title} at ${lead.company}`,
    `RESUME GROUP: ${family.group}. FAMILY: ${family.name}.`,
    `FAMILY KEYWORDS (core): ${family.core.join(', ')}`,
    `FAMILY KEYWORDS (bonus): ${family.bonus.join(', ')}`,
    family.hotDogs?.length ? `HOT DOGS for this family: ${family.hotDogs.map(([n]) => n).join(', ')}` : '',
    family.note ? `FAMILY NOTE: ${family.note}` : '',
    `REAL CERTIFICATIONS (pick in-progress ones only from these): ${REAL_CERTS.join('; ')}`,
    needed.length ? `TRY TO COVER (each idea once somewhere, worked into a real sentence in normal lowercase unless it is a product name; skip one rather than force it): ${needed.join(', ')}` : '',
    `POSTING:\n${[lead.requirements, lead.posting].filter(Boolean).join('\n\n') || '(only the title is saved)'}`,
  ].filter(Boolean).join('\n\n');
  const factsText = JSON.stringify({
    education: facts.education, certifications: facts.certifications, coursework: facts.coursework,
    entries: facts.entries.map((e, id) => ({ id, ...e })).filter(e => !e.draft).map(({ id, kind, title, org, dates, bullets }) => ({ id, kind, title, org, dates, bullets })),
  }, null, 1);
  return {
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'high' }, // at medium, Sonnet 5.5 did not think at all and the draft was rushed
    system: [
      { type: 'text', text: RULES },
    ],
    messages: [{ role: 'user', content: `${job}\n\nVIDEO NOTES (the recruiter's lists and words that fit this job best, picked from every video):\n\n${library}\n\nFACTS:\n${factsText}\n\nPLANNED SKILLS: ${(facts.planned ?? []).join(', ') || 'none'}` }],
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
    const bullets = e.bullets.map(b => b.trim()).filter(Boolean);
    // Claude sometimes cuts an entry to one thin bullet: top it up with your own bullets so each has at least 2.
    for (const own of real.bullets ?? []) if (bullets.length < 2 && !bullets.includes(own)) bullets.push(own);
    entries.push({ ...real, bullets });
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
      certifications_in_progress: z.array(z.enum(REAL_CERTS)),
      tips_used: z.array(z.object({ video: z.string(), time: z.string(), tip: z.string() })),
    });
    sdk = { Anthropic, format: zodOutputFormat(Answer) };
  }
  return sdk;
}

// After the first answer, the app reviews it the way a person would and lists what to fix. Only real problems:
// skill-label openers, thin entries, tech the job does not ask for, numbers, long bullets, repeats, missing keywords,
// and entries with nothing this job needs. The keyword-count notes are left out (too noisy to send back).
export function reviewAnswer(answer, plan, facts) {
  const issues = plan.checks.filter(c => !/keywords?; (?:aim|6 is)/.test(c));
  for (const e of answer.entries ?? []) if ((e.bullets ?? []).length < 2) issues.push(`${e.title}: has ${(e.bullets ?? []).length} bullet; give it 2 to 4 true bullets.`);
  for (const { items } of plan.sections) for (const { entry, bullets } of items) {
    if (entry.kind === 'project' && !bullets.some(b => b.keys.size)) issues.push(`${entry.title}: nothing in it matches this job. Leave it out unless you can tie it to the job's keywords.`);
  }
  const canAdd = plan.missing.filter(k => !['Degree', 'Certifications', 'Security clearance', 'Programming language', 'Operating systems'].includes(k));
  if (canAdd.length) issues.push(`Still missing these keywords: ${canAdd.join(', ')}. Work each into a real sentence where it is true (planned skills only in projects).`);
  return [...new Set(issues)];
}

// Asks Claude for the rewritten entries, then plans, checks and scores them like any resume.
//   client: optional, for tests (anything with messages.parse)
//   cacheDir: optional folder that keeps each answer, so opening the same resume again costs nothing.
//   An answer is reused only when everything sent to Claude is the same (job, facts, notes, model).
export async function aiPlan({ profile, base, lead, project, client, videos = loadVideos(), cacheDir }) {
  const facts = mergeFacts(profile, base);
  facts.entries = facts.entries.filter(entry => usedFor(entry, lead));
  const family = familyFor(lead);
  const before = planResume(facts, lead, { project });
  facts.planned = before.added;
  const matched = matchTips({ wanted: before.needed.concat(family.bonus), words: [...family.name.split(/\W+/), ...lead.title.split(/\W+/)], videos });
  const focus = focusedLibrary(videos, matched.ranked);
  const request = buildRequest({ facts, lead, family, library: focus.text, needed: before.needed.filter(k => !['Degree', 'Certifications', 'Security clearance'].includes(k)) });
  const saved = cacheDir && join(cacheDir, createHash('sha256').update(JSON.stringify(request)).digest('hex').slice(0, 24) + '.json');
  let format = { type: 'test' };
  const connect = async () => { if (!client) { const s = await loadSdk(); client = new s.Anthropic(); format = s.format; } };
  let response = saved && existsSync(saved) ? { ...JSON.parse(readFileSync(saved, 'utf8')), reused: true } : null;
  if (!response) {
    await connect();
    response = await client.messages.parse({ ...request, output_config: { ...request.output_config, format } });
    if (response.stop_reason === 'refusal' && REVIEW_MODEL !== MODEL) {
      response = await client.messages.parse({ ...request, model: REVIEW_MODEL, output_config: { ...request.output_config, format } });
      response.draftModel = REVIEW_MODEL;
    }
    if (saved && response.stop_reason !== 'refusal' && response.parsed_output) {
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(saved, JSON.stringify({ stop_reason: response.stop_reason, parsed_output: response.parsed_output, usage: response.usage, draftModel: response.draftModel ?? MODEL }));
    }
  }
  if (response.stop_reason === 'refusal') throw new Error('Claude declined to write this resume. Build it without AI instead.');
  if (response.stop_reason === 'max_tokens') throw new Error('Claude ran out of room before finishing. Try again.');
  let answer = response.parsed_output;
  if (!answer) throw new Error('Claude did not return a resume in the expected shape. Try again.');
  let { entries, dropped } = checkAnswer(answer, facts);
  const held = new Set((facts.certifications ?? []).map(c => c.toLowerCase()));
  const inProgress = [...new Set([...(facts.certificationsInProgress ?? []), ...(answer.certifications_in_progress ?? [])])]
    .filter(c => REAL_CERTS.includes(c) && ![...held].some(h => h.includes(c.toLowerCase()) || c.toLowerCase().includes(h))).slice(0, 3);
  let rewritten = { ...facts, entries, certificationsInProgress: inProgress };
  let plan = planResume(rewritten, lead, { project, keepAll: true });

  // Second pass: send Claude the review once, and keep the fixed answer only if it is at least as good.
  let refined = response.refined ?? null;
  // A saved answer from before this step existed (no 'refined' field) is reviewed once too.
  const issues = response.reused && response.refined !== undefined ? [] : reviewAnswer(answer, plan, facts);
  if (issues.length) {
    refined = { issues, kept: false, draft: answer.entries };
    try {
      await connect();
      const second = await client.messages.parse({ ...request, model: REVIEW_MODEL, output_config: { effort: 'medium', format },
        messages: [...request.messages, { role: 'assistant', content: JSON.stringify(answer) },
          { role: 'user', content: `REVIEW of your answer. Fix only these problems and return the complete answer in the same format. Keep every rule from before.\n- ${issues.join('\n- ')}` }] });
      const better = second.stop_reason === 'end_turn' && second.parsed_output;
      if (better) {
        const fixed = checkAnswer(better, facts);
        const fixedProfile = { ...rewritten, entries: fixed.entries };
        const fixedPlan = planResume(fixedProfile, lead, { project, keepAll: true });
        const problems = p => p.checks.filter(c => !/keywords?; (?:aim|6 is)/.test(c)).length;
        // A fix that adds "Used problem solving to..." openers is keyword stuffing, even if the score goes up.
        const labels = p => p.checks.filter(c => /skill label/.test(c)).length;
        if (fixedPlan.coverage >= plan.coverage && problems(fixedPlan) <= problems(plan) && labels(fixedPlan) <= labels(plan)) {
          answer = { ...better, tips_used: [...(answer.tips_used ?? []), ...(better.tips_used ?? [])] };
          ({ entries, dropped } = fixed); rewritten = fixedProfile; plan = fixedPlan; refined.kept = true;
        }
        response.usage = { first: response.usage, review: second.usage };
      }
    } catch (error) { refined.error = error.message; }
    if (saved) writeFileSync(saved, JSON.stringify({ stop_reason: 'end_turn', parsed_output: answer, usage: response.usage, draftModel: response.draftModel ?? MODEL, refined }));
  } else if (saved && response.refined === undefined) {
    refined = { issues: [], kept: false }; // nothing to fix; remember that so it is not checked again
    writeFileSync(saved, JSON.stringify({ stop_reason: 'end_turn', parsed_output: answer, usage: response.usage, draftModel: response.draftModel ?? MODEL, refined }));
  }
  plan.ai = {
    model: `${response.draftModel ?? MODEL} draft, ${REVIEW_MODEL} review`, before: before.coverage, plannedUsed: answer.planned_skills_used, certsInProgress: inProgress, tipsUsed: answer.tips_used, dropped,
    videos: videos.length, compared: matched.pieces, sent: focus.sent, bestVideos: focus.bestVideos, usage: response.usage, reused: Boolean(response.reused), refined,
  };
  if (dropped.length) plan.warnings.push(`Claude returned entries that are not in your facts, so they were left out: ${dropped.join(', ')}.`);
  return { plan, profile: rewritten };
}

export const groupsInfo = GROUPS;
