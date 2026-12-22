// The sheets and columns. Used by the page and by the Excel export, so both always match.
export const STAGES = {
  new: 'New', to_apply: 'To apply', applied: 'Applied', interview: 'Interview', offer: 'Offer', closed: 'Closed',
};
export const AREAS = ['South Florida', 'Florida', 'Remote', 'Out of state', 'Not listed'];
export const SIZES = ['Biggest names', 'Large companies', 'Mid-size companies', 'Smaller companies'];
const FIT = { strong: 'Strong', stretch: 'Stretch' };
const GRADUATION = { ok: 'Looks OK', conflict: 'Needs later date', '': 'Check posting' };
const KIND = { job: 'Job', internship: 'Internship' };

// type: text (default), choice, date or link. edit: I can change it. width is in pixels.
export const COLUMNS = {
  status: { name: 'Status', width: 104, type: 'choice', labels: STAGES, edit: true },
  title: { name: 'Job title', width: 270, edit: true },
  company: { name: 'Company', width: 180, edit: true },
  location: { name: 'Location', width: 160, edit: true },
  kind: { name: 'Type', width: 100, type: 'choice', labels: KIND },
  fit: { name: 'Fit', width: 84, type: 'choice', labels: FIT },
  grad_status: { name: 'Graduation date', width: 140, type: 'choice', labels: GRADUATION },
  pay: { name: 'Pay', width: 160, edit: true },
  requirements: { name: 'What they ask for', width: 250, edit: true },
  url: { name: 'Link', width: 78, type: 'link' },
  applied_on: { name: 'Applied', width: 116, type: 'date', edit: true },
  follow_up_on: { name: 'Follow up', width: 116, type: 'date', edit: true },
  notes: { name: 'My notes', width: 240, edit: true },
  deadline: { name: 'Deadline', width: 170, edit: true },
  project: { name: 'My project', width: 210, type: 'choice' },
  field: { name: 'Field', width: 170, type: 'choice' },
  resume_group: { name: 'Resume group', width: 230, type: 'choice' },
  size: { name: 'Company size', width: 160, type: 'choice', order: SIZES },
  area: { name: 'Area', width: 120, type: 'choice', order: AREAS },
  posted: { name: 'Posted', width: 110, type: 'date' },
  found: { name: 'Found', width: 110, type: 'date' },
};

// Strong fits first, newest found first inside each group, then closest to home.
// Unrated jobs sit between strong and stretch. Internships that need a later graduation date go last,
// and closed jobs go below everything.
const score = l => (l.status === 'closed' ? 100 : 0) + (l.grad_status === 'conflict' ? 10 : 0) + (l.fit === 'strong' ? 0 : l.fit === 'stretch' ? 2 : 1);
export const bestFirst = (a, b) => score(a) - score(b) || b.found.localeCompare(a.found)
  || AREAS.indexOf(a.area) - AREAS.indexOf(b.area) || a.id - b.id;
// Jobs tied to the project I'm building come first on the Jobs sheet.
const pinned = l => Boolean(l.project) && l.status !== 'closed';
const projectFirst = (a, b) => pinned(b) - pinned(a) || bestFirst(a, b);
const followUpFirst = (a, b) => (a.follow_up_on || '9999').localeCompare(b.follow_up_on || '9999') || bestFirst(a, b);

export const SHEETS = [
  {
    id: 'jobs', name: 'Jobs', has: l => l.kind === 'job', order: projectFirst,
    columns: ['status', 'title', 'company', 'deadline', 'location', 'project', 'fit', 'pay', 'requirements', 'url', 'applied_on', 'follow_up_on', 'notes', 'field', 'size', 'area', 'found', 'resume_group'],
  },
  {
    id: 'internships', name: 'Internships', has: l => l.kind === 'internship', order: bestFirst,
    columns: ['status', 'title', 'company', 'deadline', 'location', 'fit', 'grad_status', 'field', 'pay', 'requirements', 'url', 'applied_on', 'follow_up_on', 'notes', 'project', 'size', 'area', 'posted', 'found', 'resume_group'],
  },
  {
    id: 'mine', name: 'My applications', has: l => !['new', 'closed'].includes(l.status), order: followUpFirst,
    columns: ['status', 'title', 'company', 'deadline', 'project', 'kind', 'applied_on', 'follow_up_on', 'notes', 'url', 'location', 'pay'],
  },
];

// How soon a deadline like "Jan 15, 2027" is: 'passed', 'soon' (7 days or less), 'near' (14 days or less) or ''.
const MONTH_NUM = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export function deadlineUrgency(deadline, today) {
  if (/passed|closed/i.test(deadline ?? '')) return 'passed';
  const m = (deadline ?? '').match(/\b([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})\b/) ?? (deadline ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const [y, mo, d] = /^\d{4}$/.test(m[1]) ? [+m[1], +m[2], +m[3]] : [+m[3], MONTH_NUM[m[1].toLowerCase()], +m[2]];
  if (!mo) return '';
  const days = (Date.UTC(y, mo - 1, d) - Date.parse(today + 'T00:00:00Z')) / 86400000;
  return days < 0 ? 'passed' : days <= 7 ? 'soon' : days <= 14 ? 'near' : '';
}

// What a cell says. Dates stay as 2027-01-31 here; the page and Excel each show them their own way.
export const cellText = (lead, key) => {
  const value = lead[key] ?? '';
  return COLUMNS[key].labels?.[value] ?? value;
};
