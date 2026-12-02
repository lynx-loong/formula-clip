import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cp, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('release audit rejects secrets and local files without printing credential values', async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'formula-clip-release-test-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  await mkdir(path.join(temp, 'scripts'));
  await cp(new URL('../scripts/check-release.mjs', import.meta.url), path.join(temp, 'scripts/check-release.mjs'));
  const git = args => execFileSync('git', args, { cwd: temp, windowsHide: true, stdio: 'pipe' });
  git(['init', '-q']);
  git(['config', 'core.autocrlf', 'false']);
  const fakeKey = 'sk-' + '0'.repeat(32);
  await writeFile(path.join(temp, 'accidental-key.txt'), fakeKey);
  await mkdir(path.join(temp, '.local'));
  await writeFile(path.join(temp, '.local/key.dpapi'), 'encrypted-placeholder');
  const fakeHome = ['Z' + ':', 'Users', 'example', 'private'].join('/');
  await writeFile(path.join(temp, 'absolute-path.txt'), fakeHome);
  await writeFile(path.join(temp, '.env'), 'DEEPSEEK_API_KEY=placeholder');
  git(['add', '--all']);
  const result = spawnSync(process.execPath, ['scripts/check-release.mjs'], { cwd: temp, encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /possible API key/);
  assert.match(result.stderr, /absolute Windows path/);
  assert.match(result.stderr, /\.local\/key\.dpapi: private/);
  assert.match(result.stderr, /\.env: private/);
  assert.ok(!result.stderr.includes(fakeKey));
  assert.ok(!result.stderr.includes(fakeHome));

  for (const file of ['accidental-key.txt', '.local/key.dpapi', 'absolute-path.txt', '.env']) {
    git(['rm', '--cached', '-q', file]);
  }
  await writeFile(path.join(temp, '.env.example'), 'DEEPSEEK_API_KEY=\n');
  git(['add', '.env.example']);
  const clean = spawnSync(process.execPath, ['scripts/check-release.mjs'], { cwd: temp, encoding: 'utf8', windowsHide: true });
  assert.equal(clean.status, 0, clean.stderr);
  assert.match(clean.stdout, /Release check passed/);
});
