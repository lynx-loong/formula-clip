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
const webViewVersion = '1.0.4370.26';
const webViewHash = '1c0dacac84b70109b3fd42f90c53a0ba942abc3a87590d7a4e0ccd86e4a06cf4';
const sdkName = `microsoft.web.webview2.${webViewVersion}.nupkg`;
const sdkPackage = path.join(build, sdkName);
const sdk = path.join(build, `webview2-${webViewVersion}`);
const webViewAssemblies = ['Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll'];
const webViewArchitectures = ['x86', 'x64', 'arm64'];
const loaderFile = architecture => `runtimes/win-${architecture}/native/WebView2Loader.dll`;
const sha256 = contents => createHash('sha256').update(contents).digest('hex');
let cachedSdk;
try { cachedSdk = await readFile(sdkPackage); } catch (error) { if (error.code !== 'ENOENT') throw error; }
if (!cachedSdk || sha256(cachedSdk) !== webViewHash) {
  const response = await fetch(`https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/${webViewVersion}/${sdkName}`, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`WebView2 SDK download failed (${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (sha256(bytes) !== webViewHash) throw new Error('WebView2 SDK checksum mismatch.');
  await writeFile(sdkPackage, bytes);
}
await mkdir(sdk, { recursive: true });
execFileSync('tar.exe', [
  '-xf', sdkPackage, '-C', sdk,
  ...webViewAssemblies.map(name => `lib/net462/${name}`),
  ...webViewArchitectures.map(loaderFile)
], options);
const zip = path.join(output, `formula-clip-v${metadata.version}.zip`);
const archive = await readFile(zip);
await writeFile(path.join(build, 'payload.zip'), archive);
await writeFile(path.join(build, 'payload.sha256'), sha256(archive));
await writeFile(path.join(build, 'version.txt'), metadata.version);
// Use the committed launcher sources and icon, even in a modified checkout.
const sources = ['FormulaClipLauncher.cs', 'FormulaClipShortcut.cs', 'FormulaClipTray.cs', 'FormulaClipWindow.cs'];
for (const name of [...sources, 'FormulaClip.ico']) {
  await writeFile(path.join(build, name), execFileSync('git', ['show', `HEAD:windows/${name}`], { cwd: root, windowsHide: true }));
}
const versionFile = path.join(build, 'VersionInfo.cs');
await writeFile(versionFile, `using System.Reflection;
[assembly: AssemblyTitle("公式快贴")]
[assembly: AssemblyProduct("公式快贴")]
[assembly: AssemblyFileVersion("${metadata.version.split('-')[0]}.0")]
[assembly: AssemblyInformationalVersion("${metadata.version}")]
`);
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
  '/reference:Microsoft.CSharp.dll',
  ...webViewAssemblies.map(name => `/reference:${path.join(sdk, 'lib', 'net462', name)}`),
  `/win32icon:${path.join(build, 'FormulaClip.ico')}`,
  `/out:${target}`, `/resource:${path.join(build, 'payload.zip')},FormulaClip.Payload`,
  `/resource:${path.join(build, 'payload.sha256')},FormulaClip.PayloadHash`,
  `/resource:${path.join(build, 'version.txt')},FormulaClip.Version`,
  ...webViewAssemblies.map(name => `/resource:${path.join(sdk, 'lib', 'net462', name)},FormulaClip.WebView2.${name}`),
  ...webViewArchitectures.map(architecture => `/resource:${path.join(sdk, loaderFile(architecture))},FormulaClip.WebView2.${architecture}.dll`),
  versionFile, ...sources.map(name => path.join(build, name))
], options);
const executable = await readFile(target);
await writeFile(`${target}.sha256`, `${sha256(executable)}  ${filename}\n`);
console.log(`Created output/${filename}: ${(executable.length / 1024).toFixed(0)} KB; no credentials or runtime cache included.`);
