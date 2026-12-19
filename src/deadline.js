// Finds each job's application deadline by reading its posting.
// Greenhouse, Ashby and Lever have public job APIs; other sites are read as plain pages.
// Sites that block automated reading (Workday, LinkedIn, Indeed) are marked "Could not check" and left alone.

import { localDate } from './store.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE = new RegExp(
  `${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?(?:\\s+(\\d{4}))?` + // January 15, 2027
  `|(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH},?(?:\\s+(\\d{4}))?` + // 15 January 2027
  '|(\\d{4})-(\\d{2})-(\\d{2})' + // 2027-01-15
  '|(\\d{1,2})/(\\d{1,2})/(\\d{2,4})', 'i'); // 1/15/2027
const CUE = /(?:application\s+)?deadline|apply\s+(?:by|before|no\s+later\s+than)|applications?\s+(?:are\s+)?(?:due|close|closes|closing|will\s+(?:be\s+accepted|close)\s+(?:until|on|through)|accepted\s+(?:until|through))|closing\s+date|posting\s+(?:end|close|closing)s?\s+date|(?:open|accepting\s+applications)\s+(?:until|through)|submit\s+(?:your\s+)?application\s+by|expires?\s+on/gi;
const ROLLING = /rolling\s+(?:basis|admissions?|applications?|deadline)|until\s+(?:the\s+)?(?:position|role|job)\s+is\s+filled|open\s+until\s+filled/i;

const pad = n => String(n).padStart(2, '0');
const label = iso => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1][0].toUpperCase()}${MONTHS[m - 1].slice(1)} ${d}, ${y}`; };

// Turns one date match into 2027-01-15. A date without a year is the next time that day comes.
function toIso(m, today) {
  let y, mo, d;
  if (m[1]) { mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1; d = +m[2]; y = m[3] && +m[3]; }
  else if (m[4]) { d = +m[4]; mo = MONTHS.indexOf(m[5].slice(0, 3).toLowerCase()) + 1; y = m[6] && +m[6]; }
  else if (m[7]) { y = +m[7]; mo = +m[8]; d = +m[9]; }
  else { mo = +m[10]; d = +m[11]; y = +m[12]; if (y < 100) y += 2000; }
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  if (!y) { y = +today.slice(0, 4); if (`${y}-${pad(mo)}-${pad(d)}` < today) y += 1; }
  if (y < 2024 || y > 2030) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

// Reads posting text. Returns { deadline, iso } where deadline is what the dashboard shows:
// "Jan 15, 2027", "Jan 15, 2027 (passed)", "Rolling" or "Not listed".
export function findDeadline(text, today) {
  const flat = (text ?? '').replace(/\s+/g, ' ');
  for (const cue of flat.matchAll(CUE)) {
    const after = flat.slice(cue.index + cue[0].length, cue.index + cue[0].length + 90);
    const m = after.match(DATE);
    if (!m) continue;
    const iso = toIso(m, today);
    if (iso) return { iso, deadline: label(iso) + (iso < today ? ' (passed)' : '') };
  }
  if (ROLLING.test(flat)) return { iso: '', deadline: 'Rolling' };
  return { iso: '', deadline: 'Not listed' };
}

const BLOCKED = /(^|\.)(myworkdayjobs\.com|myworkdaysite\.com|linkedin\.com|indeed\.com|glassdoor\.com|ziprecruiter\.com)$/i;
const strip = html => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
  .replace(/\s+/g, ' ').trim();

// Where to read a posting's text from, or null when the site blocks automated reading.
export function postingSource(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '');
  const parts = u.pathname.split('/').filter(Boolean);
  if (BLOCKED.test(host)) return null;
  if (/(^|\.)greenhouse\.io$/.test(host)) {
    const id = u.searchParams.get('gh_jid') || parts[parts.indexOf('jobs') + 1];
    const board = u.searchParams.get('for') || parts[0];
    if (board && /^\d+$/.test(id ?? '')) return { kind: 'json', url: `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}`, text: j => strip(decode(j.content ?? '')) };
  }
  if (host === 'jobs.ashbyhq.com' && parts.length >= 2) {
    return { kind: 'json', url: `https://api.ashbyhq.com/posting-api/job-board/${parts[0]}`, text: j => {
      const job = (j.jobs ?? []).find(x => x.id === parts[1]);
      return job ? (job.descriptionPlain ?? strip(job.descriptionHtml ?? '')) : null; // null: no longer listed
    } };
  }
  if (host === 'jobs.lever.co' && parts.length >= 2) {
    return { kind: 'json', url: `https://api.lever.co/v0/postings/${parts[0]}/${parts[1]}`, text: j => [j.descriptionPlain, ...(j.lists ?? []).map(l => `${l.text} ${strip(l.content ?? '')}`), j.additionalPlain].filter(Boolean).join(' ') };
  }
  return { kind: 'html', url: u.href, text: strip };
}
const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

// Reads one job's posting. Returns { deadline, posting } (posting text is kept for the resume builder).
export async function checkDeadline(lead, { today, fetchFn = fetch } = {}) {
  const source = postingSource(lead.url);
  if (!source) return { deadline: 'Could not check (site blocks it)', posting: '' };
  try {
    const res = await fetchFn(source.url, { headers: { 'user-agent': 'job-search-dashboard (personal job tracker)' }, signal: AbortSignal.timeout(20000), redirect: 'follow' });
    if (res.status === 404 || res.status === 410) return { deadline: 'Closed (posting removed)', posting: '' };
    if (!res.ok) return { deadline: `Could not check (error ${res.status})`, posting: '' };
    const body = source.kind === 'json' ? await res.json() : await res.text();
    const text = source.text(body);
    if (text === null) return { deadline: 'Closed (posting removed)', posting: '' };
    if (text.length < 200) return { deadline: 'Could not check (page needs a browser)', posting: '' };
    return { ...findDeadline(text, today), posting: text.slice(0, 30000) };
  } catch (error) {
    return { deadline: `Could not check (${error.name === 'TimeoutError' ? 'timed out' : 'no answer'})`, posting: '' };
  }
}

// The dashboard's deadline colors live with the sheets, so the page can use them too.
export { deadlineUrgency } from '../public/sheets.js';

// Reads up to `limit` postings that have not been checked yet, one at a time, and saves what each says.
export async function checkDeadlines(store, { limit = 25, today = localDate(), fetchFn, pause = 1500, onEach } = {}) {
  let checked = 0, found = 0;
  for (const lead of store.needsDeadline(limit)) {
    const result = await checkDeadline(lead, { today, fetchFn });
    store.saveDeadline(lead.id, result);
    checked++;
    if (/\d{4}/.test(result.deadline)) found++;
    onEach?.(lead, result);
    if (pause) await new Promise(r => setTimeout(r, pause));
  }
  return { checked, found };
}
