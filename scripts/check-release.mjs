import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const refArg = process.argv.find(value => value.startsWith('--ref='));
const revision = refArg?.slice('--ref='.length);
function git(args) {
  return execFileSync('git', args, { cwd: root, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
}
if (revision && !/^[A-Za-z0-9_./-]+$/.test(revision)) throw new Error('Invalid Git revision');
let files;
try {
  files = git(revision ? ['ls-tree', '-r', '--name-only', '-z', revision] : ['ls-files', '-z']).toString('utf8').split('\0').filter(Boolean);
} catch { throw new Error('Run this check inside a Git checkout with staged or committed files.'); }
if (!files.length) throw new Error('No staged files found. Stage the intended public files first.');

const issues = [];
const rules = [
  ['possible API key', /\bsk-[A-Za-z0-9_-]{20,}\b/],
  ['possible GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,})\b/],
  ['private key material', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ['absolute Windows path', /\b[A-Za-z]:[\\/]/],
  ['personal home path', /\/(?:Users|home)\/[^\s/'"\\]+/],
  ['local clipboard attachment', /codex-clipboard-[a-f0-9-]{20,}/i]
];
for (const file of files) {
  const lower = file.toLowerCase();
  if (/(^|\/)(?:\.local|\.runtime|node_modules|\.playwright-cli|output|browser)(?:\/|$)/i.test(file)
      || /(^|\/)\.env(?:\..*)?$/.test(lower) && file !== '.env.example'
      || /\.(?:dpapi(?:\..*)?|pem|key|p12|pfx|log|zip|exe|pdb)$/i.test(file)
      || /(^|\/)(?:credentials|secrets)[^/]*\.json$/i.test(file)) {
    issues.push(`${file}: private or generated file`);
    continue;
  }
  const contents = git(['show', revision ? `${revision}:${file}` : `:${file}`]);
  if (contents.includes(0)) continue;
  const text = contents.toString('utf8');
  for (const [name, pattern] of rules) if (pattern.test(text)) issues.push(`${file}: ${name}`);
  if (file === '.env.example' && !/^DEEPSEEK_API_KEY=\s*$/m.test(text)) issues.push(`${file}: example API key must be empty`);
}
if (issues.length) {
  // Print only filenames and categories, never credential values or matching lines.
  console.error('Release check failed:\n' + issues.map(issue => `- ${issue}`).join('\n'));
  process.exit(1);
}
console.log(`Release check passed: ${files.length} ${revision ? 'committed' : 'staged'} files; no credentials, personal absolute paths or local runtime files found.`);
