import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile, mkdir, stat, unlink, rename } from 'node:fs/promises';
import { AppError, recognizeFormula } from './lib/formula.mjs';
import { protectKey, unprotectKey, readClipboardImage, writeClipboard } from './lib/windows.mjs';
import { createDesktopWorkflow } from './lib/desktop-workflow.mjs';
import { outputFormats } from './public/formats.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const { version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const publicRoot = path.join(root, 'public');
const dataRoot = process.env.FORMULA_CLIP_DATA_DIR ? path.resolve(process.env.FORMULA_CLIP_DATA_DIR) : root;
const privateRoot = path.join(dataRoot, '.local');
const runtimeRoot = path.join(dataRoot, '.runtime');
const keyPath = path.join(privateRoot, 'key.dpapi');
const preferencesPath = path.join(privateRoot, 'preferences.json');
const runtimePath = path.join(runtimeRoot, 'server.json');
let apiKey = process.env.DEEPSEEK_API_KEY || '';
let outputFormat = 'inline';
let preferencesQueue = Promise.resolve();
let recognizing = false;
let lastSeen = Date.now();
const nativeClipboard = process.platform === 'win32';
const keyStorage = process.platform === 'win32' ? 'windows-dpapi' : 'session';
let desktopHeartbeat = 0;
let desktopHotkeys = { paste: false, snip: false };
const desktop = createDesktopWorkflow({
  recognize: (image, signal) => recognizeFormula({ apiKey, dataUrl: image, signal }),
  copy: (text, sequence, image) => writeClipboard(text, sequence, image)
});
await mkdir(runtimeRoot, { recursive: true });
try {
  const preferences = JSON.parse(await readFile(preferencesPath, 'utf8'));
  if (outputFormats.includes(preferences.outputFormat)) outputFormat = preferences.outputFormat;
} catch {}
if (!apiKey && keyStorage === 'windows-dpapi') {
  try { apiKey = await unprotectKey(await readFile(keyPath, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') console.error('无法读取已保存的 Key，可在设置中重新保存。'); }
}

async function jsonBody(req, limit = 17 * 1024 * 1024) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('请求格式不正确。', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new AppError('图片太大，请只截取公式区域。', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new AppError('请求内容不完整，请重新操作。'); }
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  try {
    const port = server.address().port;
    const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!allowedHosts.includes(req.headers.host)) throw new AppError('仅允许从本机访问。', 403);
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (url.pathname === '/api/health' && req.method === 'GET') return json(res, 200, { app: 'formula-clip', version });
    if (url.pathname.startsWith('/api/')) {
      const origin = req.headers.origin;
      if (req.headers['x-formula-clip'] !== '1' || (origin && !allowedHosts.some(host => origin === `http://${host}`))) {
        throw new AppError('请从公式快贴窗口操作。', 403);
      }
      lastSeen = Date.now();
      if (url.pathname === '/api/ping' && req.method === 'POST') return json(res, 200, { ok: true });
      if (url.pathname === '/api/desktop-heartbeat' && req.method === 'POST') {
        const body = await jsonBody(req, 4096);
        desktopHotkeys = { paste: body.paste === true, snip: body.snip === true };
        desktopHeartbeat = body.active === false ? 0 : Date.now();
        return json(res, 200, { ok: true });
      }
      if (url.pathname === '/api/desktop-state' && req.method === 'GET') {
        return json(res, 200, { running: Date.now() - desktopHeartbeat < 45000, hotkeys: desktopHotkeys, outputFormat, ...desktop.snapshot(Number(url.searchParams.get('after')) || 0) });
      }
      if (url.pathname === '/api/state' && req.method === 'GET') {
        return json(res, 200, { configured: Boolean(apiKey), model: 'deepseek-flash', modelLabel: 'DeepSeek V4.1 Flash', keyStorage, nativeClipboard, outputFormat });
      }
      if (url.pathname === '/api/output-format' && req.method === 'POST') {
        const body = await jsonBody(req, 4096);
        if (!outputFormats.includes(body.format)) throw new AppError('请选择有效的公式输出格式。');
        preferencesQueue = preferencesQueue.catch(() => {}).then(async () => {
          try {
            await mkdir(privateRoot, { recursive: true });
            const temporary = preferencesPath + '.tmp';
            await writeFile(temporary, JSON.stringify({ outputFormat: body.format }), { mode: 0o600 });
            await rename(temporary, preferencesPath);
            outputFormat = body.format;
          } catch { throw new AppError('输出格式未能保存，请重试。', 500); }
        });
        await preferencesQueue;
        return json(res, 200, { ok: true, outputFormat });
      }
      if (url.pathname === '/api/settings' && req.method === 'POST') {
        const body = await jsonBody(req, 4096);
        const value = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
        if (!/^sk-[A-Za-z0-9_-]{10,240}$/.test(value)) throw new AppError('请输入完整的 DeepSeek API Key（以 sk- 开头）。');
        if (keyStorage === 'windows-dpapi') {
          const encrypted = await protectKey(value);
          await mkdir(privateRoot, { recursive: true });
          const tempPath = path.join(privateRoot, 'key.dpapi.tmp');
          await writeFile(tempPath, encrypted, { mode: 0o600 });
          await rename(tempPath, keyPath);
        }
        apiKey = value;
        return json(res, 200, { ok: true, keyStorage });
      }
      if (url.pathname === '/api/check' && req.method === 'POST') {
        if (!apiKey) throw new AppError('请先保存 API Key。', 401);
        const response = await fetch('https://api.deepseek.com/models', { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new AppError('连接失败，请检查 Key 是否有效以及账户状态。', 401);
        const data = await response.json();
        if (!data.data?.some(model => model.id === 'deepseek-flash')) throw new AppError('账户暂时无法使用 deepseek-flash。', 422);
        return json(res, 200, { ok: true });
      }
      if (['/api/recognize', '/api/desktop-recognize'].includes(url.pathname) && req.method === 'POST') {
        const body = await jsonBody(req);
        if (recognizing) throw new AppError('上一张图片仍在识别，请稍等片刻再试。', 429);
        const fromDesktop = url.pathname === '/api/desktop-recognize';
        if (fromDesktop && (!nativeClipboard || !Number.isInteger(body.clipboardSequence) || body.clipboardSequence < 0 || body.clipboardSequence > 0xffffffff)) throw new AppError('请通过 Windows 托盘快捷键识别截图。');
        const abort = new AbortController();
        const timeout = setTimeout(() => abort.abort(new Error('timeout')), 60000);
        const onClose = () => { if (!res.writableEnded) abort.abort(); };
        res.on('close', onClose);
        const started = Date.now();
        recognizing = true;
        try {
          const result = fromDesktop
            ? await desktop.run(body.image, body.clipboardSequence, abort.signal, outputFormat)
            : await recognizeFormula({ apiKey, dataUrl: body.image, signal: abort.signal });
          return json(res, 200, { ...result, elapsedMs: Date.now() - started });
        } finally {
          recognizing = false;
          clearTimeout(timeout);
          res.off('close', onClose);
        }
      }
      if (url.pathname === '/api/clipboard' && req.method === 'POST') {
        const body = await jsonBody(req, 200000);
        if (typeof body.text !== 'string' || !body.text || body.text.length > 100000) throw new AppError('没有可复制的公式。');
        await writeClipboard(body.text);
        return json(res, 200, { ok: true });
      }
      if (url.pathname === '/api/clipboard-image' && req.method === 'POST') {
        return json(res, 200, { image: await readClipboardImage() });
      }
      throw new AppError('找不到此操作。', 404);
    }
    if (!['GET', 'HEAD'].includes(req.method)) throw new AppError('不支持此请求。', 405);
    const relative = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const filename = path.resolve(publicRoot, `.${relative}`);
    if (!filename.startsWith(publicRoot + path.sep)) throw new AppError('找不到文件。', 404);
    let data;
    try { if (!(await stat(filename)).isFile()) throw new Error(); data = await readFile(filename); }
    catch { throw new AppError('找不到文件。', 404); }
    res.writeHead(200, { 'Content-Type': mime[path.extname(filename)] || 'application/octet-stream', 'Cache-Control': relative.includes('/vendor/') ? 'public, max-age=86400' : 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (error) {
    if (res.destroyed || res.writableEnded) return;
    const message = error instanceof AppError ? error.message :
      /abort|timeout/i.test(error.name + error.message) ? '识别超时或已取消，请重试。' : '网络连接失败，请检查网络后重试。';
    json(res, error instanceof AppError ? error.status : 502, { error: message });
  }
});

const preferredPort = Number(process.env.FORMULA_CLIP_PORT ?? 17329);
if (!Number.isInteger(preferredPort) || preferredPort < 0 || preferredPort > 65535) {
  console.error('FORMULA_CLIP_PORT 必须是 0 到 65535 之间的整数。');
  process.exit(1);
}
server.on('error', error => {
  if (error.code === 'EADDRINUSE') server.listen(0, '127.0.0.1');
  else { console.error('公式快贴启动失败：', error.code); process.exit(1); }
});
server.listen(preferredPort, '127.0.0.1', async () => {
  const port = server.address().port;
  await writeFile(runtimePath, JSON.stringify({ app: 'formula-clip', pid: process.pid, port, url: `http://127.0.0.1:${port}` }));
  console.log(`公式快贴已启动：http://127.0.0.1:${port}`);
});

async function stop() {
  try { const info = JSON.parse(await readFile(runtimePath)); if (info.pid === process.pid) await unlink(runtimePath); } catch {}
  server.close(() => process.exit(0));
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
setInterval(() => { if (!recognizing && Date.now() - lastSeen > 10 * 60 * 1000) stop(); }, 60000).unref();
