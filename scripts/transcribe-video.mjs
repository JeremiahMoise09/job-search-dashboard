// Opens a YouTube video in its own Edge window and writes down what is said, using the local Whisper server.
//   node scripts/transcribe-video.mjs <video id or URL> [output file] [--start 28:00] [--append]
//   --start begins partway in, and --append adds to the file instead of starting it over.
// How: Edge starts with its own profile and a debugging port. A small script in the page sends the video's
// sound into a Web Audio graph that is never connected to the speakers, so only this video is captured
// (not other apps) and nothing plays out loud. The sound comes out as 16 kHz samples, is cut into
// pieces of about 30 seconds at a quiet moment, and each piece goes to whisper-server.
// Ads are skipped when YouTube allows it, and their sound is never written down.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const input = process.argv[2];
const id = input?.match(/(?:v=|youtu\.be\/|^)([\w-]{11})(?:\b|$)/)?.[1];
if (!id) { console.error('Give a YouTube video id or link.'); process.exit(1); }
const flags = process.argv.slice(2);
const positional = flags.filter((a, i) => !a.startsWith('--') && flags[i - 1] !== '--start');
const outFile = resolve(positional[1] ?? `transcript-${id}.txt`);
const startText = flags[flags.indexOf('--start') + 1];
const START = flags.includes('--start') ? startText.split(':').reduce((t, n) => t * 60 + Number(n), 0) : 0;
if (Number.isNaN(START)) { console.error('Write --start like 28:00'); process.exit(1); }
const WHISPER = process.env.WHISPER_URL ?? 'http://127.0.0.1:8178/inference';
const PORT = 9333 + Math.floor(Math.random() * 500);
const RATE = 16000;
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const stamp = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);

// ---------- Edge and the DevTools connection ----------
const profile = mkdtempSync(join(tmpdir(), 'transcribe-edge-'));
const browser = spawn(edge, [`--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, '--remote-allow-origins=*',
  '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--new-window',
  `https://www.youtube.com/watch?v=${id}${START ? `&t=${START}s` : ''}`], { stdio: 'ignore' });

let target;
for (let i = 0; i < 60 && !target; i++) {
  await sleep(500);
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page' && t.url.includes(id)); } catch {}
}
if (!target) { console.error('Edge did not open the video.'); browser.kill(); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
let nextId = 1;
const waiting = new Map();
ws.onmessage = event => { const m = JSON.parse(event.data); if (waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
const send = (method, params = {}) => new Promise(ok => { const n = nextId++; waiting.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
const run = async code => {
  const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'page script failed');
  return r.result?.result?.value;
};

// ---------- The script that runs inside the YouTube page ----------
const PAGE = `(() => {
  if (window.__tx) return 'already';
  const video = document.querySelector('video.html5-main-video') || document.querySelector('video');
  if (!video) return 'no video yet';
  const ctx = new AudioContext();
  const source = ctx.createMediaElementSource(video);       // from now on the video's sound only goes through here
  const tap = ctx.createScriptProcessor(4096, 2, 1);
  const silent = ctx.createGain(); silent.gain.value = 0;     // the tap must reach the output to run, but at zero volume
  source.connect(tap); tap.connect(silent); silent.connect(ctx.destination);
  const tx = window.__tx = { chunks: [], at: null, ads: 0 };
  const step = ctx.sampleRate / ${RATE};
  let carry = 0;
  tap.onaudioprocess = e => {
    const player = document.getElementById('movie_player');
    if (player && player.classList.contains('ad-showing')) { tx.ads++; return; }
    if (video.paused) return;
    const a = e.inputBuffer.getChannelData(0), b = e.inputBuffer.numberOfChannels > 1 ? e.inputBuffer.getChannelData(1) : a;
    const out = new Int16Array(Math.ceil((a.length - carry) / step));
    let n = 0;
    for (let pos = carry; pos < a.length; pos += step) {
      const i = Math.floor(pos);
      const v = Math.max(-1, Math.min(1, (a[i] + b[i]) / 2));
      out[n++] = v * 32767;
    }
    carry = (carry + n * step) - a.length;
    if (tx.at === null) tx.at = video.currentTime;
    tx.chunks.push(out.subarray(0, n));
  };
  ctx.resume();
  return 'ready';
})()`;

// A real mouse click on YouTube's Skip button, sent through the debugging port. It reaches the page even when
// other windows cover Edge, so nothing on the screen has to move. A script click alone is sometimes ignored.
const clickSkip = async at => {
  if (!at) return;
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
    await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
  log('clicked Skip on an ad');
};

const TAKE = `(() => {
  if (!window.__tx) return { missing: true };
  const tx = window.__tx, video = document.querySelector('video.html5-main-video') || document.querySelector('video');
  const player = document.getElementById('movie_player');
  const ad = !!(player && player.classList.contains('ad-showing'));
  if (!ad && video && ${START} && video.currentTime < ${START} - 5 && !tx.jumped) { video.currentTime = ${START}; tx.jumped = true; }
  const sb = ad && [...document.querySelectorAll('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern')].find(b => b.offsetParent); const sr = sb && sb.getBoundingClientRect(); const skipAt = sr && sr.width ? { x: sr.x + sr.width / 2, y: sr.y + sr.height / 2 } : null;
  if (sb) sb.click();
  if (video && video.paused && !video.ended) video.play().catch(() => {}); // ads can stall paused too
  let total = 0; for (const c of tx.chunks) total += c.length;
  const all = new Int16Array(total); let o = 0; for (const c of tx.chunks) { all.set(c, o); o += c.length; }
  const at = tx.at; tx.chunks = []; tx.at = null;
  let s = ''; const bytes = new Uint8Array(all.buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { pcm: btoa(s), at, ad, skipAt, ads: tx.ads, time: video ? video.currentTime : 0, duration: video ? video.duration : 0,
    ended: video ? video.ended : false, title: document.title };
})()`;

// ---------- Whisper ----------
function wav(samples) {
  const data = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8); head.write('fmt ', 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
async function whisper(samples) {
  const form = new FormData();
  form.append('file', new Blob([wav(samples)], { type: 'audio/wav' }), 'piece.wav');
  form.append('response_format', 'json'); form.append('temperature', '0'); form.append('language', 'en');
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(WHISPER, { method: 'POST', body: form });
      if (!r.ok) throw new Error(`Whisper answered ${r.status}`);
      return ((await r.json()).text ?? '').replace(/\s+/g, ' ').trim();
    } catch (error) { if (attempt >= 3) throw error; await sleep(2000); }
  }
}

// Cut near 30 seconds, at the quietest 0.2 s between 20 and 32 seconds, so words aren't split.
function cutPoint(buffer, length) {
  const win = RATE / 5;
  let best = Math.min(length, 30 * RATE), quietest = Infinity;
  for (let start = 20 * RATE; start + win <= Math.min(length, 32 * RATE); start += win / 2) {
    let sum = 0; for (let i = start; i < start + win; i++) sum += Math.abs(buffer[i]);
    if (sum < quietest) { quietest = sum; best = start + win / 2; }
  }
  return best;
}

const tabOpen = async () => {
  try { return (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).some(t => t.id === target.id); } catch { return false; }
};
// Close the whole Edge window I opened. Killing the launcher is not enough, it hands off to other processes.
const closeEdge = async () => {
  try {
    const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
    const b = new WebSocket(webSocketDebuggerUrl);
    await new Promise(ok => { b.onopen = ok; b.onerror = ok; });
    b.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
    await sleep(1500);
  } catch {}
  browser.kill();
};

// ---------- Main loop ----------
mkdirSync(dirname(outFile), { recursive: true });
let buffer = new Int16Array(RATE * 120), length = 0, startAt = 0, pieces = 0, info = {}, adNotes = 0;
const queue = [];
let busy = Promise.resolve();
const transcribe = (samples, at) => {
  const n = ++pieces;
  busy = busy.then(async () => {
    const text = await whisper(samples).catch(error => `[Whisper failed: ${error.message}]`);
    appendFileSync(outFile, `[${stamp(at)}] ${text}\n`);
    log(`piece ${n} at ${stamp(at)}: ${text.slice(0, 90)}`);
  });
};

let ready = 'no video yet';
for (let i = 0; i < 120 && ready !== 'ready' && ready !== 'already'; i++) {
  await sleep(1000);
  try { ready = await run(PAGE); } catch (error) { ready = error.message; }
}
if (ready !== 'ready' && ready !== 'already') { console.error(`Could not reach the video: ${ready}`); await closeEdge(); process.exit(1); }

if (!flags.includes('--append')) writeFileSync(outFile, '');
log(`Recording ${id} into ${outFile}`);
let lastProgress = Date.now(), lastTime = -1, reloads = 0, firstTitle = '';
while (true) {
  await sleep(4000);
  try { info = await run(TAKE); await clickSkip(info.skipAt); } catch (error) {
    log(`page: ${error.message.split('\n')[0]}`);
    if (!(await tabOpen())) { log('the video tab was closed'); break; }
    continue;
  }
  // YouTube sometimes reloads the page right after it opens. Attach again.
  if (info.missing) { log(`page reloaded, attaching again: ${await run(PAGE).catch(e => e.message)}`); continue; }
  // YouTube plays the next video on its own when this one ends.
  if (!firstTitle && info.title && !info.ad) firstTitle = info.title;
  if (firstTitle && info.title && info.title !== firstTitle) { log(`YouTube moved on to "${info.title}", stopping`); break; }
  if (info.ads > adNotes) { log('ad playing, skipped its sound'); adNotes = info.ads; }
  const samples = new Int16Array(Uint8Array.from(Buffer.from(info.pcm, 'base64')).buffer);
  if (samples.length) {
    // Where this stretch started: the video's time now, minus the sound collected since the last look.
    if (length === 0) startAt = Math.max(0, info.time - samples.length / RATE);
    if (length + samples.length > buffer.length) { const bigger = new Int16Array((length + samples.length) * 2); bigger.set(buffer.subarray(0, length)); buffer = bigger; }
    buffer.set(samples, length); length += samples.length;
  }
  while (length >= 32 * RATE) {
    const cut = cutPoint(buffer, length);
    transcribe(buffer.slice(0, cut), startAt);
    buffer.copyWithin(0, cut, length); length -= cut; startAt += cut / RATE;
  }
  if (info.time !== lastTime) { lastTime = info.time; lastProgress = Date.now(); }
  if (info.ended || (info.duration && info.time >= info.duration - 0.3 && !info.ad)) { log('video ended'); break; }
  // A frozen ad or video: reload the page (it picks up where the transcript is) and attach again.
  if (Date.now() - lastProgress > 30_000) {
    if (++reloads > 3) { log('video stayed frozen after 3 reloads, giving up'); break; }
    const resumeAt = Math.max(START, Math.floor(startAt + length / RATE));
    log(`video froze for 30 seconds, reloading at ${stamp(resumeAt)} (try ${reloads} of 3)`);
    await run(`location.href = 'https://www.youtube.com/watch?v=${id}&t=${resumeAt}s'`).catch(() => {});
    lastProgress = Date.now();
  }
}
if (length > RATE / 2) transcribe(buffer.slice(0, length), startAt);
await busy;
log(`Done: ${pieces} pieces, "${info.title}". Transcript: ${outFile}`);
ws.close();
await closeEdge();
