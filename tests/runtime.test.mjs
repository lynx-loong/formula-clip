import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

test('Windows bootstrap reuses a verified private runtime even when system Node is ignored', { skip: process.platform !== 'win32' }, async t => {
  const temp = await mkdtemp(path.join(tmpdir(), 'formula-clip-runtime-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const native = (process.env.PROCESSOR_ARCHITEW6432 || process.env.PROCESSOR_ARCHITECTURE).toLowerCase();
  const arch = native === 'arm64' ? 'arm64' : 'x64';
  const version = process.versions.node;
  const runtime = path.join(temp, 'data with spaces', 'runtime', `node-v${version}-win-${arch}`);
  await mkdir(runtime, { recursive: true });
  await cp(process.execPath, path.join(runtime, 'node.exe'));
  const hash = createHash('sha256').update(await readFile(process.execPath)).digest('hex');
  const manifest = path.join(temp, 'manifest.json');
  await writeFile(manifest, JSON.stringify({version,platforms:{[arch]:{archive:`node-v${version}-win-${arch}.zip`,sha256:'0'.repeat(64),executableSha256:hash}}}));
  const helper = fileURLToPath(new URL('../scripts/windows-runtime.ps1', import.meta.url));
  const quote = value => `'${value.replaceAll("'", "''")}'`;
  const code = `$env:PSModulePath=Join-Path $PSHOME 'Modules'; $ErrorActionPreference='Stop'; [Console]::OutputEncoding=New-Object Text.UTF8Encoding($false); . ${quote(helper)}; $n=Get-FormulaClipNode -ManifestPath ${quote(manifest)} -AppHome ${quote(path.join(temp,'data with spaces'))} -ManagedRuntime; & $n --version`;
  const psRoot = path.join(process.env.SystemRoot || process.env.WINDIR,'System32','WindowsPowerShell','v1.0');
  const result = spawnSync(path.join(psRoot,'powershell.exe'),['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand',Buffer.from(code,'utf16le').toString('base64')],{encoding:'utf8',windowsHide:true,timeout:20000});
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), `v${version}`);
});
