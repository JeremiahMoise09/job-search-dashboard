import { readFileSync } from 'node:fs';

// Builds a resume for one job from my own bullet points, following a recruiter's rules
// (Headless Headhunter, see docs/resume-advice.md):
// - Recruiters look for qualifications: a keyword plus how, where and why I used it, in a bullet point.
//   A skills section or summary doesn't count, so the resume has neither.
// - A job needs about 75% of the keywords for its job family to move forward.
// - 3 to 6 keywords per bullet, past tense, no percentages, and no keyword twice in the same project.
// The builder only picks and orders bullets I wrote. It never invents experience: missing keywords
// are listed so I can add a true bullet myself.

const term = (name, ...patterns) => ({ name, re: new RegExp(`(?<![\\w+#/])(?:${patterns.join('|')})(?![\\w+#])`, 'i') });

export const TERMS = [
  term('Windows', 'windows(?: 1[01])?'), term('macOS', 'mac ?os', 'mac'), term('Linux', 'linux', 'ubuntu'),
  term('Android', 'android'), term('iOS', 'ios', 'iphone'),
  term('Customer service', 'customer service', 'customer support', 'customers?'),
  term('Troubleshooting', 'troubleshoot(?:ing|ed|s)?', 'troubleshot'),
  term('Problem solving', 'problem[- ]solving', 'solv(?:e|ed|ing) (?:\\w+ ){0,2}problems?'),
  term('Networking', 'network(?:ing|s)?'), term('DNS', 'dns'), term('DHCP', 'dhcp'), term('TCP/IP', 'tcp/ip', 'tcp', 'ip address(?:es|ing)?'),
  term('VPN', 'vpns?'), term('LAN/WAN', 'lan/wan', 'lan', 'wan'),
  term('Multitasking', 'multi-?task(?:ing|ed)?'), term('Deadlines', 'deadlines?', 'on time'),
  term('Microsoft 365', 'microsoft 365', 'office 365', 'm365', 'microsoft office', 'ms office'),
  term('Outlook', 'outlook'), term('Excel', 'excel', 'pivot tables?', 'vlookups?', 'xlookups?'),
  term('Active Directory', 'active directory', 'entra id', 'azure ad'), term('Azure', 'azure'), term('CRM', 'crm'),
  term('Ticketing system', 'tickets?', 'ticketing', 'servicenow', 'glpi', 'jira', 'zendesk'),
  term('SLA', 'slas?', 'service level'), term('Knowledge base', 'knowledge base', 'kb articles?', 'knowledge articles?'),
  term('Documentation', 'documentation', 'document(?:ed|ing)?'),
  term('Remote support', 'remote desktop', 'rdp', 'remote (?:support|connectivity|access)'),
  term('Hardware', 'hardware'), term('Printers', 'printers?', 'printing', 'print spooler'),
  term('User accounts', 'user accounts?', 'password resets?', 'passwords?'),
  term('Escalation', 'escalat(?:e|ed|es|ing|ion)'),
  term('Explaining to non-technical people', 'non-?technical', 'plain (?:language|words)'),
  term('Virtual machines', 'virtual machines?', 'vms?', 'virtualbox', 'hyper-v'),
  term('Microsoft certification', 'microsoft certified', 'md-102', 'modern desktop administrator'),
  term('PowerShell', 'powershell'), term('Python', 'python'), term('Bash', 'bash'), term('Docker', 'docker'),
  term('SQL', 'sql', 'sqlite', 'mysql', 'postgres(?:ql)?'), term('Node.js', 'node(?:\\.js)?'), term('C#', 'c#'),
  term('Automation', 'automat(?:e|ed|es|ing|ion|ions)', 'n8n'),
  term('Security', 'secur(?:e|ed|ity|ing)'), term('Firewalls', 'firewalls?'),
  term('SIEM', 'siem', 'splunk', 'sentinel', 'elastic'), term('SOC', 'soc'),
  term('Compliance', 'nist', 'iso(?: 27001)?', 'pci(?:[- ]dss)?', 'hipaa', 'gdpr', 'ferpa', 'glba', 'ftc', 'privacy laws?', 'compliance'),
  term('MITRE ATT&CK', 'mitre(?: att&ck)?', 'att&ck', 't1\\d{3}'),
  term('Threat hunting', 'threat hunting'), term('Threat detection', 'threat detection', 'detect(?:s|ed|ion)?'),
  term('Incident response', 'incident response', 'incidents?'), term('Phishing', 'phishing'),
  term('Cloud', 'cloud', 'aws', 'gcp'), term('CI/CD', 'ci/cd'), term('Spanish', 'spanish', 'bilingual'),
  // Software engineer intern list (on screen in the internship video).
  term('Java', 'java'), term('C++', 'c\\+\\+'), term('Go', 'golang', 'go(?= (?:code|service|backend|api))'),
  term('TypeScript', 'typescript'), term('JavaScript', 'javascript', 'js'), term('HTML', 'html'), term('CSS', 'css'),
  term('APIs', 'apis?', 'rest(?:ful)?', 'endpoints?'), term('AI', 'ai', 'llms?', 'ml', 'nlp', 'machine learning', 'artificial intelligence'),
  term('Teamwork', 'team(?:s|work|mates?)?', 'collaborat(?:e|ed|ing|ion)', 'worked with others', 'pair(?:ed)? programming'),
  term('Taking feedback', 'feedback', 'code reviews?', 'criticism', 'review(?:ed)? comments'),
  // Data science and data analyst lists (on screen in the IT support video, 12:15 and 17:25).
  term('R', 'r(?!&)'),
  term('Data analysis', 'data (?:analy(?:sis|tics|zed|zing)|model(?:s|ing|ed)?|pipelines?|lakes?|sets?|cleaning)', 'datasets?', 'analytics', 'statistic(?:s|al)?'),
  term('Stakeholders', 'stakeholders?', 'cross[- ]functional', 'influenc(?:e|ed|ing)'),
  term('MLOps', 'ml ?ops', 'deployed (?:a |the |my )?models?', 'model deployment'),
  term('Office apps', 'microsoft office', 'ms office', 'microsoft word', 'ms word', 'powerpoint', 'google sheets', 'excel'),
  term('Data libraries', 'pandas', 'numpy', 'scikit-learn', 'sklearn', 'spark', 'pyspark', 'pytorch', 'tensorflow', 'keras', 'pydantic', 'langchain', 'langgraph', 'hugging ?face'),
  term('Data visualization', 'dashboards?', 'data visuali[sz]ation', 'visuali[sz](?:ed|ing|ations?)', 'tableau', 'power ?bi', 'looker', 'charts?'),
  term('ETL', 'etl', 'elt'),
  // From the 9 videos read on 2026-12-18 (see docs/resume-advice.md).
  term('Machine learning', 'machine learning'),
  term('GenAI / RAG', 'rag', 'retrieval[- ]augmented', 'gen(?:erative)? ?ai', 'agentic', 'ai agents?'),
  term('AI tools', 'chatgpt', 'claude', '(?:github )?copilot', 'cursor', 'langchain', 'langgraph'),
  term('Databricks', 'databricks'), term('Git', 'git', 'github'), term('OOP', 'oop', 'object[- ]oriented'),
  term('Vulnerability management', 'vulnerabilit(?:y|ies)', 'nessus', 'qualys', 'openvas'),
  term('IDS/IPS', 'ids', 'ips', 'intrusion (?:detection|prevention)', 'snort', 'suricata'),
  term('Antivirus', 'anti-?virus', 'endpoint protection', 'edr', 'defender'),
  term('Security clearance', '(?:security|secret) clearance', 'ts/sci', 'dod', 'military'),
];


// "Operating systems" counts any one of them, the way the recruiter does.
const ANY_OS = ['Windows', 'macOS', 'Linux', 'Android', 'iOS'];
// "A programming language" counts any one from the internship list, as he shows it.
const ANY_LANGUAGE = ['Java', 'C++', 'Go', 'TypeScript', 'JavaScript', 'Python', 'C#'];

// The three resume groups and the keyword lists for each job family live in src/families.json,
// so a new recruiter video adds a family without code changes.
const DATA = JSON.parse(readFileSync(new URL('./families.json', import.meta.url), 'utf8'));
export const GROUPS = DATA.groups;
const KNOWN = new Set([...TERMS.map(t => t.name), 'Operating systems', 'Programming language', 'Degree', 'Certifications']);
export const FAMILIES = DATA.families.map(f => {
  for (const k of [...f.core, ...f.bonus]) if (!KNOWN.has(k)) throw new Error(`families.json: "${k}" in ${f.name} is not a keyword in TERMS`);
  if (!GROUPS.includes(f.group)) throw new Error(`families.json: ${f.name} has an unknown group "${f.group}"`);
  return { ...f, title: new RegExp(f.title, 'i'), hotDogs: (f.hotDogs ?? []).map(h => [h.name, new RegExp(h.pattern, h.flags)]) };
});
if (FAMILIES.at(-1)?.name !== 'Help desk') throw new Error('families.json: Help desk must be the last family (it is the default)');

export const familyOf = title => FAMILIES.find(f => f.title.test(title ?? ''));
const named = name => FAMILIES.find(f => f.name === name);

// A plain support title stays help desk even when it mentions AI, like "IT Help Desk Specialist (Automation & AI)".
const SUPPORT_TITLE = /help ?desk|service desk|desktop support|\bit support\b|technician/i;

// The job's title decides first. If the title doesn't say, the Field the job scouts gave it decides.
// Help desk is the default, so a plain IT title or field lands there.
export function familyFor(lead) {
  const title = lead.title ?? '';
  if (named('SOC analyst').title.test(title)) return named('SOC analyst');
  if (SUPPORT_TITLE.test(title)) return named('Help desk');
  const byTitle = FAMILIES.find(f => f.name !== 'Help desk' && f.title.test(title));
  if (byTitle) return byTitle;
  const field = lead.field ?? '';
  if (/\bai\b|data|machine/i.test(field)) return named('Machine learning / data science intern');
  if (/software|embedded|hardware/i.test(field)) return named('Software engineer intern');
  if (/cyber|security|\bsoc\b/i.test(field)) return named('SOC analyst');
  return named('Help desk');
}
export const groupOf = lead => familyFor(lead).group;
// An entry can list resume groups it stays off, like "skipFor": ["Software engineer intern"].
export const usedFor = (entry, lead) => !(entry.skipFor ?? []).includes(groupOf(lead));

export function keywordsIn(text) {
  const found = new Set(TERMS.filter(t => t.re.test(text ?? '')).map(t => t.name));
  if (ANY_OS.some(os => found.has(os))) found.add('Operating systems');
  if (ANY_LANGUAGE.some(l => found.has(l))) found.add('Programming language');
  return found;
}

const PAST = /^(?:\w+ed|built|ran|wrote|led|made|set|kept|found|taught|gave|took|met|drew|chose|sent|held|won|began|put|cut|got|brought|bought|sold|spoke|told|did|fixed|shut|undid|troubleshot|reset|read|upset)$/i;
const PLACEHOLDER = /\[[^\]]+\]/;

// Checks one bullet against the rules. Returns plain-language warnings.
export function checkBullet(text) {
  const notes = [];
  const count = [...keywordsIn(text)].filter(k => k !== 'Operating systems').length;
  if (count < 3) notes.push(`has ${count} keyword${count === 1 ? '' : 's'}; aim for 3 to 6`);
  if (count > 6) notes.push(`has ${count} keywords; 6 is the most a reader takes in`);
  if (/\d\s*%|percent/i.test(text)) notes.push('uses a percentage; say the reason instead');
  if (!PAST.test(text.trim().split(/\s+/)[0] ?? '')) notes.push('should start with a past-tense verb');
  if (PLACEHOLDER.test(text)) notes.push('still has a [placeholder]');
  if (/^(?:used|applied|leveraged|utilized|demonstrated|showed|employed)\s+(?:strong\s+|my\s+)?(?:[\w-]+,?\s+(?:and\s+)?){0,3}?(?:problem[- ]solving|analytical|multitask|customer[- ]service|communication|teamwork|time[- ]management|attention to detail|critical thinking|troubleshooting)/i.test(text.trim()))
    notes.push('opens with a skill label ("Used problem solving to..."); start with what you did and let the work show the skill');
  if (/\$\s?\d|\b\d[\d,.]*\+?\s*(?:k|m|x|users|hours|tickets|clients|customers|students|devices|computers|machines|endpoints|projects|teams|people|requests)\b/i.test(text))
    notes.push('has a count or money figure; he says the only numbers a resume needs are dates (sales and leadership aside)');
  if (text.length > 300) notes.push('is longer than 3 lines; keep it to one sentence of at most 3 lines');
  if (/\bml\b/i.test(text) && !/machine learning/i.test(text)) notes.push('says "ML"; write "machine learning", since a reader may not know the short form');
  return notes;
}

const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Picks bullets for one job. "project" is the folder of the project this job was planned from, if any.
//   keepAll: keep every bullet as given (used after Claude has already picked and written them)
export function planResume(profile, lead, { project = '', keepAll = false } = {}) {
  const family = familyFor(lead);
  const postingText = [lead.title, lead.requirements, lead.posting].join('\n');
  const fromPosting = [...keywordsIn(postingText)].filter(k => !family.core.includes(k) && !family.bonus.includes(k) && !ANY_OS.includes(k));
  const needed = [...family.core, ...fromPosting];
  const warnings = [];

  // The education and certifications lines at the top count for these.
  const have = new Set();
  if (profile.education?.length) have.add('Degree');
  if (profile.certifications?.length) { have.add('Certifications'); for (const k of keywordsIn(profile.certifications.join(' '))) have.add(k); }

  const entries = (profile.entries ?? []).filter(entry => usedFor(entry, lead)).filter(entry => {
    if (entry.draft) warnings.push(`"${entry.title} at ${entry.org}" is left out until you finish it (it is marked draft).`);
    return !entry.draft;
  });
  const pool = entries.flatMap((entry, e) => entry.bullets.map((text, b) => ({ e, b, text, keys: keywordsIn(text) })));
  const chosen = new Map(entries.map((_, e) => [e, []]));
  const wanted = k => needed.includes(k) || family.bonus.includes(k);
  const relevance = item => [...item.keys].filter(wanted).length;

  // Greedy pick: each time take the bullet that adds the most keywords still missing, then the most
  // job-family keywords this project hasn't said yet. Repeating a keyword inside one project costs points.
  // The project this job was planned from gets a head start.
  const MAX_PER_ENTRY = 4, MAX_TOTAL = 10;
  const inEntry = e => new Set(chosen.get(e).flatMap(item => [...item.keys]));
  const score = item => {
    const said = inEntry(item.e);
    const keys = [...item.keys].filter(k => k !== 'Operating systems');
    return keys.filter(k => needed.includes(k) && !have.has(k)).length * 10
      + keys.filter(k => wanted(k) && !said.has(k)).length * 2
      - keys.filter(k => said.has(k)).length * 3
      + (entries[item.e].folder && entries[item.e].folder === project ? 3 : 0);
  };
  let left = keepAll ? [] : pool;
  if (keepAll) for (const item of pool) { chosen.get(item.e).push(item); for (const k of item.keys) have.add(k); }
  while ([...chosen.values()].flat().length < MAX_TOTAL) {
    left = left.filter(item => chosen.get(item.e).length < (/\bintern/i.test(entries[item.e].title) ? 3 : MAX_PER_ENTRY));
    const best = left.reduce((top, item) => (!top || score(item) > score(top) ? item : top), null);
    if (!best || score(best) <= 0) break; // nothing useful left
    chosen.get(best.e).push(best);
    for (const k of best.keys) have.add(k);
    left = left.filter(item => item !== best);
  }
  // Every job I list keeps at least its best bullet, and so does the planned project.
  for (const [e, list] of chosen) {
    const entry = entries[e];
    if (list.length || !(entry.kind === 'job' || entry.folder === project)) continue;
    const best = pool.filter(item => item.e === e).sort((a, b) => relevance(b) - relevance(a))[0];
    if (best) { list.push(best); for (const k of best.keys) have.add(k); }
  }

  const sections = [];
  for (const kind of ['project', 'job']) {
    const list = entries.map((entry, e) => ({ entry, bullets: chosen.get(e) })).filter(x => x.entry.kind === kind && x.bullets.length);
    // Most relevant first, with the planned project at the top.
    list.sort((a, b) => (b.entry.folder === project) - (a.entry.folder === project)
      || b.bullets.reduce((n, x) => n + relevance(x), 0) - a.bullets.reduce((n, x) => n + relevance(x), 0));
    if (list.length) sections.push({ title: kind === 'project' ? 'Projects' : 'Experience', items: list });
  }
  // The section with more of what this job needs goes first: the recruiter reads the first half of page one.
  const weight = section => section.items.reduce((n, { bullets }) => n + bullets.reduce((m, x) => m + relevance(x), 0), 0);
  sections.sort((a, b) => weight(b) - weight(a));

  const checks = [];
  for (const { items } of sections) for (const { entry, bullets } of items) {
    const seen = new Map();
    if (family.stackFirst && bullets[0]) {
      const text = bullets[0].text;
      const at = Math.min(...TERMS.filter(t => ANY_LANGUAGE.includes(t.name) || ['SQL', 'APIs', 'Cloud', 'AI', 'HTML', 'CSS'].includes(t.name))
        .map(t => text.search(t.re)).filter(i => i >= 0));
      if (!(at <= text.length / 2)) checks.push(`${entry.title}: put the tech stack in the first half of the first bullet. Readers skip a stack buried at the end.`);
    }
    for (const bullet of bullets) {
      for (const [name, re] of family.hotDogs) {
        if (re.test(bullet.text)) checks.push(`${entry.title}: ${name} is a "hot dog" for ${family.name.toLowerCase()} jobs (real tech, but not what they ask for). Swap it for a keyword on the list if you can.`);
      }
      for (const note of checkBullet(bullet.text)) checks.push(`${entry.title}: "${bullet.text.slice(0, 60)}..." ${note}.`);
      for (const k of bullet.keys) {
        if (k === 'Operating systems') continue;
        if (seen.has(k)) checks.push(`${entry.title} says ${k} twice. Once per project is enough; using it in another project shows more time with it.`);
        seen.set(k, true);
      }
    }
  }
  for (const text of [profile.name, ...(profile.contact ?? []), ...(profile.education ?? []).map(e => `${e.degree} ${e.school} ${e.status}`)]) {
    if (PLACEHOLDER.test(text ?? '')) warnings.push(`Fill in "${text}" in your profile.`);
  }

  const met = needed.filter(k => have.has(k));
  const missing = needed.filter(k => !have.has(k));
  // Skills you said you will learn soon go on the Skills line. A degree, certifications or a clearance can't be added this way.
  const CANT_ADD = ['Degree', 'Certifications', 'Security clearance', 'Programming language', 'Operating systems'];
  const added = profile.addMissingSkills === false ? [] : missing.filter(k => !CANT_ADD.includes(k));
  const skills = [...new Set([...needed, ...family.bonus].filter(k => have.has(k) && !CANT_ADD.includes(k)).concat(added))];
  return {
    family: family.name, group: family.group, source: family.source, passAt: family.passAt ?? 75, needed, fromPosting, met, missing,
    bonus: family.bonus.filter(k => have.has(k)),
    coverage: needed.length ? Math.round((met.length / needed.length) * 100) : 100,
    added, skills, coverageWithAdded: needed.length ? Math.round(((met.length + added.length) / needed.length) * 100) : 100,
    hasPosting: Boolean(lead.posting?.trim()), sections, checks: [...new Set(checks)], warnings,
  };
}

// The resume page. "styles" is either a stylesheet URL or the CSS itself (for a saved file).
// Never print a home address: drop contact parts that look like a street address, a city/state line or a ZIP code.
const ADDRESS = /\d+\s+\w+.*\b(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|ct|court|way|pl|place|ter|terrace|apt|unit|suite)\b|^\[?city\]?,|^[A-Z][a-z]+(?: [A-Z][a-z]+)*,\s*[A-Z]{2}\b|\b\d{5}(?:-\d{4})?\b/i;
export const safeContact = contact => (contact ?? []).filter(c => !ADDRESS.test(c));

// Jake's Resume layout (github.com/jakegut/resume), shared by the page and the Word file.
// Every entry is a heading of one or two lines with text on the left and on the right:
//   education:  **School**            location or dates      job:  **Title**          location or dates
//               *Degree*              dates if location            *Employer*       dates if location
//   project:    **Name** | *tech stack or link*                                     dates
// Each part is [text, { b, i }]. Fields that are not filled in are left out, never made up.
const GENERIC_ORG = /^(personal project|home lab|personal|self[- ]directed)$/i;
export function entryHead(entry, kind = entry.kind) {
  const where = entry.location ?? '';
  const when = entry.dates ?? entry.status ?? '';
  if (kind === 'education') return { top: { left: [[entry.school, { b: true }]], right: where || when }, bottom: { left: [[entry.degree, { i: true }]], right: where ? when : '' } };
  if (kind === 'project') {
    const name = entry.org && !GENERIC_ORG.test(entry.org) ? `${entry.title}, ${entry.org}` : entry.title;
    const extra = entry.stack || entry.link;
    return { top: { left: [[name, { b: true }], ...(extra ? [[' | '], [extra, { i: true }]] : [])], right: when } };
  }
  if (!entry.title || !entry.org) return { top: { left: [[entry.title || entry.org, { b: true }]], right: where ? `${where}` : when }, bottom: where && when ? { left: [], right: when } : null };
  // A long title would push its date onto a line of its own, so the date moves down next to the employer.
  if (!where && entry.title.length > 55) return { top: { left: [[entry.title, { b: true }]], right: '' }, bottom: { left: [[entry.org, { i: true }]], right: when } };
  return { top: { left: [[entry.title, { b: true }]], right: where || when }, bottom: { left: [[entry.org, { i: true }]], right: where ? when : '' } };
}

//   script: the page-filling script, as a URL (served page) or the code itself (saved file).
export function renderResume(profile, lead, plan, { styles = '/resume.css', script = '/resume-fill.js', report = true } = {}) {
  const css = !styles.includes('{') ? `<link rel="stylesheet" href="${esc(styles)}">` : `<style>${styles}</style>`;
  const list = items => items.length ? `<ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '<p>None.</p>';
  const reportHtml = !report ? '' : `<aside class="report">
  <h2>How this resume fits ${esc(lead.title)} at ${esc(lead.company)}</h2>
  <p class="${plan.coverage >= plan.passAt ? 'good' : 'low'}"><strong>${plan.coverage}%</strong> of the ${plan.needed.length} keywords for a ${esc(plan.family)} job are in your bullets.
  ${plan.coverage >= plan.passAt ? `That passes the ${plan.passAt}% a recruiter looks for.` : `A recruiter wants ${plan.passAt}%. Add true bullets for the missing ones.`}</p>
  ${plan.ai ? `<p>Written by Claude (${esc(plan.ai.model)}) from your resume and the recruiter notes that fit this job best (${plan.ai.sent ?? "all"} of ${plan.ai.compared ?? "the"} pieces from ${plan.ai.videos} videos, compared on your PC). Before Claude: ${plan.ai.before}%. Now: ${plan.coverage}%.${plan.ai.reused ? " This is the saved answer from last time, so no credits were used." : ""}</p>${plan.ai.plannedUsed?.length ? `<h3>Planned skills Claude put in your bullets</h3><p>${esc(plan.ai.plannedUsed.join(', '))}. Learn these before an interview.</p>` : ''}${plan.ai.certsInProgress?.length ? `<h3>Certifications shown as in progress</h3><p>${esc(plan.ai.certsInProgress.join(', '))}. Start them now and finish before interviews; never list them as earned until you pass.</p>` : ''}${plan.ai.tipsUsed?.length ? `<h3>Recruiter tips followed</h3>${list(plan.ai.tipsUsed.map(t => `${t.video} at ${t.time}: ${t.tip}`))}` : ''}` : ''}
  ${plan.hasPosting ? '' : '<p class="low">No full posting is saved for this job, so only its title and short summary were used. Paste the posting into the job\'s details for a closer match.</p>'}
  ${plan.added?.length ? `<p>With the skills you plan to learn it is <strong>${plan.coverageWithAdded}%</strong>.</p><h3>Added because you plan to learn them</h3><p>${esc(plan.added.join(', '))}. ${profile.skillsSection === true ? 'They are on your Skills line.' : 'The AI step works them into your project bullets (no skills section, as the videos advise).'} Be ready to show each one in an interview.</p>` : ''}
  <h3>Missing</h3>${list(plan.missing.filter(k => !plan.added?.includes(k)).map(k => `${k}: needs a real degree, certificate or experience`))}
  ${plan.fromPosting.length ? `<h3>Asked for in this posting</h3><p>${esc(plan.fromPosting.join(', '))}</p>` : ''}
  ${plan.checks.length || plan.warnings.length ? `<h3>Fix before sending</h3>${list([...plan.warnings, ...plan.checks])}` : ''}
  <p class="hint">${plan.source ? `Rules from <a href="${esc(plan.source)}">Headless Headhunter</a>.` : 'General Headless Headhunter rules; no video for this group yet.'} Save as PDF with Ctrl+P. This box is not printed.</p>
</aside>`;
  const parts = left => left.map(([t, f = {}]) => f.b ? `<strong>${esc(t)}</strong>` : f.i ? `<em>${esc(t)}</em>` : esc(t)).join('');
  const head = ({ top, bottom }) => `<div class="line top"><span>${parts(top.left)}</span><span>${esc(top.right)}</span></div>`
    + (bottom ? `<div class="line sub"><span>${parts(bottom.left)}</span><span>${esc(bottom.right)}</span></div>` : '');
  const education = (profile.education ?? []).map(e => `<div class="entry">${head(entryHead(e, 'education'))}</div>`).join('');
  const certs = profile.certifications?.length ? `<p class="label"><strong>Certifications:</strong> ${esc(profile.certifications.join(', '))}</p>` : '';
  // Certifications you are working toward: always marked "in progress", never shown as earned.
  const soon = profile.certificationsInProgress?.length ? `<p class="label"><strong>In progress:</strong> ${esc(profile.certificationsInProgress.join(', '))}</p>` : '';
  const sections = plan.sections.map(({ title, items }) => `<section><h2>${title}</h2>${items.map(({ entry, bullets }) => `
    <div class="entry">${head(entryHead(entry))}
    <ul>${bullets.map(b => `<li>${esc(b.text)}</li>`).join('')}</ul></div>`).join('')}</section>`).join('');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(profile.name)} - ${esc(lead.title)} - ${esc(lead.company)}</title>${css}</head>
<body>${reportHtml}
<main class="resume">
  <header><h1>${esc(profile.name)}</h1><p>${safeContact(profile.contact).map(esc).join(' | ')}</p></header>
  <section><h2>Education</h2>${education}</section>
  ${certs || soon ? `<section><h2>Certifications</h2>${certs}${soon}</section>` : ''}
  ${sections}
  ${profile.skillsSection === true && plan.skills?.length ? `<section><h2>Technical Skills</h2><p class="label"><strong>Skills:</strong> ${esc(plan.skills.join(', '))}</p></section>` : ''}
</main>
${script.includes('(') ? `<script>${script}</script>` : `<script src="${esc(script)}"></script>`}</body></html>`;
}
