const STAGES = [
  ['new', 'New'], ['to_apply', 'To apply'], ['applied', 'Applied'],
  ['interview', 'Interview'], ['offer', 'Offer'], ['closed', 'Closed'],
];
const STAGE_NAME = Object.fromEntries(STAGES);
const AREAS = ['South Florida', 'Florida', 'Remote', 'Out of state', 'Not listed'];
const SIZES = ['Biggest names', 'Large companies', 'Mid-size companies', 'Smaller companies'];

const $ = id => document.getElementById(id);
let leads = [];
let tab = 'new';
let selectedId = null;

// Builds an element. Text is always added as text, never as HTML, so a job posting can't run code here.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter(child => child || child === 0));
  return node;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const niceDate = day => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const isDue = lead => ['applied', 'interview'].includes(lead.status) && lead.follow_up_on && lead.follow_up_on <= today();
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

async function api(path, method = 'GET', body) {
  let response;
  try {
    response = await fetch(path, body && { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('The dashboard is not running. Start it again with start-dashboard.cmd.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

let toastTimer;
function toast(text, undo) {
  $('toast').replaceChildren(text, undo ? el('button', { onclick: () => { $('toast').hidden = true; undo(); } }, 'Undo') : '');
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
}

async function load(announce) {
  try {
    const { leads: fresh, imported, demo } = await api('/api/leads');
    leads = fresh;
    if (demo) document.title = 'Job search dashboard (demo)';
    fillFilters();
    render();
    if (imported.problems.length) toast(`${plural(imported.problems.length, 'item')} could not be imported. ${imported.problems[0]}`);
    else if (imported.added) toast(`${plural(imported.added, 'new job')} added`);
    else if (announce) toast('No new jobs yet');
  } catch (error) { toast(error.message); }
}

async function save(id, changes) {
  try {
    const { lead } = await api(`/api/leads/${id}`, 'PATCH', changes);
    leads = leads.map(l => (l.id === id ? lead : l));
    return lead;
  } catch (error) { toast(error.message); return null; }
}

async function move(lead, status) {
  const before = { status: lead.status, applied_on: lead.applied_on, follow_up_on: lead.follow_up_on };
  const saved = await save(lead.id, { status });
  render();
  if (saved) toast(`${lead.company} moved to ${STAGE_NAME[status]}`, async () => { await save(lead.id, before); render(); });
}

function fillSelect(id, label, values) {
  const current = $(id).value;
  $(id).replaceChildren(el('option', { value: '' }, label), ...values.map(v => el('option', { value: v }, v)));
  $(id).value = values.includes(current) ? current : '';
}
function fillFilters() {
  const used = key => new Set(leads.map(l => l[key]));
  fillSelect('area', 'Any area', AREAS.filter(a => used('area').has(a)));
  fillSelect('field', 'Any field', [...used('field')].sort());
  fillSelect('size', 'Any company size', SIZES.filter(s => used('size').has(s)));
}

// Closest to home first, then best fit. Roles that clash with my graduation date go last.
const score = l => (l.grad_status === 'conflict' ? 1000 : 0) + AREAS.indexOf(l.area) * 10
  + (l.fit === 'strong' || l.grad_status === 'ok' ? 0 : l.fit === 'stretch' ? 2 : 1);
const SORTS = {
  best: (a, b) => score(a) - score(b) || b.found.localeCompare(a.found),
  newest: (a, b) => (b.posted || b.found).localeCompare(a.posted || a.found),
  company: (a, b) => a.company.localeCompare(b.company),
};

function matches() {
  const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean);
  return leads.filter(l => {
    if (tab === 'due' ? !isDue(l) : tab !== 'all' && l.status !== tab) return false;
    for (const key of ['kind', 'area', 'field', 'size']) if ($(key).value && l[key] !== $(key).value) return false;
    const text = `${l.title} ${l.company} ${l.location} ${l.field}`.toLowerCase();
    return words.every(w => text.includes(w));
  });
}

function renderTabs() {
  const count = status => leads.filter(l => l.status === status).length;
  const due = leads.filter(isDue).length;
  const tabs = [...STAGES.map(([id, name]) => [id, name, count(id)]), ['all', 'All', leads.length]];
  if (due || tab === 'due') tabs.splice(3, 0, ['due', 'Follow up now', due]);
  $('tabs').replaceChildren(...tabs.map(([id, name, n]) => el('button', {
    'aria-current': String(tab === id), className: id === 'due' ? 'due' : '',
    onclick: () => { tab = id; selectedId = null; render(); },
  }, name, ' ', el('b', {}, n))));
  $('summary').textContent = `${plural(leads.filter(l => l.applied_on).length, 'application')} sent, ${plural(count('interview'), 'interview')}`;
}

const tags = l => el('div', { className: 'tags' },
  l.grad_status === 'conflict' && el('span', { className: 'warn' }, 'Needs a later graduation date'),
  isDue(l) && el('span', { className: 'warn' }, `Follow up (${niceDate(l.follow_up_on)})`),
  l.deadline && el('span', { className: 'warn' }, `Deadline: ${l.deadline}`),
  l.fit === 'strong' && el('span', { className: 'good' }, 'Strong fit'),
  l.fit === 'stretch' && el('span', {}, 'Stretch'),
  l.grad_status === 'ok' && el('span', { className: 'good' }, 'Graduation date looks OK'),
  el('span', {}, l.kind === 'internship' ? 'Internship' : 'Job'),
  el('span', {}, l.field),
  l.pay && el('span', {}, l.pay));

const where = l => [l.company, l.location].filter(Boolean).join(' · ');

function select(id) {
  selectedId = id;
  document.body.classList.add('showing-detail');
  for (const item of $('list').children) item.dataset.selected = String(Number(item.dataset.id) === id);
  renderDetail();
}

function renderList() {
  const all = matches();
  const isHidden = l => $('hide-conflict').checked && l.status === 'new' && l.grad_status === 'conflict';
  const shown = all.filter(l => !isHidden(l)).sort(SORTS[$('sort').value]);
  const hidden = all.length - shown.length;
  if (!shown.some(l => l.id === selectedId)) {
    selectedId = shown[0]?.id ?? null;
    document.body.classList.remove('showing-detail');
  }
  const hiddenNote = hidden ? ` ${hidden} hidden (later graduation date needed).` : '';
  $('count').textContent = (shown.length ? `${plural(shown.length, 'result')}.`
    : leads.length ? 'Nothing here with these filters.' : 'No jobs yet. Add one, or wait for the next morning run.') + hiddenNote;
  $('list').replaceChildren(...shown.map(l => el('li', { className: 'item', 'data-id': l.id, 'data-selected': String(l.id === selectedId) },
    el('button', { className: 'open', onclick: () => select(l.id) }, l.title),
    el('div', { className: 'where' }, where(l)),
    tags(l),
    ['new', 'to_apply'].includes(l.status) && el('div', { className: 'quick' },
      l.status === 'new' && el('button', { onclick: () => move(l, 'to_apply') }, 'Save'),
      l.status === 'new' && el('button', { onclick: () => move(l, 'closed') }, 'Skip'),
      l.status === 'to_apply' && el('button', { onclick: () => move(l, 'applied') }, 'I applied')))));
}

const alumniMessage = l => `Hi [name], I'm [your name], a University of Miami computer science graduate now in the computer engineering master's program at FIU. `
  + `I'm applying for the ${l.title} role at ${l.company} and saw that you work there. `
  + `Would you have 10 minutes to share what the team looks for? Thank you either way!`;
const peopleSearch = (school, company) => 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent(`"${school}" "${company}"`);

function renderDetail() {
  const l = leads.find(x => x.id === selectedId);
  if (!l) return $('detail').replaceChildren(el('p', { className: 'empty' }, 'Pick a job to see its details.'));
  const outside = (className, href, text) => el('a', { className, href, target: '_blank', rel: 'noopener noreferrer' }, text);
  const block = (title, text) => text && el('div', {}, el('h3', {}, title), el('p', {}, text));
  const dateField = (label, key) => el('label', {}, label, el('input', {
    type: 'date', value: l[key],
    onchange: async e => { if (await save(l.id, { [key]: e.target.value })) { renderTabs(); renderList(); } },
  }));
  const message = el('textarea', { value: alumniMessage(l), 'aria-label': 'Message to an alum' });

  $('detail').replaceChildren(...[
    el('button', { className: 'back', onclick: () => document.body.classList.remove('showing-detail') }, 'Back to the list'),
    el('div', {}, el('h2', {}, l.title), el('p', { className: 'where' }, where(l))),
    tags(l),
    el('div', { className: 'actions' },
      l.url && outside('open-post', l.url, 'Open posting'),
      ['new', 'to_apply'].includes(l.status) && el('button', { onclick: () => move(l, 'applied') }, 'I applied')),
    el('div', { className: 'fields' },
      el('label', {}, 'Stage', el('select', { onchange: e => move(l, e.target.value) },
        STAGES.map(([id, name]) => el('option', { value: id, selected: id === l.status }, name)))),
      dateField('Applied on', 'applied_on'),
      dateField('Follow up on', 'follow_up_on')),
    l.grad_status === 'conflict' && el('div', { className: 'warn-box' }, el('h3', {}, 'Needs a later graduation date'), el('p', {}, l.grad_note)),
    block('Why it fits', l.why),
    block('What they ask for', l.requirements || (l.kind === 'job' && 'Not listed. Check the posting before applying.')),
    l.grad_status !== 'conflict' && block('Graduation rule', l.grad_note),
    el('label', { className: 'notes' }, 'My notes (saved when you click away)', el('textarea', {
      value: l.notes, onchange: async e => { if (await save(l.id, { notes: e.target.value })) toast('Notes saved'); },
    })),
    el('div', { className: 'alumni' },
      el('h3', {}, 'Find someone from my schools'),
      el('p', {}, 'Search LinkedIn for ', outside('', peopleSearch('University of Miami', l.company), 'UMiami'), ' or ',
        outside('', peopleSearch('Florida International University', l.company), 'FIU'), ` people at ${l.company}.`),
      message,
      el('div', { className: 'actions' },
        el('button', { onclick: async () => {
          try { await navigator.clipboard.writeText(message.value); toast('Message copied'); }
          catch { message.select(); toast('Press Ctrl+C to copy'); }
        } }, 'Copy message'),
        el('label', { className: 'check' }, el('input', {
          type: 'checkbox', checked: l.alumni_done, onchange: e => save(l.id, { alumni_done: e.target.checked }),
        }), 'I reached out'))),
    el('p', { className: 'hint' }, [`Found ${niceDate(l.found)}. Source: ${l.source}.`, l.posted && `Posted ${niceDate(l.posted)}.`, `${l.size}.`].filter(Boolean).join(' ')),
  ].filter(Boolean));
  $('detail').scrollTop = 0;
}

function render() { renderTabs(); renderList(); renderDetail(); }

// Quotes every cell, and stops spreadsheet apps from running a cell that starts like a formula.
const csvCell = value => {
  const text = String(value);
  return `"${(/^[=+\-@\t]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};
$('csv').onclick = () => {
  const columns = ['status', 'kind', 'title', 'company', 'location', 'field', 'pay', 'applied_on', 'follow_up_on', 'notes', 'url', 'found'];
  const csv = [columns.join(','), ...leads.map(l => columns.map(c => csvCell(l[c])).join(','))].join('\r\n');
  const link = el('a', { href: URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })), download: `job-search-${today()}.csv` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

$('refresh').onclick = () => load(true);
$('open-add').onclick = () => { $('add-form').reset(); $('add-error').textContent = ''; $('add').showModal(); };
$('cancel-add').onclick = () => $('add').close();
$('add-form').onsubmit = async event => {
  event.preventDefault();
  try {
    const { lead, added } = await api('/api/leads', 'POST', Object.fromEntries(new FormData(event.target)));
    $('add').close();
    if (added) leads.unshift(lead);
    for (const id of ['search', 'kind', 'area', 'field', 'size']) $(id).value = '';
    fillFilters();
    tab = lead.status;
    selectedId = lead.id;
    render();
    toast(added ? `${lead.company} added` : `${lead.company} was already here`);
  } catch (error) { $('add-error').textContent = error.message; }
};
$('search').oninput = () => { renderList(); renderDetail(); };
for (const id of ['kind', 'area', 'field', 'size', 'sort', 'hide-conflict']) $(id).onchange = () => { renderList(); renderDetail(); };

load();
