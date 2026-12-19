// Transcribes several videos one at a time with transcribe-video.mjs, then builds each one's notes.
//   node scripts/transcribe-batch.mjs <video id> [<video id> ...]
// Transcripts go to data/advice/transcript-<id> (Whisper).txt; pictures must already be in data/advice/frames-<id>.
// Low memory: if free memory drops below 0.8 GB it stops the transcriber (and only its own Edge window),
// waits until 1.5 GB is free, then continues from the last saved piece with --start and --append.
// A finished transcript (it has a title line) is skipped, so the batch can be started again after a stop.
import { spawn, execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { freemem } from 'node:os';

const ids = process.argv.slice(2);
if (!ids.length) { console.error('Give one or more YouTube video ids.'); process.exit(1); }
const PAUSE = 0.8, RESUME = 1.5;
const gb = () => freemem() / 2 ** 30;
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pieces = file => (existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).filter(l => l.startsWith('[')) : []);
const stopEdge = () => { try { execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'transcribe-edge-' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`, { stdio: 'ignore' }); } catch {} };

async function waitForMemory() {
  if (gb() >= RESUME) return;
  log(`paused: ${gb().toFixed(1)} GB free, waiting for ${RESUME} GB`);
  while (gb() < RESUME) await sleep(30000);
  log(`resuming: ${gb().toFixed(1)} GB free`);
}

for (const id of ids) {
  const file = `data/advice/transcript-${id} (Whisper).txt`;
  const framesList = `data/advice/frames-${id}/frames.txt`;
  const title = existsSync(framesList) ? readFileSync(framesList, 'utf8').split(/\r?\n/)[0].replace(/ - YouTube$/, '') : id;
  if (existsSync(file) && !readFileSync(file, 'utf8').startsWith('[') && pieces(file).length) { log(`${id}: already finished, skipped`); continue; }
  log(`=== ${id} ${title}`);
  let done = false, pauses = 0;
  while (!done) {
    await waitForMemory();
    const kept = pieces(file);
    const args = ['scripts/transcribe-video.mjs', id, file];
    if (kept.length) {
      // The last piece may have been cut off by the stop, so drop it and start again from its time.
      const at = kept.pop().match(/^\[~?(\d+:\d\d)\]/)[1];
      writeFileSync(file, kept.join('\n') + (kept.length ? '\n' : ''));
      args.push('--start', at, '--append');
      log(`continuing from ${at} (${kept.length} pieces kept)`);
    }
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    let paused = false;
    const watch = setInterval(() => {
      if (gb() < PAUSE && !paused) {
        paused = true; pauses++;
        log(`low memory (${gb().toFixed(1)} GB free): pausing`);
        try { execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' }); } catch {}
        stopEdge();
      }
    }, 10000);
    const code = await new Promise(r => child.on('exit', r));
    clearInterval(watch);
    stopEdge();
    if (!paused && /Done:/.test(out)) done = true;
    else if (!paused) { log(`transcriber stopped (exit ${code}): ${out.trim().split('\n').slice(-2).join(' | ').slice(0, 200)}; trying again in 60 s`); await sleep(60000); }
  }
  const body = readFileSync(file, 'utf8');
  writeFileSync(file, `${title}\nhttps://www.youtube.com/watch?v=${id}\nWhisper transcript (whisper-server, this video's sound only), ${new Date().toISOString().slice(0, 10)}. Times are when each piece starts.${pauses ? ` Paused ${pauses} times for low memory and continued.` : ''}\n${body}`);
  log(`${id}: ${pieces(file).length} pieces`);
  try { execSync(`node scripts/video-notes.mjs "data/advice/frames-${id}" "${file}"`, { stdio: 'ignore' }); log(`${id}: notes done`); }
  catch (e) { log(`${id}: notes failed: ${e.message.slice(0, 200)}`); }
}
log('ALL DONE');
