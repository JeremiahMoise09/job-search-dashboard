import { AREAS, COLUMNS, SHEETS, SIZES, STAGES, cellText, deadlineUrgency } from './sheets.js';

const $ = id => document.getElementById(id);
const NUMBER_WIDTH = 42;
const PINNED = 2; // status and title stay in view when scrolling sideways

let leads = [];
let sheet = SHEETS[0];
let sort = null; // { key, down }
let filters = {};
let rows = []; // ids of the leads on screen, in order
let at = { row: 0, col: 1 }; // the selected cell
let undoStack = [];
const widths = JSON.parse(localStorage.getItem('widths') || '{}');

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
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};
const isDue = l => ['applied', 'interview'].includes(l.status) && l.follow_up_on && l.follow_up_on <= today();
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const leadAt = row => leads.find(l => l.id === rows[row]);
const shown = (lead, key) => {
  const text = cellText(lead, key);
  return COLUMNS[key].type === 'date' && text ? niceDate(text) : text;
};

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
}

async function api(path, method = 'GET', body) {
  let response;
  try {
    response = await fetch(path, body && { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('Job Search is not running. Close this window and open it again.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

// ---------- Saving and undo ----------

async function save(id, changes, { remember = true } = {}) {
  try {
    const before = leads.find(l => l.id === id);
    const { lead } = await api(`/api/leads/${id}`, 'PATCH', changes);
    // Remember the old value of everything I typed, plus dates the server filled in.
    const old = Object.fromEntries([...Object.keys(changes), 'applied_on', 'follow_up_on']
      .filter(key => before[key] !== lead[key]).map(key => [key, before[key]]));
    if (remember && Object.keys(old).length) undoStack.push({ id, old });
    leads = leads.map(l => (l.id === id ? lead : l));
    const row = rows.indexOf(id);
    if (row >= 0) replaceRow(row);
    renderFooter();
    if (leadAt(at.row)?.id === id) { renderCellBar(); renderDetail(); }
    $('undo').disabled = !undoStack.length;
    return lead;
  } catch (error) { toast(error.message); return null; }
}

// Saves the tailored resume as a PDF in data/resumes and opens it.
async function makePdf(id, button) {
  const result = $('pdf-result');
  button.disabled = true; button.textContent = 'Making the PDF…'; result.textContent = '';
  try {
    const r = await api(`/api/leads/${id}/resume`, 'POST', {});
    result.textContent = `${r.pdf}. ${r.coverage}% of the ${r.family.toLowerCase()} keywords (a recruiter wants ${r.passAt ?? 75}%).`
      + (r.missing.length ? ` Missing: ${r.missing.join(', ')}. Add a bullet only if you have really done it.` : '')
      + (r.hasPosting ? '' : ' Paste the full posting above for a closer match.');
  } catch (error) { result.textContent = error.message; }
  button.disabled = false; button.textContent = 'Make resume PDF';
}

// Builds the resume (with Claude when it is set up), saves it as a Word file and opens it in Word.
async function makeDocx(id, button) {
  const result = $('pdf-result');
  const label = button.textContent;
  button.disabled = true; button.textContent = 'Building the resume…'; result.textContent = '';
  try {
    const r = await api(`/api/leads/${id}/docx`, 'POST', {});
    result.textContent = `${r.docx}${r.docx === 'Word file saved' ? ' and opened in Word' : ''} (${r.name}.docx). ${r.coverage}% of the ${r.family.toLowerCase()} keywords`
      + ` (a recruiter wants ${r.passAt ?? 75}%).${r.ai ? ' Written by Claude.' : ''}`
      + (r.warnings?.length ? ` Fix before sending: ${r.warnings.slice(0, 3).join(' ')}` : '')
      + (r.hasPosting ? '' : ' Paste the full posting above for a closer match.');
  } catch (error) { result.textContent = error.message; }
  button.disabled = false; button.textContent = label;
}

async function undo() {
  const last = undoStack.pop();
  if (!last) return;
  const lead = await save(last.id, last.old, { remember: false });
  if (lead) toast(`Undid the change to ${lead.company}`);
  $('undo').disabled = !undoStack.length;
}

// ---------- The grid ----------

function findRows() {
  const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const all = leads.filter(sheet.has);
  const matching = all.filter(l => {
    for (const [key, wanted] of Object.entries(filters)) {
      const text = cellText(l, key);
      if (COLUMNS[key].type === 'choice' ? text !== wanted : !shown(l, key).toLowerCase().includes(wanted.toLowerCase())) return false;
    }
    const text = `${l.title} ${l.company} ${l.location} ${l.field} ${l.requirements} ${l.notes}`.toLowerCase();
    return words.every(w => text.includes(w));
  });
  // A filter on the column itself wins over the "Show" checkboxes.
  const visible = matching.filter(l => ($('show-closed').checked || filters.status || l.status !== 'closed')
    && ($('show-conflict').checked || filters.grad_status || l.status !== 'new' || l.grad_status !== 'conflict'));
  if (sort) {
    const order = { status: Object.values(STAGES), area: AREAS, size: SIZES }[sort.key];
    visible.sort((a, b) => {
      const [x, y] = [cellText(a, sort.key), cellText(b, sort.key)];
      if (!x || !y) return x ? -1 : y ? 1 : 0; // blanks always go last, like Excel
      const result = order ? order.indexOf(x) - order.indexOf(y) : x.localeCompare(y, 'en', { numeric: true });
      return sort.down ? -result : result;
    });
  } else visible.sort(sheet.order);
  return { visible, hidden: matching.length - visible.length };
}

function setWidths() {
  let left = NUMBER_WIDTH;
  const sizes = sheet.columns.map(key => widths[key] ?? COLUMNS[key].width);
  const cols = [NUMBER_WIDTH, ...sizes].map(size => { const col = el('col'); col.style.width = `${size}px`; return col; });
  $('cols').replaceChildren(...cols);
  for (let c = 0; c < PINNED; c++) {
    $('grid').style.setProperty(`--left-${c}`, `${left}px`);
    left += sizes[c];
  }
  // Positions for the pinned columns. Kept in a style sheet rule so new rows pick them up too.
  for (const cell of document.querySelectorAll('.pin')) cell.style.left = `var(--left-${cell.dataset.pin})`;
}

const pin = col => (col < PINNED ? { 'data-pin': col } : {});
const pinClass = col => (col < PINNED ? 'pin' : '');

function renderHead() {
  const names = sheet.columns.map((key, c) => {
    const sorted = sort?.key === key;
    const handle = el('span', { className: 'resize', onpointerdown: event => startResize(event, key) });
    return el('th', { className: pinClass(c), ...pin(c), scope: 'col', 'aria-sort': sorted ? (sort.down ? 'descending' : 'ascending') : 'none' },
      el('button', {
        className: 'sort', title: `Sort by ${COLUMNS[key].name}`, 'data-key': key,
        onclick: () => {
          sort = !sorted ? { key, down: false } : sort.down ? null : { key, down: true };
          render();
          $('head').querySelector(`[data-key=${key}]`).focus();
        },
      }, COLUMNS[key].name + (sorted ? (sort.down ? ' ▼' : ' ▲') : '')), handle);
  });
  const boxes = sheet.columns.map((key, c) => {
    const label = `Filter ${COLUMNS[key].name}`;
    const set = event => {
      if (event.target.value) filters[key] = event.target.value; else delete filters[key];
      event.target.classList.toggle('on', Boolean(event.target.value));
      renderBody();
    };
    let box = null;
    if (COLUMNS[key].type === 'choice') {
      const { labels, order } = COLUMNS[key];
      const used = new Set(leads.filter(sheet.has).map(l => cellText(l, key)));
      const choices = (labels ? Object.values(labels) : order ?? [...used].sort()).filter(v => v && (used.has(v) || key === 'status'));
      box = el('select', { 'aria-label': label, onchange: set }, el('option', { value: '' }, 'All'), choices.map(v => el('option', { value: v }, v)));
    } else if (COLUMNS[key].type !== 'link') {
      box = el('input', { type: 'text', placeholder: 'Filter', 'aria-label': label, oninput: set });
    }
    if (box && filters[key]) { box.value = filters[key]; box.classList.add('on'); }
    return el('th', { className: pinClass(c), ...pin(c) }, box);
  });
  $('head').replaceChildren(el('tr', {}, el('th', { className: 'num' }), names), el('tr', {}, el('th', { className: 'num' }), boxes));
}

function startResize(event, key) {
  event.preventDefault();
  const from = event.clientX;
  const width = widths[key] ?? COLUMNS[key].width;
  const move = e => { widths[key] = Math.max(50, width + e.clientX - from); setWidths(); };
  const stop = () => {
    removeEventListener('pointermove', move);
    localStorage.setItem('widths', JSON.stringify(widths));
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', stop, { once: true });
}

function buildRow(row) {
  const lead = leadAt(row);
  const cells = sheet.columns.map((key, c) => {
    const text = shown(lead, key);
    const look = [pinClass(c),
      key === 'status' && `s-${lead.status}`,
      key === 'follow_up_on' && isDue(lead) && 'due',
      (lead[key] === 'strong' || (key === 'grad_status' && lead[key] === 'ok')) && 'good',
      key === 'grad_status' && lead[key] === 'conflict' && 'warn',
      key === 'deadline' && lead.deadline && `dl-${deadlineUrgency(lead.deadline, today()) || 'set'}`].filter(Boolean).join(' ');
    const content = COLUMNS[key].type === 'link' && text
      ? el('a', { href: text, target: '_blank', rel: 'noopener noreferrer', tabIndex: -1 }, 'Open') : text;
    const cell = el('td', { className: look, ...pin(c), 'data-col': c, role: 'gridcell', tabIndex: row === at.row && c === at.col ? 0 : -1 }, content);
    if (c < PINNED) cell.style.left = `var(--left-${c})`;
    return cell;
  });
  return el('tr', { 'data-row': row, 'data-status': lead.status, 'data-project': lead.project_state, 'data-current': String(row === at.row) },
    el('th', { className: 'num', scope: 'row' }, row + 1), cells);
}
const cellAt = (row, col) => $('body').children[row]?.children[col + 1];

function replaceRow(row) {
  const old = $('body').children[row];
  const hadFocus = old.contains(document.activeElement);
  old.replaceWith(buildRow(row));
  if (hadFocus) cellAt(at.row, at.col)?.focus({ preventScroll: true });
}

function renderBody() {
  const keep = rows[at.row];
  const { visible, hidden } = findRows();
  rows = visible.map(l => l.id);
  at = { row: Math.max(0, rows.indexOf(keep)), col: Math.min(at.col, sheet.columns.length - 1) };
  $('body').replaceChildren(...rows.map((_, row) => buildRow(row)));
  $('empty').hidden = rows.length > 0;
  $('empty').textContent = sheet.id === 'mine' && !leads.some(sheet.has)
    ? 'Nothing here yet. On the Jobs or Internships sheet, change a job\'s Status to "To apply" or "Applied" and it shows up here.'
    : leads.some(sheet.has) ? 'Nothing matches. Clear the search or the filters under the column names.' : 'No jobs yet. Add one, or wait for the next morning run.';
  $('count').textContent = plural(rows.length, 'row') + (hidden ? `, ${hidden} hidden` : '');
  renderCellBar();
  renderDetail();
}

function renderFooter() {
  $('sheets').replaceChildren(...SHEETS.map(s => el('button', {
    'aria-current': String(s === sheet), onclick: () => openSheet(s),
  }, `${s.name} (${leads.filter(s.has).length})`)));
  const due = leads.filter(isDue).length;
  const linked = leads.filter(l => l.project && l.status !== 'closed').length;
  $('project-count').hidden = !linked;
  $('project-count').textContent = `${plural(linked, 'job')} for my project`;
  $('due').hidden = !due;
  $('due').textContent = `${plural(due, 'follow-up')} due`;
}

function render() {
  $('conflict-option').hidden = sheet.id !== 'internships';
  $('grid').setAttribute('aria-label', sheet.name);
  renderHead();
  renderBody();
  renderFooter();
  setWidths();
}

function openSheet(next) {
  sheet = next;
  sort = null;
  filters = {};
  at = { row: 0, col: 1 };
  $('scroller').scrollTo(0, 0);
  render();
}

// ---------- Selecting and editing cells ----------

function renderCellBar() {
  const lead = leadAt(at.row);
  const key = sheet.columns[at.col];
  $('cell-name').textContent = lead ? `${COLUMNS[key].name}, row ${at.row + 1}` : '';
  $('cell-text').textContent = lead ? shown(lead, key) : '';
}

function select(row, col, focus = true) {
  if (!rows.length) return;
  const changedRow = row !== at.row;
  cellAt(at.row, at.col)?.setAttribute('tabindex', '-1');
  $('body').children[at.row]?.setAttribute('data-current', 'false');
  at = { row: Math.min(Math.max(row, 0), rows.length - 1), col: Math.min(Math.max(col, 0), sheet.columns.length - 1) };
  $('body').children[at.row].setAttribute('data-current', 'true');
  const cell = cellAt(at.row, at.col);
  cell.tabIndex = 0;
  if (focus) { cell.focus({ preventScroll: true }); reveal(cell); }
  renderCellBar();
  if (changedRow) renderDetail();
}

// Scrolls just enough to show the cell beside the frozen rows and columns.
function reveal(cell) {
  const box = $('scroller').getBoundingClientRect();
  const c = cell.getBoundingClientRect();
  const top = box.top + $('head').offsetHeight;
  if (c.top < top) $('scroller').scrollTop -= top - c.top;
  else if (c.bottom > box.top + $('scroller').clientHeight) $('scroller').scrollTop += c.bottom - box.top - $('scroller').clientHeight;
  if (cell.classList.contains('pin')) return;
  const pinned = cellAt(at.row, PINNED - 1);
  const left = getComputedStyle(pinned).position === 'sticky' ? pinned.getBoundingClientRect().right : box.left + NUMBER_WIDTH;
  if (c.left < left) $('scroller').scrollLeft -= left - c.left;
  else if (c.right > box.left + $('scroller').clientWidth) $('scroller').scrollLeft += c.right - box.left - $('scroller').clientWidth;
}

function edit(typed) {
  const lead = leadAt(at.row);
  const key = sheet.columns[at.col];
  const column = COLUMNS[key];
  const cell = cellAt(at.row, at.col);
  if (!lead || cell.classList.contains('editing')) return;
  if (!column.edit) { toast(`${column.name} can't be changed here`); return; }
  let finished = false;
  const finish = async (keep, rowStep = 0, colStep = 0) => {
    if (finished) return;
    finished = true;
    const value = box.value;
    const focused = cell.contains(document.activeElement);
    const row = rows.indexOf(lead.id);
    if (focused) cell.focus({ preventScroll: true });
    replaceRow(row);
    if (focused && (rowStep || colStep)) select(at.row + rowStep, at.col + colStep);
    if (keep && value !== lead[key]) await save(lead.id, { [key]: value });
  };
  const box = column.type === 'choice'
    ? el('select', { onchange: () => finish(true) }, Object.entries(column.labels).map(([value, name]) => el('option', { value, selected: value === lead[key] }, name)))
    : el('input', { type: column.type === 'date' ? 'date' : 'text', value: typed && column.type !== 'date' ? typed : lead[key] });
  box.setAttribute('aria-label', column.name);
  box.addEventListener('blur', () => finish(true));
  box.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); finish(false); }
    if (event.key === 'Enter') { event.preventDefault(); finish(true, column.type === 'choice' ? 0 : 1); }
    if (event.key === 'Tab') { event.preventDefault(); finish(true, 0, event.shiftKey ? -1 : 1); }
  });
  cell.classList.add('editing');
  cell.replaceChildren(box);
  box.focus();
  if (column.type === 'choice' || column.type === 'date') { try { box.showPicker(); } catch { /* the box still works without it */ } }
}

$('body').addEventListener('click', event => {
  const cell = event.target.closest('td');
  if (!cell || cell.classList.contains('editing')) return;
  const [row, col] = [Number(cell.parentElement.dataset.row), Number(cell.dataset.col)];
  select(row, col, !event.target.closest('a'));
  if (sheet.columns[col] === 'status') edit(); // one click is enough to change the status
});
$('body').addEventListener('dblclick', event => {
  const cell = event.target.closest('td');
  if (cell && !cell.classList.contains('editing') && !event.target.closest('a')) edit();
});

const MOVES = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], PageUp: [-15, 0], PageDown: [15, 0] };
$('body').addEventListener('keydown', event => {
  if (!event.target.matches('td')) return;
  const { key } = event;
  const control = event.ctrlKey || event.metaKey;
  const column = sheet.columns[at.col];
  const lead = leadAt(at.row);
  if (control && key.toLowerCase() === 'c' && !String(getSelection())) navigator.clipboard.writeText(cellText(lead, column)).then(() => toast('Cell copied'), () => {});
  else if (control && key === 'Home') select(0, 0);
  else if (control && key === 'End') select(rows.length - 1, sheet.columns.length - 1);
  else if (control || event.altKey) return;
  else if (MOVES[key]) select(at.row + MOVES[key][0], at.col + MOVES[key][1]);
  else if (key === 'Home') select(at.row, 0);
  else if (key === 'End') select(at.row, sheet.columns.length - 1);
  else if (key === 'Enter' && column === 'url') cellAt(at.row, at.col).querySelector('a')?.click();
  else if (key === 'Enter' || key === 'F2') edit();
  else if (key === 'Delete' && COLUMNS[column].edit && !['status', 'title'].includes(column)) { if (lead[column]) save(lead.id, { [column]: '' }); }
  else if (key.length === 1 && key !== ' ' && COLUMNS[column].edit) edit(key);
  else return;
  event.preventDefault();
});
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.target.matches('input, textarea, select')) { event.preventDefault(); undo(); }
});

// ---------- Details panel ----------

const alumniMessage = l => `Hi [name], I'm [your name], a University of Miami computer science graduate now in the computer engineering master's program at FIU. `
  + `I'm applying for the ${l.title} role at ${l.company} and saw that you work there. `
  + `Would you have 10 minutes to share what the team looks for? Thank you either way!`;
const peopleSearch = (school, company) => 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent(`"${school}" "${company}"`);

function renderDetail() {
  if ($('detail').hidden) return;
  const l = leadAt(at.row);
  if (!l) return $('detail').replaceChildren(el('p', { className: 'hint' }, 'Pick a row to see its details.'));
  const outside = (className, href, text) => el('a', { className, href, target: '_blank', rel: 'noopener noreferrer' }, text);
  const block = (title, text) => text && el('div', {}, el('h3', {}, title), el('p', {}, text));
  const message = el('textarea', { value: alumniMessage(l), 'aria-label': 'Message to an alum' });
  $('detail').replaceChildren(...[
    el('div', { className: 'actions end' }, el('button', { onclick: () => showDetail(false) }, 'Close details')),
    el('div', {}, el('h2', {}, l.title), el('p', {}, [l.company, l.location].filter(Boolean).join(' · '))),
    l.url && el('div', {}, outside('link', l.url, 'Open posting')),
    l.project && el('div', { className: 'project-box' }, el('h3', {}, `Use my project: ${l.project}`), el('p', {}, l.project_progress)),
    block('Deadline', l.deadline || 'Not checked yet.'),
    l.grad_status === 'conflict' && el('div', { className: 'warn-box' }, el('h3', {}, 'Needs a later graduation date'), el('p', {}, l.grad_note)),
    block('Why it fits', l.why),
    block('What they ask for', l.requirements || (l.kind === 'job' && 'Not listed. Check the posting before applying.')),
    el('div', { className: 'posting' },
      el('h3', {}, 'Resume for this job'),
      el('p', {}, 'Paste the full posting here for a closer match. It is saved when you click away.'),
      el('textarea', { value: l.posting ?? '', 'aria-label': 'Full job posting', rows: 5,
        onchange: e => save(l.id, { posting: e.target.value }) }),
      el('div', { className: 'actions' }, el('button', { onclick: e => makeDocx(l.id, e.target) }, 'Build resume and export to Word (.docx)'),
        outside('link', `/resume/${l.id}`, 'See how it fits'),
        el('button', { onclick: e => makePdf(l.id, e.target) }, 'Make resume PDF')),
      el('p', { className: 'pdf-result', id: 'pdf-result', 'aria-live': 'polite' })),
    l.grad_status !== 'conflict' && block('Graduation rule', l.grad_note),
    block('My notes', l.notes),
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
    el('p', { className: 'hint' }, `Found ${niceDate(l.found)}. Source: ${l.source}.`),
  ].filter(Boolean));
  $('detail').scrollTop = 0;
}

function showDetail(open) {
  $('detail').hidden = !open;
  $('toggle-detail').setAttribute('aria-expanded', String(open));
  renderDetail();
  if (!open) cellAt(at.row, at.col)?.focus({ preventScroll: true });
}

// ---------- Buttons ----------

async function load(announce) {
  try {
    const { leads: fresh, imported, demo } = await api('/api/leads');
    leads = fresh;
    if (demo) document.title = 'Job Search (demo)';
    render();
    if (imported.problems.length) toast(`${plural(imported.problems.length, 'item')} could not be imported. ${imported.problems[0]}`);
    else if (imported.added) toast(`${plural(imported.added, 'new job')} added`);
    else if (announce) toast('No new jobs yet');
  } catch (error) { toast(error.message); }
}

$('undo').onclick = undo;
$('refresh').onclick = () => load(true);
$('toggle-detail').onclick = () => showDetail($('detail').hidden);
$('project-count').onclick = () => openSheet(SHEETS[0]); // highlighted jobs are at the top
$('due').onclick = () => openSheet(SHEETS.find(s => s.id === 'mine'));
$('excel').onclick = async () => {
  $('excel').disabled = true;
  try {
    const { file } = await api('/api/excel', 'POST', {});
    toast(`Opening a copy in Excel: ${file}. Changes made there don't come back here.`);
  } catch (error) { toast(error.message); }
  $('excel').disabled = false;
};
for (const id of ['show-closed', 'show-conflict']) $(id).onchange = renderBody;
$('search').oninput = renderBody;
$('open-add').onclick = () => { $('add-form').reset(); $('add-error').textContent = ''; $('add').showModal(); };
$('cancel-add').onclick = () => $('add').close();
$('add-form').onsubmit = async event => {
  event.preventDefault();
  try {
    const { lead, added } = await api('/api/leads', 'POST', Object.fromEntries(new FormData(event.target)));
    $('add').close();
    if (added) leads.unshift(lead);
    $('search').value = '';
    if (lead.status === 'closed') $('show-closed').checked = true;
    if (lead.grad_status === 'conflict') $('show-conflict').checked = true;
    openSheet(SHEETS.find(s => s.has(lead)));
    select(rows.indexOf(lead.id), 1);
    toast(added ? `${lead.company} added` : `${lead.company} was already here`);
  } catch (error) { $('add-error').textContent = error.message; }
};

load();
