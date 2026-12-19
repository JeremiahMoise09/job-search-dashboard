// Lines up what a video says with what it shows, so both can be read together.
//   node scripts/video-notes.mjs <frames folder> <transcript file> [notes file]
// Takes the pictures from capture-frames.mjs and the transcript from transcribe-video.mjs. Each picture stays on
// screen until the next one, so every picture gets the transcript pieces spoken in that time, plus the text read
// from the picture with tesseract.js. Only text that is new since the last picture is shown, to keep it short.
// The text read from each picture is cached next to it (name.ocr.txt), so a second run is fast.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { createWorker } from 'tesseract.js';

const [framesArg, transcriptArg, notesArg] = process.argv.slice(2);
if (!framesArg || !transcriptArg) { console.error('Use: node scripts/video-notes.mjs <frames folder> <transcript file> [notes file]'); process.exit(1); }
const dir = resolve(framesArg);
const notesFile = resolve(notesArg ?? join(dir, 'video-notes.md'));
const secs = t => t.split(':').reduce((s, n) => s * 60 + Number(n), 0);
const stamp = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Pictures: named mm-ss.jpg by capture-frames.mjs.
const frames = readdirSync(dir).filter(f => /^\d+-\d\d\.jpg$/.test(f))
  .map(f => ({ file: f, at: secs(f.slice(0, -4).replace('-', ':')) })).sort((a, b) => a.at - b.at);
if (!frames.length) { console.error(`No mm-ss.jpg pictures in ${dir}`); process.exit(1); }

// Transcript lines look like "[12:30] words" or "[~28:03] words" (~ means the time is estimated).
const lines = readFileSync(resolve(transcriptArg), 'utf8').split(/\r?\n/);
const pieces = lines.map(l => l.match(/^\[(~?)(\d+:\d\d)\]\s*(.*)$/)).filter(Boolean)
  .map(m => ({ at: secs(m[2]), guess: m[1] === '~', text: m[3] }));
pieces.forEach((p, i) => { p.end = pieces[i + 1]?.at ?? p.at + 30; });
const title = lines[0] && !lines[0].startsWith('[') ? lines[0] : basename(dir);

// Read the text in each picture (cached). His videos put the "Qualifications for a ..." list in the top-left
// panel above the camera and the resume on the right, so the two areas are read separately; read as one
// picture, their lines get mixed. Sizes are for a 1920x1080 picture.
const AREAS = { list: { left: 0, top: 0, width: 475, height: 510 }, resume: { left: 475, top: 0, width: 1445, height: 1080 } };
const worker = await createWorker('eng', 1, { cachePath: resolve('data/ocr-cache') });
const started = Date.now();
for (const [i, f] of frames.entries()) {
  for (const [area, rectangle] of Object.entries(AREAS)) {
    const cache = join(dir, f.file.replace('.jpg', `.${area}.txt`));
    if (existsSync(cache)) { f[area] = readFileSync(cache, 'utf8'); continue; }
    const { data } = await worker.recognize(join(dir, f.file), { rectangle });
    f[area] = data.text;
    writeFileSync(cache, f[area]);
  }
  console.log(`read ${f.file} (${i + 1} of ${frames.length})`);
}
await worker.terminate();

// Build the notes: one section per picture.
const clean = t => t.replace(/\s+/g, ' ').trim();
const useful = l => clean(l).length >= 4 && /[a-z]{3}/i.test(l); // drop OCR crumbs like "e |"
// OCR reads the same line a little differently each time, so compare by letter triples, not exact text.
const grams = l => { const k = l.toLowerCase().replace(/[^a-z0-9]/g, ''); const g = new Set(); for (let i = 0; i < k.length - 2; i++) g.add(k.slice(i, i + 3)); return g; };
const alike = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / Math.max(1, Math.min(a.size, b.size)) >= 0.7; };
let seen = [];
let lastList = '';
const lists = [];
const out = [`# ${title}: what is said and shown`, '',
  `Made ${new Date().toISOString().slice(0, 10)} by scripts/video-notes.mjs from ${frames.length} pictures and ${pieces.length} transcript pieces.`,
  'Each section runs from one picture to the next. "Said" is every transcript piece that overlaps that time, so pieces can repeat',
  'in two sections. "His list" is the qualification panel (top left), shown when it changes. "New on the resume" is resume text not on the last picture. OCR makes mistakes.', ''];
frames.forEach((f, i) => {
  const end = frames[i + 1]?.at ?? Math.max(f.at + 5, pieces.at(-1)?.end ?? 0);
  const said = pieces.filter(p => p.at < end && p.end > f.at);
  const shown = f.resume.split(/\r?\n/).filter(useful).map(clean);
  const list = f.list.split(/\r?\n/).filter(useful).map(clean);
  const listText = list.join(' ');
  const newList = list.length >= 3 && (!lastList || !alike(grams(listText), grams(lastList)));
  if (newList) { lastList = listText; const at = list.findIndex(l => /qualifications for/i.test(l)); const rest = at >= 0 ? list[at].replace(/.*qualifications for an?/i, '') : ''; const name = (rest.replace(/[|]/g, '').trim() || list[at + 1] || '').replace(/[|]/g, '').trim(); if (name) lists.push(`${name.trim()} (${stamp(f.at)})`); }
  const now = shown.map(l => ({ l, g: grams(l) }));
  const fresh = now.filter(x => x.g.size >= 3 && !seen.some(y => alike(x.g, y.g))).map(x => x.l);
  seen = [...seen, ...now].slice(-400); // remember the last few pictures, so text that scrolls back isn't new
  out.push(`## ${stamp(f.at)} to ${stamp(end)} (${f.file})`, '');
  out.push(said.length ? said.map(p => `Said [${p.guess ? '~' : ''}${stamp(p.at)}]: ${p.text}`).join('\n\n') : 'Said: (nothing in the transcript here)', '');
  if (newList) out.push('His list on screen:\n' + list.map(l => `> ${l}`).join('\n'), '');
  out.push(fresh.length ? 'New on the resume:\n' + fresh.map(l => `> ${l}`).join('\n') : 'New on screen: (same text as before)', '');
});
if (lists.length) out.splice(5, 0, `Qualification lists shown: ${lists.join('; ')}.`, '');
writeFileSync(notesFile, out.join('\n'));
console.log(`Done in ${((Date.now() - started) / 1000).toFixed(0)}s: ${notesFile}`);
