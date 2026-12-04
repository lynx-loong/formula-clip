import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, mkdir, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

const root = fileURLToPath(new URL('../', import.meta.url));

test('a clean copy starts from a different directory with no credentials or fixed installation path', { timeout: 45000 }, async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'formula-clip-portable-'));
  const app = path.join(temp, 'folder with spaces 公式');
  await mkdir(app);
  for (const name of ['package.json', 'server.mjs', 'lib', 'public']) await cp(path.join(root, name), path.join(app, name), { recursive: true });
  const env = { ...process.env, FORMULA_CLIP_PORT: '0' };
  delete env.DEEPSEEK_API_KEY;
  delete env.FORMULA_CLIP_DATA_DIR;
  const child = spawn(process.execPath, [path.join(app, 'server.mjs')], { cwd: temp, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let errors = '';
  child.stderr.on('data', data => { errors += data; });
  t.after(async () => {
    const exit = once(child, 'exit');
    if (child.exitCode === null && child.signalCode === null) { child.kill(); await exit; }
    await rm(temp, { recursive: true, force: true });
  });
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Clean copy did not start')), 15000);
    child.on('error', error => { clearTimeout(timeout); reject(error); });
    child.on('exit', () => { clearTimeout(timeout); reject(new Error('Clean copy exited: ' + errors)); });
    child.stdout.on('data', chunk => {
      const address = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (address) { clearTimeout(timeout); resolve(address); }
    });
  });
  const headers = { 'X-Formula-Clip': '1', 'Content-Type': 'application/json' };
  const { version } = JSON.parse(await readFile(path.join(app, 'package.json'), 'utf8'));
  assert.deepEqual(await (await fetch(`${url}/api/health`)).json(), { app: 'formula-clip', version });
  const stateResponse = await fetch(`${url}/api/state`, { headers });
  const state = await stateResponse.json();
  assert.equal(state.configured, false);
  assert.equal(state.outputFormat, 'inline');
  assert.equal(state.keyStorage, process.platform === 'win32' ? 'windows-dpapi' : 'session');
  assert.equal(state.nativeClipboard, process.platform === 'win32');
  assert.ok(!JSON.stringify(state).includes('apiKey'));
  assert.equal((await fetch(`${url}/`)).status, 200);
  assert.equal((await fetch(`${url}/vendor/katex/katex.min.js`)).status, 200);
  assert.equal((await fetch(`${url}/vendor/katex/fonts/KaTeX_Main-Regular.woff2`)).status, 200);
  assert.equal((await fetch(`${url}/api/state`)).status, 403);
  assert.equal((await fetch(`${url}/api/state`, { headers: { ...headers, Origin: 'https://example.org' } })).status, 403);
  assert.equal((await fetch(`${url}/.local/key.dpapi`)).status, 404);
  assert.equal((await fetch(`${url}/.env`)).status, 404);
  assert.equal((await fetch(`${url}/%2e%2e%5clib%5cwindows.mjs`)).status, 404);

  const image = 'data:image/png;base64,' + (await readFile(path.join(app, 'public/example.png'))).toString('base64');
  const response = await fetch(`${url}/api/recognize`, { method: 'POST', headers, body: JSON.stringify({ image }) });
  assert.equal(response.status, 401);
  assert.match((await response.json()).error, /API Key/);
  await assert.rejects(access(path.join(app, '.local')));
  const invalid = await fetch(`${url}/api/output-format`, { method: 'POST', headers, body: JSON.stringify({ format: 'unknown' }) });
  assert.equal(invalid.status, 400);
  const selected = await fetch(`${url}/api/output-format`, { method: 'POST', headers, body: JSON.stringify({ format: 'boxed' }) });
  assert.equal(selected.status, 200);
  assert.equal((await (await fetch(`${url}/api/state`, {headers})).json()).outputFormat, 'boxed');
  assert.deepEqual(JSON.parse(await readFile(path.join(app,'.local/preferences.json'),'utf8')), {outputFormat:'boxed'});
  await assert.rejects(access(path.join(app,'.local/key.dpapi')));
  assert.equal(errors, '');
});
