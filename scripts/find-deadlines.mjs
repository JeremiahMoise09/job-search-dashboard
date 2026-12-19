// Reads job postings now to find their deadlines (the dashboard also does 25 every 30 minutes).
// Usage: node scripts/find-deadlines.mjs [how many, default all]
import { openStore } from '../src/store.js';
import { checkDeadlines } from '../src/deadline.js';

const limit = Number(process.argv[2]) || 100000;
const store = openStore(new URL('../data/jobs.db', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const tally = {};
const result = await checkDeadlines(store, { limit, onEach: (lead, r) => {
  const kind = r.deadline.replace(/\s*\(.*$/, '').replace(/^\w{3} \d+, \d{4}$/, 'date found');
  tally[kind] = (tally[kind] ?? 0) + 1;
  if (/\d{4}/.test(r.deadline)) console.log(`${r.deadline.padEnd(24)} ${lead.title} | ${lead.company}`);
} });
store.close();
console.log(`\nChecked ${result.checked} postings, found ${result.found} deadlines.`, tally);
