import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const options = { cwd: root, stdio: 'inherit', windowsHide: true };
execFileSync(process.execPath, ['scripts/check-release.mjs', '--ref=HEAD'], options);
const metadata = JSON.parse(execFileSync('git', ['show', 'HEAD:package.json'], { cwd: root, windowsHide: true }).toString('utf8'));
if (!/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(metadata.version)) throw new Error('Invalid package version');
const output = path.join(root, 'output');
await mkdir(output, { recursive: true });
const name = `formula-clip-v${metadata.version}.zip`;
const filename = path.join(output, name);
execFileSync('git', ['archive', '--format=zip', '--prefix=formula-clip/', `--output=${filename}`, 'HEAD'], options);
const digest = createHash('sha256').update(await readFile(filename)).digest('hex');
await writeFile(`${filename}.sha256`, `${digest}  ${name}\n`, 'utf8');
console.log(`Created output/${name} and its SHA-256 checksum from committed files only.`);
