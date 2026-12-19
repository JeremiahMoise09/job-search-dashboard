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
  term('Databricks', 'databricks'), term('Git', 'git', 'github'), term('OOP', 'oop', 'object[- ]oriented'),
  term('Vulnerability management', 'vulnerabilit(?:y|ies)', 'nessus', 'qualys', 'openvas'),
  term('IDS/IPS', 'ids', 'ips', 'intrusion (?:detection|prevention)', 'snort', 'suricata'),
  term('Antivirus', 'anti-?virus', 'endpoint protection', 'edr', 'defender'),
  term('Security clearance', '(?:security|secret) clearance', 'ts/sci', 'dod', 'military'),
];

// Words he calls "hot dogs" for a job family: real tech, but not what that job asks for.
const HOT_DOGS = {
  'Software engineer intern': [['Go', /\bGo\b(?=[\s,.;)]|$)|\b[Gg]olang\b/], ['MongoDB / NoSQL', /mongo ?db|nosql/i], ['Kubernetes', /kubernetes|k8s/i],
    ['Jira', /\bjira\b/i], ['GitLab', /gitlab/i], ['Flask', /\bflask\b/i]],
};

// "Operating systems" counts any one of them, the way the recruiter does.
const ANY_OS = ['Windows', 'macOS', 'Linux', 'Android', 'iOS'];
// "A programming language" counts any one from the internship list, as he shows it.
const ANY_LANGUAGE = ['Java', 'C++', 'Go', 'TypeScript', 'JavaScript', 'Python', 'C#'];

// The three resume groups. Every job goes into one. A group has one or more keyword families.
export const GROUPS = ['Cybersecurity / IT', 'Software engineer intern', 'Machine learning / data science intern'];

// Keyword lists for each job family, from the recruiter's own lists in the videos.
export const FAMILIES = [
  {
    name: 'SOC analyst', group: GROUPS[0],
    title: /\bsoc\b|security|cyber|threat/i, // any security title
    source: 'https://www.youtube.com/watch?v=CCkrnY04XfM',
    // Lists from CCkrnY04XfM, QX1YxIj-MZM (Python, incident response) and 1QlA-yyF7GY (firewalls, IDS/IPS, TCP/IP).
    // He says cyber analyst roles pass at about 50%, not 75%.
    passAt: 50,
    core: ['Degree', 'Certifications', 'SIEM', 'Networking', 'Compliance', 'Security', 'Firewalls', 'Troubleshooting', 'DNS',
      'MITRE ATT&CK', 'Explaining to non-technical people', 'Threat hunting', 'Threat detection', 'Python', 'Incident response'],
    bonus: ['Bash', 'PowerShell', 'CI/CD', 'Cloud', 'TCP/IP', 'IDS/IPS', 'Vulnerability management', 'Antivirus', 'Security clearance'],
  },
  {
    // His "Analytics Engineer / Data Analyst" list. "Nice to have: Cloud, AI."
    name: 'Data analyst', group: GROUPS[2],
    title: /data analy|business (?:intelligence|analy)|\bbi\b|analytics (?:engineer|intern|analyst)/i,
    source: 'https://www.youtube.com/watch?v=1FF7rIMzAuI&t=1045',
    core: ['Degree', 'SQL', 'Data visualization', 'Stakeholders', 'Explaining to non-technical people', 'Problem solving',
      'Excel', 'ETL', 'Python', 'Deadlines'],
    bonus: ['R', 'Cloud', 'AI'],
  },
  {
    // His "Data Science" list (1FF7rIMzAuI 12:15). He says data science and gen AI are different job families.
    // _GvtYvs7Rq0: a data science intern needs the data scientist list plus teamwork and taking direction.
    name: 'Machine learning / data science intern', group: GROUPS[2],
    title: /data scien|data engineer|statistic|quantitative/i,
    source: 'https://www.youtube.com/watch?v=_GvtYvs7Rq0',
    core: ['Degree', 'Python', 'SQL', 'Data analysis', 'Explaining to non-technical people', 'Stakeholders', 'MLOps',
      'Office apps', 'AI', 'Data libraries', 'Data visualization', 'Teamwork', 'Taking feedback'],
    bonus: ['R', 'Cloud'],
  },
  {
    // ChVzhx5307o (AI engineer intern) and JTwMpiqa8Oo (machine learning engineer). Write "machine learning", not "ML".
    // Certifications don't move the needle for these roles, he says.
    name: 'AI / ML engineer intern', group: GROUPS[2],
    title: /machine learning|\bml\b|\bai\b|artificial intelligence|deep learning|computer vision|\bnlp\b|\bllms?\b|gen ?ai/i,
    source: 'https://www.youtube.com/watch?v=ChVzhx5307o',
    core: ['Degree', 'Programming language', 'SQL', 'APIs', 'Cloud', 'Machine learning', 'Data libraries',
      'Explaining to non-technical people', 'Teamwork', 'Taking feedback'],
    bonus: ['GenAI / RAG', 'CI/CD', 'Git', 'Databricks', 'MLOps'],
  },
  {
    name: 'Software engineer intern', group: GROUPS[1],
    title: /\bsoftware\b|\bdeveloper\b|\bswe\b|full[- ]?stack|back[- ]?end|front[- ]?end|programm(?:er|ing)/i,
    source: 'https://www.youtube.com/watch?v=hy1zVyZSPcI',
    // Same list in AhPRLVwOxyM, iJVDhgL_q2k and kW_VpDdDXDo, with "maybe OOP". Put the stack in the first half of
    // the first bullet, and AI in the first three bullets.
    stackFirst: true,
    core: ['Degree', 'Programming language', 'SQL', 'APIs', 'Cloud', 'AI', 'Teamwork', 'Taking feedback'],
    bonus: ['OOP', 'Git', 'HTML', 'CSS'],
  },
  {
    name: 'Help desk', group: GROUPS[0],
    title: /.*/, // The default: IT support, service desk, technician and the like.
    source: 'https://www.youtube.com/watch?v=1FF7rIMzAuI', // same list again in 7C6u_OM8pOU
    core: ['Operating systems', 'Degree', 'Customer service', 'Troubleshooting', 'Problem solving', 'Networking', 'DNS', 'DHCP',
      'TCP/IP', 'VPN', 'Multitasking', 'Deadlines', 'Microsoft 365', 'Active Directory', 'Ticketing system'],
    // Ticketing (he names Jira), PowerShell and the Microsoft desktop certificate come from the list shown on screen.
    bonus: ['Azure', 'LAN/WAN', 'CRM', 'Certifications', 'PowerShell', 'Microsoft certification'],
  },
];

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
  if (/\$\s?\d|\b\d[\d,.]*\+?\s*(?:k|m|x|users|hours|tickets|clients|customers|students|devices|computers|machines|endpoints|projects|teams|people|requests)\b/i.test(text))
    notes.push('has a count or money figure; he says the only numbers a resume needs are dates (sales and leadership aside)');
  if (text.length > 300) notes.push('is longer than 3 lines; keep it to one sentence of at most 3 lines');
  if (/\bml\b/i.test(text) && !/machine learning/i.test(text)) notes.push('says "ML"; write "machine learning", since a reader may not know the short form');
  return notes;
}

const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Picks bullets for one job. "project" is the folder of the project this job was planned from, if any.
export function planResume(profile, lead, { project = '' } = {}) {
  const family = familyFor(lead);
  const postingText = [lead.title, lead.requirements, lead.posting].join('\n');
  const fromPosting = [...keywordsIn(postingText)].filter(k => !family.core.includes(k) && !family.bonus.includes(k) && !ANY_OS.includes(k));
  const needed = [...family.core, ...fromPosting];
  const warnings = [];

  // The education and certifications lines at the top count for these.
  const have = new Set();
  if (profile.education?.length) have.add('Degree');
  if (profile.certifications?.length) { have.add('Certifications'); for (const k of keywordsIn(profile.certifications.join(' '))) have.add(k); }

  const entries = (profile.entries ?? []).filter(entry => {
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
  let left = pool;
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
      for (const [name, re] of HOT_DOGS[family.name] ?? []) {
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
  return {
    family: family.name, group: family.group, source: family.source, passAt: family.passAt ?? 75, needed, fromPosting, met, missing,
    bonus: family.bonus.filter(k => have.has(k)),
    coverage: needed.length ? Math.round((met.length / needed.length) * 100) : 100,
    hasPosting: Boolean(lead.posting?.trim()), sections, checks: [...new Set(checks)], warnings,
  };
}

// The resume page. "styles" is either a stylesheet URL or the CSS itself (for a saved file).
export function renderResume(profile, lead, plan, { styles = '/resume.css', report = true } = {}) {
  const css = !styles.includes('{') ? `<link rel="stylesheet" href="${esc(styles)}">` : `<style>${styles}</style>`;
  const list = items => items.length ? `<ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '<p>None.</p>';
  const reportHtml = !report ? '' : `<aside class="report">
  <h2>How this resume fits ${esc(lead.title)} at ${esc(lead.company)}</h2>
  <p class="${plan.coverage >= plan.passAt ? 'good' : 'low'}"><strong>${plan.coverage}%</strong> of the ${plan.needed.length} keywords for a ${esc(plan.family)} job are in your bullets.
  ${plan.coverage >= plan.passAt ? `That passes the ${plan.passAt}% a recruiter looks for.` : `A recruiter wants ${plan.passAt}%. Add true bullets for the missing ones.`}</p>
  ${plan.hasPosting ? '' : '<p class="low">No full posting is saved for this job, so only its title and short summary were used. Paste the posting into the job\'s details for a closer match.</p>'}
  <h3>Missing</h3>${list(plan.missing.map(k => `${k}: add a bullet only if you have really done this`))}
  ${plan.fromPosting.length ? `<h3>Asked for in this posting</h3><p>${esc(plan.fromPosting.join(', '))}</p>` : ''}
  ${plan.checks.length || plan.warnings.length ? `<h3>Fix before sending</h3>${list([...plan.warnings, ...plan.checks])}` : ''}
  <p class="hint">${plan.source ? `Rules from <a href="${esc(plan.source)}">Headless Headhunter</a>.` : 'General Headless Headhunter rules; no video for this group yet.'} Save as PDF with Ctrl+P. This box is not printed.</p>
</aside>`;
  const education = (profile.education ?? []).map(e =>
    `<li><span><strong>${esc(e.degree)}</strong>, ${esc(e.school)}</span><span>${esc(e.status)}</span></li>`).join('');
  const certs = profile.certifications?.length ? `<li><span><strong>Certifications:</strong> ${esc(profile.certifications.join(', '))}</span></li>` : '';
  const sections = plan.sections.map(({ title, items }) => `<section><h2>${title}</h2>${items.map(({ entry, bullets }) => `
    <div class="entry"><div class="line"><span><em>${esc(entry.title)}${entry.org ? `${entry.kind === 'job' ? ' at ' : ', '}${esc(entry.org)}` : ''}</em>${entry.link ? ` | ${esc(entry.link)}` : ''}</span><span>${esc(entry.dates)}</span></div>
    <ul>${bullets.map(b => `<li>${esc(b.text)}</li>`).join('')}</ul></div>`).join('')}</section>`).join('');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(profile.name)} - ${esc(lead.title)} - ${esc(lead.company)}</title>${css}</head>
<body>${reportHtml}
<main class="resume">
  <header><h1>${esc(profile.name)}</h1><p>${(profile.contact ?? []).map(esc).join(' | ')}</p></header>
  <section><h2>Education and Certifications</h2><ul class="plain">${education}${certs}</ul></section>
  ${sections}
</main></body></html>`;
}
