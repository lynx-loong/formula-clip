import { spawn } from 'node:child_process';
import path from 'node:path';
import { AppError } from './formula.mjs';

function powershell(script, input = '') {
  if (process.platform !== 'win32') throw new AppError('此操作需要 Windows，请使用浏览器的复制按钮。', 501);
  const encoding = '[Console]::InputEncoding = New-Object Text.UTF8Encoding($false); [Console]::OutputEncoding = New-Object Text.UTF8Encoding($false); $ErrorActionPreference = "Stop"; $ProgressPreference = "SilentlyContinue"; ';
  return new Promise((resolve, reject) => {
    const windowsRoot = process.env.SystemRoot || process.env.WINDIR;
    if (!windowsRoot) return reject(new AppError('无法确定 Windows 目录，请从系统账户重新启动程序。', 500));
    const psRoot = path.join(windowsRoot, 'System32', 'WindowsPowerShell', 'v1.0');
    const childEnv = { ...process.env };
    // PowerShell 7's inherited module path can load incompatible modules in Windows PowerShell.
    for (const name of Object.keys(childEnv)) if (name.toLowerCase() === 'psmodulepath') delete childEnv[name];
    childEnv.PSModulePath = path.join(psRoot, 'Modules');
    const child = spawn(path.join(psRoot, 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA', '-OutputFormat', 'Text', '-EncodedCommand', Buffer.from(encoding + script, 'utf16le').toString('base64')], { env: childEnv, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const chunks = [];
    let size = 0;
    const timer = setTimeout(() => child.kill(), 20000);
    child.stdout.on('data', data => {
      size += data.length;
      if (size > 25 * 1024 * 1024) child.kill();
      else chunks.push(data);
    });
    // Do not log PowerShell errors: inputs may contain credentials or clipboard content.
    child.stderr.resume();
    child.stdin.on('error', () => {});
    child.on('error', () => { clearTimeout(timer); reject(new AppError('无法调用 Windows 剪贴板或凭据服务，请重新打开程序。', 500)); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) reject(new AppError('Windows 暂时无法完成操作，请再试一次。', 500));
      else resolve(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '').trim());
    });
    child.stdin.end(input, 'utf8');
  });
}

export async function protectKey(key) {
  return powershell('$s = ConvertTo-SecureString -String ([Console]::In.ReadToEnd()) -AsPlainText -Force; [Console]::Write((ConvertFrom-SecureString -SecureString $s))', key);
}

export async function unprotectKey(encrypted) {
  return powershell('$s = ConvertTo-SecureString -String ([Console]::In.ReadToEnd()); $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try { [Console]::Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }', encrypted);
}

export async function writeClipboard(text, expectedSequence) {
  // Clipboard.SetDataObject(..., true) keeps the text available after PowerShell exits.
  const guard = Number.isInteger(expectedSequence) && expectedSequence >= 0 && expectedSequence <= 0xffffffff
    ? 'Add-Type -TypeDefinition \'using System.Runtime.InteropServices; public static class ClipSequence { [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber(); }\'; if ([ClipSequence]::GetClipboardSequenceNumber() -ne ' + expectedSequence + ') { [Console]::Write("CHANGED"); exit 0 }; '
    : '';
  const result = await powershell('Add-Type -AssemblyName System.Windows.Forms; $v = [Console]::In.ReadToEnd(); ' + guard + '[Windows.Forms.Clipboard]::SetDataObject($v, $true, 10, 100); [Console]::Write("OK")', text);
  return result === 'OK';
}

export async function readClipboardImage() {
  const result = await powershell('Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; $img = [Windows.Forms.Clipboard]::GetImage(); if ($null -eq $img) { [Console]::Write("NO_IMAGE"); exit 0 }; try { $m = New-Object IO.MemoryStream; try { $img.Save($m, [Drawing.Imaging.ImageFormat]::Png); if ($m.Length -gt 12582912) { [Console]::Write("TOO_LARGE") } else { [Console]::Write("data:image/png;base64," + [Convert]::ToBase64String($m.ToArray())) } } finally { $m.Dispose() } } finally { $img.Dispose() }');
  if (result === 'NO_IMAGE') throw new AppError('剪贴板里还没有图片。先用 Win + Shift + S 截取公式，再粘贴。', 422);
  if (result === 'TOO_LARGE') throw new AppError('剪贴板图片超过 12 MB，请只截取公式区域。', 413);
  return result;
}
