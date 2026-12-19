// Saves a picture each time the screen changes in a YouTube video, so what is shown (like a resume) can be read.
//   node scripts/capture-frames.mjs <video id or URL> [output folder] [--every 4] [--from 0:00] [--to 33:42]
// How: Edge opens the video muted in its own window with its own profile. The script jumps through the video
// every few seconds, draws the frame on a small canvas to compare with the last saved one, and saves a full-size
// JPEG only when enough of the picture changed. Ads are waited out or skipped.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const input = process.argv[2];
const id = input?.match(/(?:v=|youtu\.be\/|^)([\w-]{11})(?:\b|$)/)?.[1];
if (!id) { console.error('Give a YouTube video id or link.'); process.exit(1); }
const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const secs = t => t.split(':').reduce((s, n) => s * 60 + Number(n), 0);
const positional = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const outDir = resolve(positional[1] ?? `frames-${id}`);
const EVERY = Number(opt('--every') ?? 4);
const FROM = opt('--from') ? secs(opt('--from')) : 0;
const TO = opt('--to') ? secs(opt('--to')) : Infinity;
const CHANGE = Number(opt('--change') ?? 0.04); // share of the small picture that must differ to save a new frame
const PORT = 9833 + Math.floor(Math.random() * 400);
const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const stamp = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);

const profile = mkdtempSync(join(tmpdir(), 'transcribe-edge-'));
const browser = spawn(edge, [`--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, '--remote-allow-origins=*',
  '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--no-first-run', '--no-default-browser-check',
  '--new-window', '--window-size=1600,1000', `https://www.youtube.com/watch?v=${id}`], { stdio: 'ignore' });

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
ws.onmessage = e => { const m = JSON.parse(e.data); if (waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
const send = (method, params = {}) => new Promise(ok => { const n = nextId++; waiting.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
const run = async code => {
  const r = await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'page script failed');
  return r.result?.result?.value;
};
const closeEdge = async () => {
  try {
    const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
    const b = new WebSocket(webSocketDebuggerUrl);
    await new Promise(ok => { b.onopen = ok; b.onerror = ok; });
    b.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
    await sleep(1500);
  } catch {}
  browser.kill();
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 10 }); } catch {}
};

// A real mouse click on YouTube's Skip button, sent through the debugging port. It reaches the page even when
// other windows cover Edge, so nothing on the screen has to move. A script click alone is sometimes ignored.
const clickSkip = async at => {
  if (!at) return;
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
    await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
  log('clicked Skip on an ad');
};

// Inside the page: state of the player, skipping ads, asking for the sharpest quality.
const STATE = `(() => {
  const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
  const p = document.getElementById('movie_player');
  const ad = !!(p && p.classList.contains('ad-showing'));
  const sb = ad && [...document.querySelectorAll('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern')].find(b => b.offsetParent); const sr = sb && sb.getBoundingClientRect(); const skipAt = sr && sr.width ? { x: sr.x + sr.width / 2, y: sr.y + sr.height / 2 } : null;
  if (ad) { if (sb) sb.click(); if (v && v.paused) v.play().catch(() => {}); }
  if (p && p.setPlaybackQualityRange && !ad) { try { p.setPlaybackQualityRange('hd1080', 'hd1080'); } catch {} }
  return { ready: !!v && v.readyState >= 2, ad, skipAt, time: v ? v.currentTime : 0, duration: v ? v.duration : 0,
    width: v ? v.videoWidth : 0, height: v ? v.videoHeight : 0, title: document.title };
})()`;

// Jump to a time, wait until that frame is drawn, then compare it with the last saved frame.
const GRAB = (t, threshold) => `new Promise(done => {
  const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
  v.pause();
  const finish = () => requestAnimationFrame(() => requestAnimationFrame(() => {
    try {
      const W = 64, H = 36, c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(v, 0, 0, W, H);
      const now = g.getImageData(0, 0, W, H).data, last = window.__lastFrame;
      let diff = 0;
      if (last) for (let i = 0; i < now.length; i += 4) if (Math.abs(now[i] - last[i]) + Math.abs(now[i+1] - last[i+1]) + Math.abs(now[i+2] - last[i+2]) > 60) diff++;
      const changed = !last || diff / (W * H) >= ${threshold};
      if (!changed) return done({ changed: false, diff: diff / (W * H), time: v.currentTime });
      window.__lastFrame = now;
      const big = document.createElement('canvas'); big.width = v.videoWidth; big.height = v.videoHeight;
      big.getContext('2d').drawImage(v, 0, 0);
      done({ changed: true, diff: diff / (W * H), time: v.currentTime, jpeg: big.toDataURL('image/jpeg', 0.92).split(',')[1], width: v.videoWidth, height: v.videoHeight });
    } catch (e) { done({ error: String(e) }); }
  }));
  const timer = setTimeout(finish, 8000);
  v.addEventListener('seeked', () => { clearTimeout(timer); setTimeout(finish, 400); }, { once: true });
  v.currentTime = ${t};
})`;

// Wait for the video, and for any ads at the start to end.
// YouTube marks an ad a moment after it starts, so wait for 3 calm checks in a row.
let state = {}, calm = 0;
for (let i = 0; i < 240 && calm < 3; i++) {
  await sleep(1000);
  state = await run(STATE).catch(() => ({}));
  await clickSkip(state.skipAt);
  calm = state.ready && !state.ad && state.duration > 0 ? calm + 1 : 0;
  if (i % 15 === 0 && !calm) log(state.ad ? 'ad playing, waiting' : 'waiting for the video');
}
if (calm < 3) { console.error('The video never became ready.'); await closeEdge(); process.exit(1); }
const title = state.title;
await sleep(3000); // let the higher quality load
state = await run(STATE);
let end = Math.min(TO, state.duration - 0.5);
mkdirSync(outDir, { recursive: true });
log(`"${title}" ${stamp(state.duration)}, video ${state.width}x${state.height}. Saving changes every ${EVERY}s from ${stamp(FROM)} to ${stamp(end)} into ${outDir}`);

const saved = [];
for (let t = FROM; t <= end; t += EVERY) {
  let shot;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const s = await run(STATE).catch(() => ({}));
    await clickSkip(s.skipAt);
    if (s.ad) { log('ad in the way, waiting'); await sleep(3000); attempt--; continue; }
    if (s.duration > 0) end = Math.min(TO, s.duration - 0.5); // the real length, in case an ad was read first
    if (s.title && s.title !== title) { log('the page moved to another video, stopping'); t = Infinity; break; }
    shot = await run(GRAB(t, CHANGE)).catch(e => ({ error: e.message }));
    if (!shot.error) break;
    log(`try ${attempt} at ${stamp(t)}: ${shot.error.split('\n')[0]}`);
    await sleep(1500);
  }
  if (!shot || shot.error) continue;
  if (t > end) break;
  if (shot.changed) {
    const name = `${stamp(t).replace(':', '-').padStart(5, '0')}.jpg`;
    writeFileSync(join(outDir, name), Buffer.from(shot.jpeg, 'base64'));
    saved.push(`${stamp(t)}\t${name}\t${shot.width}x${shot.height}\tchanged ${(shot.diff * 100).toFixed(0)}%`);
    log(`saved ${name} (${shot.width}x${shot.height}, ${(shot.diff * 100).toFixed(0)}% changed)`);
  }
}
writeFileSync(join(outDir, 'frames.txt'), `${title}\nhttps://www.youtube.com/watch?v=${id}\n${saved.join('\n')}\n`);
log(`Done: ${saved.length} frames in ${outDir}`);
ws.close();
await closeEdge();
