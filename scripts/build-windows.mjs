import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32') throw new Error('The Windows EXE must be built on Windows.');
const root = fileURLToPath(new URL('../', import.meta.url));
const options = { cwd: root, stdio: 'inherit', windowsHide: true };
execFileSync(process.execPath, ['scripts/package-release.mjs'], options);
const metadata = JSON.parse(execFileSync('git', ['show', 'HEAD:package.json'], { cwd: root, windowsHide: true }).toString('utf8'));
const output = path.join(root, 'output');
const build = path.join(output, 'windows-build');
await mkdir(build, { recursive: true });
const zip = path.join(output, `formula-clip-v${metadata.version}.zip`);
const archive = await readFile(zip);
await writeFile(path.join(build, 'payload.zip'), archive);
await writeFile(path.join(build, 'payload.sha256'), createHash('sha256').update(archive).digest('hex'));
await writeFile(path.join(build, 'version.txt'), metadata.version);
// Compile exactly the committed public launcher source, even in a modified checkout.
await writeFile(path.join(build, 'FormulaClipLauncher.cs'), execFileSync('git', ['show', 'HEAD:windows/FormulaClipLauncher.cs'], { cwd: root, windowsHide: true }));
await writeFile(path.join(build, 'FormulaClipTray.cs'), execFileSync('git', ['show', 'HEAD:windows/FormulaClipTray.cs'], { cwd: root, windowsHide: true }));
const windows = process.env.WINDIR || process.env.SystemRoot;
if (!windows) throw new Error('Windows directory is unavailable.');
const compilers = ['Framework64', 'Framework'].map(name => path.join(windows, 'Microsoft.NET', name, 'v4.0.30319', 'csc.exe'));
let compiler;
for (const candidate of compilers) { try { await access(candidate); compiler = candidate; break; } catch {} }
if (!compiler) throw new Error('The .NET Framework C# compiler is required to build the EXE.');
const filename = `FormulaClip-v${metadata.version}-windows.exe`;
const target = path.join(output, filename);
execFileSync(compiler, [
  '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/debug-', '/codepage:65001',
  '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll',
  '/reference:System.Web.Extensions.dll',
  '/reference:System.IO.Compression.dll', '/reference:System.IO.Compression.FileSystem.dll',
  `/out:${target}`, `/resource:${path.join(build, 'payload.zip')},FormulaClip.Payload`,
  `/resource:${path.join(build, 'payload.sha256')},FormulaClip.PayloadHash`,
  `/resource:${path.join(build, 'version.txt')},FormulaClip.Version`,
  path.join(build, 'FormulaClipLauncher.cs'), path.join(build, 'FormulaClipTray.cs')
], options);
const executable = await readFile(target);
await writeFile(`${target}.sha256`, `${createHash('sha256').update(executable).digest('hex')}  ${filename}\n`);
console.log(`Created output/${filename}: ${(executable.length / 1024).toFixed(0)} KB; no credentials or runtime cache included.`);
