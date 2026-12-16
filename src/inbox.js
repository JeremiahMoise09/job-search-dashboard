// Reads the JSON files that n8n drops into the inbox folder.
// File shape: { "kind": "job" | "internship", "source": "...", "items": [ { title, company, ... } ] }
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export function importInbox(store, folder) {
  const result = { added: 0, skipped: 0, problems: [] };
  if (!existsSync(folder)) mkdirSync(folder, { recursive: true });
  for (const name of readdirSync(folder).filter(f => f.toLowerCase().endsWith('.json')).sort()) {
    try {
      const path = join(folder, name);
      const { mtimeMs, size } = statSync(path);
      const stamp = `${mtimeMs}-${size}`;
      if (store.fileStamp(name) === stamp) continue; // already imported, unchanged
      const file = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
      if (!Array.isArray(file.items)) throw new Error('no "items" list found');
      const day = name.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
      store.inTransaction(() => {
        for (const item of file.items) {
          try {
            const { added } = store.add(item, { kind: file.kind, source: file.source, ...(day && { found: day }) });
            result[added ? 'added' : 'skipped'] += 1;
          } catch (error) {
            result.problems.push(`${name}: ${item?.title || 'one item'} was skipped (${error.message})`);
          }
        }
        store.rememberFile(name, stamp);
      });
    } catch (error) {
      result.problems.push(`${name} could not be read (${error.message})`);
    }
  }
  return result;
}
