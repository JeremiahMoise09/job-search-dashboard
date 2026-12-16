import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.js';
import { createApp } from '../src/http.js';

const folder = () => mkdtempSync(join(tmpdir(), 'theme-'));
async function open(theme) {
  const app = createApp({ store: openStore(':memory:'), inbox: folder(), theme });
  await new Promise(done => app.listen(0, '127.0.0.1', done));
  return { app, get: path => fetch(`http://127.0.0.1:${app.address().port}${path}`) };
}

test('without my own picture, the app keeps its normal look', async () => {
  const { app, get } = await open(folder());
  assert.equal(await (await get('/theme.css')).text(), '');
  assert.equal((await get('/icon')).headers.get('content-type'), 'image/svg+xml');
  assert.equal((await get('/background')).status, 404);
  app.close();
});

test('my own picture and icon are used when they exist', async () => {
  const theme = folder();
  writeFileSync(join(theme, 'background.jpg'), 'picture');
  writeFileSync(join(theme, 'icon.png'), 'icon');
  const { app, get } = await open(theme);
  assert.match(await (await get('/theme.css')).text(), /url\(\/background\)/);
  assert.equal(await (await get('/background')).text(), 'picture');
  assert.equal((await get('/icon')).headers.get('content-type'), 'image/png');
  app.close();
});
