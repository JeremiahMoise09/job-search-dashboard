// Reads the user's own resume (.docx) into parts the builder can use: contact line, education,
// jobs and activities with their bullets, skills and certifications.
// The result is private and is saved under data/ (gitignored), never in the repo.
import mammoth from 'mammoth';

const DATES = /((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}(?:\s*[-–]\s*(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}|present))?)/i;
const text = html => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

// Turns mammoth's HTML into a list of blocks: { tag: 'h1' | 'p' | 'li', html, text }.
function blocks(html) {
  return [...html.matchAll(/<(h\d|p|li)>([\s\S]*?)<\/\1>/g)].map(([, tag, inner]) => ({ tag, html: inner, text: text(inner) })).filter(b => b.text);
}

// Which kind of entry a section holds.
const kindOf = heading => /experience|employment|work/i.test(heading) ? 'job' : /project/i.test(heading) ? 'project' : /research|leadership|extracurricular|activit/i.test(heading) ? 'activity' : null;

export function parseResume(html) {
  const list = blocks(html);
  const firstHeading = list.findIndex(b => b.tag.startsWith('h'));
  const top = list.slice(0, firstHeading < 0 ? 2 : firstHeading);
  const result = {
    name: top[0]?.text ?? '',
    contact: (top[1]?.text ?? '').split('|').map(s => s.trim()).filter(Boolean),
    education: [], coursework: '', entries: [], skills: [], certifications: [], other: [],
  };
  let heading = '', entry = null;
  for (const b of list.slice(top.length)) {
    if (b.tag.startsWith('h')) { heading = b.text; entry = null; continue; }
    const kind = kindOf(heading);
    if (/education/i.test(heading)) {
      if (/^relevant coursework:/i.test(b.text)) result.coursework = b.text.replace(/^relevant coursework:\s*/i, '');
      else result.education.push(b.text);
      continue;
    }
    if (kind) {
      const dates = b.tag === 'p' && /<strong>/.test(b.html) ? b.text.match(DATES)?.[1] : null;
      if (dates) { // a new job or activity: "Org   dates"
        entry = { kind, org: b.text.replace(dates, '').replace(/[|\t]+$/, '').trim(), title: '', dates, bullets: [] };
        result.entries.push(entry);
      } else if (b.tag === 'p' && /^<em>/.test(b.html.trim()) && b.text.endsWith(':')) {
        // An italic line ending in ":" starts a separate piece of work under the same heading.
        entry = { kind, org: b.text.replace(/:$/, ''), title: '', dates: '', bullets: [] };
        result.entries.push(entry);
      } else if (b.tag === 'p' && /^<em>/.test(b.html.trim()) && entry && !entry.title) {
        entry.title = b.text;
      } else if (entry) {
        entry.bullets.push(b.text);
      } else result.other.push(b.text);
      continue;
    }
    // Skills, certifications, interests: "Label: value" lines.
    const [, label, value] = b.text.match(/^([^:]{2,40}):\s*(.*)$/) ?? [];
    if (label && /certif/i.test(label)) result.certifications.push(...value.split(/[;,]/).map(s => s.trim()).filter(Boolean));
    else if (label) result.skills.push({ label, value });
    else result.other.push(b.text);
  }
  return result;
}

export async function readResume(file) {
  const { value } = await mammoth.convertToHtml({ path: file });
  return parseResume(value);
}
