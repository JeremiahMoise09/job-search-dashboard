// Compares a job posting against every recruiter video's notes (data/advice/frames-*/video-notes.md)
// and returns every spoken piece and on-screen list, ranked by how well it fits the posting.
// Notes made later (for example by transcribe-batch.mjs) are picked up the next time it runs.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { keywordsIn } from './resume.js';

const ADVICE = new URL('../data/advice/', import.meta.url);
let cache = { key: '', videos: [] };

// One video's notes: title, link, every "Said" piece once, and each list shown on screen.
export function parseNotes(md, id) {
  const title = md.match(/^# (.*?)(?:: what is said and shown)?$/m)?.[1] ?? id;
  const said = new Map();
  for (const [, time, words] of md.matchAll(/^Said \[(\d+:\d\d)\]: (.*)$/gm)) if (!said.has(time)) said.set(time, words.trim());
  const lists = [...md.matchAll(/^## (\d+:\d\d) to[^\n]*\n[\s\S]*?His list on screen:\n((?:> .*\n?)+)/gm)]
    .map(([, time, block]) => ({ time, text: block.replace(/^> /gm, '').trim() }));
  return { id, title, link: `https://www.youtube.com/watch?v=${id}`,
    pieces: [...said].map(([time, text]) => ({ time, text })), lists };
}

export function loadVideos(dir = ADVICE) {
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir).filter(d => d.startsWith('frames-')).map(d => join(dir instanceof URL ? dir.pathname.replace(/^\/(\w:)/, '$1') : dir, d, 'video-notes.md')).filter(existsSync);
  const key = files.map(f => `${f}:${statSync(f).mtimeMs}`).join('|');
  if (key !== cache.key) cache = { key, videos: files.map(f => parseNotes(readFileSync(f, 'utf8'), f.match(/frames-([\w-]+)/)[1])) };
  return cache.videos;
}

// Every piece from every video, scored against the posting.
//   wanted: keywords the job needs (family list plus the posting's own)
//   words: plain words from the family name and job title, such as "cybersecurity" or "intern"
export function matchTips({ wanted = [], words = [], videos = loadVideos() } = {}) {
  const want = new Set(wanted);
  const plain = words.map(w => w.toLowerCase()).filter(w => w.length > 2);
  const scoreText = text => {
    const keys = [...keywordsIn(text)].filter(k => want.has(k));
    const lower = text.toLowerCase();
    return { keys, score: keys.length * 3 + plain.filter(w => lower.includes(w)).length };
  };
  const all = [];
  for (const v of videos) {
    // A video whose on-screen lists name this kind of job counts extra for all its pieces.
    const fits = v.lists.some(l => plain.some(w => l.text.toLowerCase().includes(w))) || plain.some(w => v.title.toLowerCase().includes(w));
    for (const l of v.lists) { const s = scoreText(l.text); all.push({ video: v.title, id: v.id, time: l.time, kind: 'list', text: l.text, keys: s.keys, score: s.score + 4 + (fits ? 2 : 0) }); }
    for (const p of v.pieces) { const s = scoreText(p.text); all.push({ video: v.title, id: v.id, time: p.time, kind: 'said', text: p.text, keys: s.keys, score: s.score + (fits ? 2 : 0) }); }
  }
  return { videos: videos.length, pieces: all.length, ranked: all.filter(t => t.score > 0).sort((a, b) => b.score - a.score) };
}
