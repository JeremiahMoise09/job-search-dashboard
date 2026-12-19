// All reads and writes to the SQLite database.
import { DatabaseSync } from 'node:sqlite';
import { areaOf, clean, companySize, leadKey, normalizeLead } from './leads.js';

export const STATUSES = ['new', 'to_apply', 'applied', 'interview', 'offer', 'closed'];
const TEXT_FIELDS = ['title', 'company', 'location', 'pay', 'requirements', 'deadline'];
const EDITABLE = ['status', 'notes', 'posting', 'applied_on', 'follow_up_on', 'alumni_done', ...TEXT_FIELDS];
const LEAD_FIELDS = ['kind', 'company', 'title', 'url', 'location', 'area', 'field', 'size', 'pay', 'fit', 'why',
  'requirements', 'grad_status', 'grad_note', 'deadline', 'posted', 'found', 'source'];

export const localDate = (date = new Date()) =>
  [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');

export const addDays = (day, count) => {
  const [y, m, d] = day.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + count));
};

export class NotFound extends Error {}

export function openStore(file = ':memory:', { today = localDate } = {}) {
  const db = new DatabaseSync(file, { timeout: 10000 }); // wait up to 10 s if another program is writing
  db.exec(`
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY,
      key TEXT NOT NULL UNIQUE,
      ${LEAD_FIELDS.map(f => `${f} TEXT NOT NULL DEFAULT ''`).join(',\n      ')},
      status TEXT NOT NULL DEFAULT 'new' CHECK (status IN (${STATUSES.map(s => `'${s}'`).join(', ')})),
      notes TEXT NOT NULL DEFAULT '',
      applied_on TEXT NOT NULL DEFAULT '',
      follow_up_on TEXT NOT NULL DEFAULT '',
      alumni_done INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS leads_url ON leads (url);
    CREATE TABLE IF NOT EXISTS imported_files (name TEXT PRIMARY KEY, stamp TEXT NOT NULL);
  `);
  // Added later: the full job posting I paste in, used to tailor a resume.
  if (!db.prepare('PRAGMA table_info(leads)').all().some(c => c.name === 'posting')) {
    db.exec("ALTER TABLE leads ADD COLUMN posting TEXT NOT NULL DEFAULT ''");
  }
  // Added later: the day the app last read the posting to find its deadline.
  if (!db.prepare('PRAGMA table_info(leads)').all().some(c => c.name === 'deadline_checked')) {
    db.exec("ALTER TABLE leads ADD COLUMN deadline_checked TEXT NOT NULL DEFAULT ''");
  }

  const byKey = db.prepare('SELECT id FROM leads WHERE key = ?');
  const byUrl = db.prepare("SELECT id FROM leads WHERE url = ? AND url <> ''");
  const byId = db.prepare('SELECT * FROM leads WHERE id = ?');
  const insert = db.prepare(`INSERT INTO leads (key, updated_at, ${LEAD_FIELDS.join(', ')})
    VALUES (?, ?, ${LEAD_FIELDS.map(() => '?').join(', ')})`);

  const get = id => {
    const row = byId.get(id);
    if (!row) throw new NotFound('That job is not in the dashboard');
    const { key, ...lead } = row;
    return { ...lead, alumni_done: Boolean(lead.alumni_done) };
  };

  const inTransaction = work => {
    db.exec('BEGIN');
    try { const result = work(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };

  const improve = db.prepare(`UPDATE leads SET fit = CASE WHEN fit = '' THEN ? ELSE fit END, why = CASE WHEN why = '' THEN ? ELSE why END,
    grad_status = CASE WHEN ? <> '' THEN ? ELSE grad_status END, grad_note = CASE WHEN ? <> '' THEN ? ELSE grad_note END,
    deadline = CASE WHEN deadline = '' THEN ? ELSE deadline END WHERE id = ?`);

  // Adds a lead. If it is already here, only fills in a missing fit or reason and any newly found
  // graduation rule. Never touches my status, notes or anything I can type in.
  const add = (raw, defaults = {}) => {
    const lead = normalizeLead(raw, { found: today(), ...defaults });
    const key = leadKey(lead);
    const existing = byKey.get(key) ?? byUrl.get(lead.url);
    if (existing) {
      const { fit, why, grad_status: grad, grad_note: note } = lead;
      const deadline = /^not listed$/i.test(lead.deadline ?? '') ? '' : lead.deadline ?? '';
      improve.run(fit, why, grad, grad, grad, note, deadline, existing.id);
      return { id: existing.id, added: false };
    }
    const { lastInsertRowid } = insert.run(key, new Date().toISOString(), ...LEAD_FIELDS.map(f => lead[f] ?? ''));
    return { id: Number(lastInsertRowid), added: true };
  };

  const update = (id, changes) => {
    const before = get(id);
    const next = {};
    for (const [field, value] of Object.entries(changes)) {
      if (!EDITABLE.includes(field)) throw new Error(`"${field}" can't be changed`);
      if (field === 'status' && !STATUSES.includes(value)) throw new Error('Unknown status');
      if (field.endsWith('_on') && value !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Dates must look like 2027-01-31');
      next[field] = field === 'alumni_done' ? Number(Boolean(value)) : TEXT_FIELDS.includes(field) ? clean(value) : String(value).slice(0, field === 'posting' ? 30000 : 10000);
    }
    if (next.title === '' || next.company === '') throw new Error('A job needs a title and a company');
    // The hidden key stays the same, so a job I renamed is still recognized when it is imported again.
    if (next.company) next.size = companySize(next.company);
    if (next.location !== undefined) next.area = areaOf(next.location);
    // Marking a job as applied fills in today's date and a follow-up one week later.
    if (next.status === 'applied' && before.status !== 'applied') {
      if (!before.applied_on && next.applied_on === undefined) next.applied_on = today();
      if (!before.follow_up_on && next.follow_up_on === undefined) next.follow_up_on = addDays(next.applied_on || before.applied_on, 7);
    }
    if (Object.keys(next).length) {
      const sets = [...Object.keys(next).map(f => `${f} = ?`), 'updated_at = ?'];
      db.prepare(`UPDATE leads SET ${sets.join(', ')} WHERE id = ?`).run(...Object.values(next), new Date().toISOString(), id);
    }
    return get(id);
  };

  // Jobs whose posting has not been read for a deadline yet: best fits first, closed jobs skipped.
  const needsDeadline = limit => db.prepare(`SELECT id, url, title, company FROM leads
    WHERE deadline_checked = '' AND deadline IN ('', 'Not listed') AND status <> 'closed' AND url <> ''
    ORDER BY CASE fit WHEN 'strong' THEN 0 WHEN 'stretch' THEN 1 ELSE 2 END, found DESC, id LIMIT ?`).all(limit);
  // Saves what the posting said. Never replaces a deadline or posting I typed in.
  const saveDeadline = (id, { deadline, posting }) => db.prepare(`UPDATE leads SET deadline_checked = ?,
    deadline = CASE WHEN deadline IN ('', 'Not listed') THEN ? ELSE deadline END, posting = CASE WHEN posting = '' THEN ? ELSE posting END WHERE id = ?`)
    .run(today(), deadline ?? '', posting ?? '', id);

  return {
    add, get, update, inTransaction, needsDeadline, saveDeadline,
    list: () => db.prepare('SELECT * FROM leads ORDER BY found DESC, id').all()
      .map(({ key, ...lead }) => ({ ...lead, alumni_done: Boolean(lead.alumni_done) })),
    fileStamp: name => db.prepare('SELECT stamp FROM imported_files WHERE name = ?').get(name)?.stamp,
    rememberFile: (name, stamp) => db.prepare(
      'INSERT INTO imported_files VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET stamp = excluded.stamp').run(name, stamp),
    close: () => db.close(),
  };
}
