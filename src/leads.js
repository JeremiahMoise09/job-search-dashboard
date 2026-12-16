// Turns raw leads (from n8n or typed in by hand) into one clean, consistent shape.
import { readFileSync } from 'node:fs';

const SIZES = JSON.parse(readFileSync(new URL('./company-sizes.json', import.meta.url), 'utf8'));
export const OTHER_SIZE = 'Smaller companies';
export const SIZE_NAMES = [...Object.keys(SIZES), OTHER_SIZE];

const SOUTH_FLORIDA = /miami|fort lauderdale|ft\.? lauderdale|hollywood|pembroke pines|miramar|plantation|sunrise|davie|weston|coral springs|pompano|deerfield|boca raton|dania|doral|hialeah|coral gables|kendall|aventura|hallandale|tamarac|margate|coconut creek|lauderhill|homestead|west palm|palm beach/i;

export const clean = (value, max = 2000) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return /^not listed$/i.test(text) ? '' : text.slice(0, max);
};

export function companySize(company) {
  const name = clean(company).toLowerCase().replace(/^the /, '');
  for (const [size, names] of Object.entries(SIZES)) {
    for (const known of names) {
      const k = known.replace(/^the /, '');
      // "apple" matches "Apple Inc" but not "Applebee's"
      if (name === k || (name.startsWith(k) && !/[a-z0-9]/.test(name[k.length]))) return size;
    }
  }
  return OTHER_SIZE;
}

export function areaOf(location) {
  const text = clean(location);
  if (!text) return 'Not listed';
  if (/^remote/i.test(text)) return 'Remote';
  if (SOUTH_FLORIDA.test(text)) return 'South Florida';
  if (/\bFL\b|florida/i.test(text)) return 'Florida';
  if (/remote/i.test(text)) return 'Remote';
  return 'Out of state';
}

// Only normal web links are allowed, so a bad file can't slip in a "javascript:" link.
export function cleanUrl(value) {
  let url;
  try { url = new URL(String(value ?? '').trim()); } catch { return ''; }
  if (!['http:', 'https:'].includes(url.protocol)) return '';
  if (url.hostname.endsWith('linkedin.com') && url.pathname.includes('/jobs/view/')) url.search = '';
  for (const key of [...url.searchParams.keys()]) if (/^utm_/i.test(key)) url.searchParams.delete(key);
  return url.href;
}

// The same job often shows up on several sites. Same company + title + city = same job.
export function leadKey({ company, title, location }) {
  const squash = text => clean(text).toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9+#]+/g, ' ').trim();
  const city = squash(String(location ?? '').split(/[;,]/)[0]);
  return [squash(company), squash(title), city].join('|');
}

const isDate = value => /^\d{4}-\d{2}-\d{2}/.test(String(value ?? ''));

export function normalizeLead(raw, defaults = {}) {
  const kind = (raw.kind ?? defaults.kind) === 'internship' ? 'internship' : 'job';
  const company = clean(raw.company, 200) || 'Company not listed';
  const title = clean(raw.title, 300);
  const url = cleanUrl(raw.url);
  if (!title) throw new Error('A title is required');
  if (raw.url && !url) throw new Error('The link must start with http:// or https://');
  const location = clean(raw.location ?? raw.city, 300);
  const AREAS = ['South Florida', 'Florida', 'Remote', 'Out of state'];
  return {
    kind, company, title, url, location,
    area: AREAS.includes(raw.area) ? raw.area : areaOf(location),
    field: clean(raw.field ?? raw.track ?? raw.category, 100) || 'Other',
    size: companySize(company),
    pay: clean(raw.pay, 200),
    fit: ['strong', 'stretch'].includes(raw.match ?? raw.fit) ? (raw.match ?? raw.fit) : '',
    why: clean(raw.why),
    requirements: clean(raw.requirements),
    grad_status: ['ok', 'conflict'].includes(raw.gradStatus) ? raw.gradStatus : '',
    grad_note: clean(raw.gradNote),
    deadline: clean(raw.deadline, 100),
    posted: isDate(raw.posted) ? raw.posted.slice(0, 10) : '',
    found: isDate(raw.found) ? raw.found.slice(0, 10) : defaults.found,
    source: clean(raw.source_name ?? defaults.source, 100) || 'Added by hand',
  };
}
