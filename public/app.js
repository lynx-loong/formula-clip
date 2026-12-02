import { outputFormats, formatLatex, formulaBody, editedLatex } from './formats.mjs';
const $ = id => document.getElementById(id);
const state = { configured: false, keyStorage: 'session', nativeClipboard: false, image: '', raw: '', format: 'inline', busy: false, controller: null, imageNumber: 0 };
let toastTimer;
let copyTimer;
let editTimer;
let clipboardQueue = Promise.resolve();
let copyRevision = 0;
let desktopRevision = 0;
let desktopPolling = false;
let desktopWorking = false;
let formatSaving = Promise.resolve();
let formatSelection = 0;
let savingFormat = false;
try {
  $('auto-copy').checked = localStorage.getItem('formula-auto-copy') !== 'false';
} catch {}

async function api(route, body, signal) {
  const response = await fetch(`/api/${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'X-Formula-Clip': '1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '操作没有完成，请重试。');
  return data;
}

function toast(message) {
  clearTimeout(toastTimer);
  $('toast-message').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3200);
}

function showError(message) {
  $('error-message').textContent = message;
  $('error-banner').hidden = !message;
}

function setStatus(text, kind = '') {
  $('result-status').textContent = text;
  $('result-status').className = `result-status ${kind}`;
}

function setBusy(busy) {
  state.busy = busy;
  $('retry').hidden = busy || !state.image;
  $('cancel').hidden = !busy;
  $('paste-image').disabled = busy;
  $('try-example').disabled = busy;
  $('clear').disabled = busy;
  $('copy').disabled = busy || !state.raw;
  $('latex-source').disabled = busy || !state.raw;
  $('drop-zone').setAttribute('aria-disabled', String(busy));
  document.querySelector('.input-panel').classList.toggle('working', busy);
  document.querySelector('.result-panel').classList.toggle('working', busy);
  $('loading-preview').hidden = !busy;
  $('preview-empty').hidden = busy || Boolean(state.raw);
  $('rendered-formula').hidden = busy || !state.raw;
}

function output() {
  return formatLatex(state.raw, state.format);
}

function renderPreview() {
  $('preview-empty').hidden = Boolean(state.raw) || state.busy;
  $('rendered-formula').hidden = !state.raw || state.busy;
  $('preview-warning').hidden = true;
  if (!state.raw || state.busy) return;
  try {
    if (!window.katex) throw new Error('renderer unavailable');
    window.katex.render(formulaBody(state.raw, state.format), $('rendered-formula'), { displayMode: true, throwOnError: true, trust: false, strict: 'ignore', maxExpand: 1000, maxSize: 20, output: 'htmlAndMathml' });
  } catch {
    $('rendered-formula').textContent = formulaBody(state.raw, state.format);
    $('preview-warning').hidden = false;
  }
}

function updateOutput() {
  $('latex-source').value = output();
  $('source-placeholder').hidden = Boolean(state.raw);
  $('copy').disabled = !state.raw || state.busy;
  $('latex-source').disabled = !state.raw || state.busy;
  for (const tab of document.querySelectorAll('[data-format]')) {
    const selected = tab.dataset.format === state.format;
    tab.classList.toggle('active', selected);
    tab.setAttribute('aria-pressed', String(selected));
  }
  renderPreview();
}

async function copyFormula(automatic = false) {
  const text = output();
  if (!text) return;
  const revision = ++copyRevision;
  clipboardQueue = clipboardQueue.catch(() => {}).then(async () => {
    if (revision !== copyRevision) return;
    await performCopy(text, automatic, revision);
  });
  return clipboardQueue;
}

async function performCopy(text, automatic, revision) {
  try {
    if (state.nativeClipboard) {
      try { await api('clipboard', { text }); }
      catch { await navigator.clipboard.writeText(text); }
    } else { await navigator.clipboard.writeText(text); }
    if (revision !== copyRevision) return;
    $('copy-label').textContent = '已复制 ✓';
    setStatus('已复制', 'success');
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { $('copy-label').textContent = '复制公式'; }, 2200);
    toast(automatic ? '公式已自动复制，去笔记里按 Ctrl + V 即可' : '已复制公式，直接粘贴即可');
  } catch {
    if (revision !== copyRevision) return;
    if (automatic) {
      setStatus('识别完成', 'success');
      toast('识别完成。自动复制未成功，请点击「复制公式」');
    } else {
      $('latex-source').focus();
      $('latex-source').select();
      toast('请按 Ctrl + C 复制已选中的公式');
    }
  }
}

async function recognize() {
  if (!state.image || state.busy) return;
  showError('');
  if (!state.configured) {
    showError('请先保存 API Key，随后点击「重新识别」。');
    openSettings();
    return;
  }
  state.controller = new AbortController();
  setBusy(true);
  setStatus('识别中', 'busy');
  $('result-meta').textContent = '正在识别，请稍候…';
  try {
    const result = await api('recognize', { image: state.image }, state.controller.signal);
    state.raw = result.latex;
    setBusy(false);
    updateOutput();
    setStatus('识别完成', 'success');
    $('result-meta').textContent = `${(result.elapsedMs / 1000).toFixed(1)} 秒完成 · 可编辑源码后复制`;
    if ($('auto-copy').checked) await copyFormula(true);
    else toast('公式识别完成');
  } catch (error) {
    setBusy(false);
    updateOutput();
    if (error.name === 'AbortError') {
      setStatus('已取消');
      $('result-meta').textContent = '已取消识别，可重新识别或更换截图';
    } else {
      setStatus('识别失败');
      $('result-meta').textContent = '请重试，或更换一张清晰的公式截图';
      showError(error.message === 'Failed to fetch' ? '本机服务连接中断，请重新双击启动程序。' : error.message);
    }
  } finally {
    state.controller = null;
  }
}

async function acceptImage(dataUrl, name = '剪贴板截图') {
  if (state.busy) { toast('正在识别，请先取消或等待完成'); return; }
  const imageNumber = ++state.imageNumber;
  try {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    if (imageNumber !== state.imageNumber) return;
    state.image = dataUrl;
    state.raw = '';
    $('source-image').src = dataUrl;
    $('image-view').hidden = false;
    $('drop-empty').hidden = true;
    $('clear').hidden = false;
    $('retry').hidden = false;
    $('image-meta').textContent = name;
    $('image-dimensions').textContent = `${image.naturalWidth} × ${image.naturalHeight}`;
    updateOutput();
    await recognize();
  } catch (error) { showError(error.message || '这张图片无法读取，请重新截图。'); }
}

async function acceptFile(file) {
  if (!file) return;
  if (state.busy) { toast('正在识别，请先取消或等待完成'); return; }
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) && !/\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
    showError('请选择 PNG、JPG、WebP 或 GIF 图片。'); return;
  }
  if (file.size > 12 * 1024 * 1024) { showError('图片超过 12 MB，请只截取公式区域。'); return; }
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('无法读取图片文件。'));
      reader.readAsDataURL(file);
    });
    await acceptImage(dataUrl, file.name);
  } catch (error) { showError(error.message); }
}

function openSettings() {
  $('api-key').value = '';
  $('api-key').placeholder = state.configured ? '已配置。输入新 Key 可替换' : 'sk-…';
  $('key-status').textContent = state.keyStorage === 'windows-dpapi'
    ? (state.configured ? '已加密保存 Key。留空即可继续使用当前设置。' : 'Key 加密保存在这台电脑上，无需每次填写。')
    : 'Key 仅在本次运行中使用。停止服务后，请重新填写或通过环境变量设置。';
  $('settings-message').textContent = '';
  $('settings-dialog').showModal();
}

function updateConnection() {
  $('connection').className = `connection ${state.configured ? 'ready' : 'needs-key'}`;
  $('connection-text').textContent = state.configured ? 'DeepSeek V4.1 Flash' : '请设置 API Key';
}

$('drop-zone').addEventListener('click', () => { if (!state.busy) $('file-input').click(); });
$('drop-zone').addEventListener('keydown', event => {
  if (['Enter', ' '].includes(event.key)) { event.preventDefault(); if (!state.busy) $('file-input').click(); }
});
$('file-input').addEventListener('change', event => { acceptFile(event.target.files[0]); event.target.value = ''; });
let dragDepth = 0;
document.addEventListener('dragenter', event => {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault(); dragDepth++; $('drop-zone').classList.add('dragging');
});
document.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); });
document.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('drop-zone').classList.remove('dragging'); });
document.addEventListener('drop', event => {
  event.preventDefault(); dragDepth = 0; $('drop-zone').classList.remove('dragging');
  if ($('settings-dialog').open) return;
  const files = [...(event.dataTransfer?.files || [])];
  if (files.length > 1) toast('每次识别一张，已选择第一张图片');
  acceptFile(files[0]);
});
document.addEventListener('paste', event => {
  if ($('settings-dialog').open) return;
  const item = [...(event.clipboardData?.items || [])].find(value => value.type.startsWith('image/'));
  if (item) { event.preventDefault(); acceptFile(item.getAsFile()); }
});
$('paste-image').addEventListener('click', async () => {
  if (state.busy) return;
  $('paste-image').disabled = true;
  try {
    if (state.nativeClipboard) {
      const result = await api('clipboard-image', {});
      await acceptImage(result.image);
    } else {
      if (!navigator.clipboard?.read) throw new Error('当前浏览器不支持读取图片，请直接粘贴截图或拖入图片。');
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find(value => /^image\/(png|jpeg|webp|gif)$/.test(value));
        if (type) {
          const blob = await item.getType(type);
          await acceptFile(new File([blob], '剪贴板截图', { type }));
          return;
        }
      }
      throw new Error('剪贴板里还没有图片，请先截图再粘贴。');
    }
  }
  catch (error) { showError(error.name === 'NotAllowedError' ? '浏览器未允许读取剪贴板，请直接粘贴截图或拖入图片。' : error.message); }
  finally { $('paste-image').disabled = state.busy; }
});
$('try-example').addEventListener('click', async () => {
  try {
    const response = await fetch('/example.png');
    if (!response.ok) throw new Error('无法打开示例图片。');
    await acceptFile(new File([await response.blob()], '示例公式.png', { type: 'image/png' }));
  } catch (error) { showError(error.message); }
});
$('retry').addEventListener('click', recognize);
$('cancel').addEventListener('click', () => state.controller?.abort());
$('clear').addEventListener('click', () => {
  if (state.busy) return;
  state.imageNumber++;
  state.raw = ''; state.image = '';
  $('source-image').removeAttribute('src');
  $('image-view').hidden = true; $('drop-empty').hidden = false; $('clear').hidden = true; $('retry').hidden = true;
  $('image-meta').textContent = 'PNG、JPG、WebP、GIF · 最大 12 MB'; $('image-dimensions').textContent = '';
  $('result-meta').textContent = '默认行内公式，可直接粘贴到 Markdown 笔记';
  setStatus('等待图片'); showError(''); updateOutput();
});
$('dismiss-error').addEventListener('click', () => showError(''));
$('copy').addEventListener('click', () => copyFormula());
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c' && !$('settings-dialog').open && state.raw && !state.busy) {
    event.preventDefault(); copyFormula();
  }
});
for (const tab of document.querySelectorAll('[data-format]')) {
  tab.addEventListener('click', async () => {
    state.format = tab.dataset.format;
    const selected = state.format;
    const selection = ++formatSelection;
    savingFormat = true;
    updateOutput();
    $('format-note').textContent = '正在记住格式…';
    formatSaving = formatSaving.catch(() => {}).then(() => api('output-format', { format: selected }));
    try {
      await formatSaving;
      if (selection !== formatSelection) return;
      $('format-note').textContent = '已记住格式，截图快捷键也会使用';
    } catch (error) {
      if (selection !== formatSelection) return;
      $('format-note').textContent = '格式保存失败，请重新选择';
      showError(error.message);
    } finally {
      if (selection === formatSelection) savingFormat = false;
    }
    if (state.raw && !state.busy && $('auto-copy').checked) await copyFormula(true);
  });
}
$('auto-copy').addEventListener('change', () => {
  try { localStorage.setItem('formula-auto-copy', String($('auto-copy').checked)); } catch {}
});
$('latex-source').addEventListener('input', () => {
  state.raw = editedLatex($('latex-source').value, state.format);
  $('source-placeholder').hidden = Boolean(state.raw);
  $('copy').disabled = !state.raw;
  setStatus('已编辑');
  clearTimeout(editTimer);
  editTimer = setTimeout(renderPreview, 180);
});
$('latex-source').addEventListener('blur', () => { if (state.raw) $('latex-source').value = output(); });
$('open-settings').addEventListener('click', openSettings);
$('close-settings').addEventListener('click', () => $('settings-dialog').close());
$('settings-dialog').addEventListener('click', event => { if (event.target === $('settings-dialog')) { const rect = $('settings-dialog').getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) $('settings-dialog').close(); } });
$('settings-form').addEventListener('submit', async event => {
  event.preventDefault();
  const key = $('api-key').value.trim();
  if (!key && state.configured) { $('settings-dialog').close(); return; }
  $('save-settings').disabled = true;
  $('settings-message').className = 'settings-message';
  try {
    await api('settings', { apiKey: key });
    $('api-key').value = '';
    state.configured = true; updateConnection();
    $('settings-dialog').close(); showError(''); toast(state.keyStorage === 'windows-dpapi' ? 'API Key 已加密保存' : 'API Key 已用于本次运行');
    if (state.image && !state.raw && !state.busy) await recognize();
  } catch (error) {
    $('settings-message').textContent = error.message;
    $('settings-message').className = 'settings-message error';
  } finally { $('save-settings').disabled = false; }
});
$('check-connection').addEventListener('click', async () => {
  $('check-connection').disabled = true;
  $('settings-message').className = 'settings-message';
  $('settings-message').textContent = '正在测试…';
  try { await api('check', {}); $('settings-message').textContent = '连接成功，图片识别可以正常使用。'; }
  catch (error) { $('settings-message').textContent = error.message; $('settings-message').className = 'settings-message error'; }
  finally { $('check-connection').disabled = false; }
});

updateOutput();
api('state').then(result => {
  state.configured = result.configured; state.keyStorage = result.keyStorage; state.nativeClipboard = result.nativeClipboard;
  if (formatSelection === 0 && outputFormats.includes(result.outputFormat)) state.format = result.outputFormat;
  updateOutput(); updateConnection(); if (state.nativeClipboard) pollDesktop();
}).catch(() => {
  $('connection-text').textContent = '连接中断';
  showError('本机服务尚未连接，请重新双击启动程序。');
});
setInterval(() => { api('ping', {}).catch(() => {}); }, 30000);

async function pollDesktop() {
  if (!state.nativeClipboard || desktopPolling) return;
  desktopPolling = true;
  try {
    const result = await api(`desktop-state?after=${desktopRevision}`);
    if (!savingFormat && !state.busy && document.activeElement !== $('latex-source') && outputFormats.includes(result.outputFormat) && state.format !== result.outputFormat) {
      state.format = result.outputFormat;
      updateOutput();
    }
    $('desktop-hint').hidden = !result.running;
    if (result.running) {
      $('desktop-hint').textContent = result.hotkeys.paste && result.hotkeys.snip
        ? '全局快捷键已就绪：Ctrl+Alt+V 识别截图，Ctrl+Alt+S 框选后自动识别。完成后按所选格式复制并通知。'
        : '部分快捷键已被其他软件占用，可通过右下角公式快贴托盘菜单识别截图。';
    }
    if (!result.update) return;
    desktopRevision = result.revision;
    if (state.busy && !desktopWorking) return;
    const job = result.update;
    state.image = job.image;
    $('source-image').src = job.image;
    $('image-view').hidden = false; $('drop-empty').hidden = true; $('clear').hidden = false;
    $('image-meta').textContent = '全局快捷键截图'; $('image-dimensions').textContent = '';
    if (job.status === 'working') {
      state.raw = ''; desktopWorking = true; setBusy(true); setStatus('后台识别中', 'busy');
      $('cancel').hidden = true; showError(''); updateOutput();
    } else {
      desktopWorking = false; setBusy(false);
      if (job.status === 'done') {
        state.raw = job.latex; showError(''); updateOutput();
        setStatus(job.copied ? '已复制' : '识别完成', 'success');
        $('result-meta').textContent = `${(job.elapsedMs / 1000).toFixed(1)} 秒完成 · ${job.copied ? '已从后台复制' : '请点击复制公式'}`;
      } else { state.raw = ''; updateOutput(); setStatus('识别失败'); showError(job.error); }
    }
  } catch { }
  finally { desktopPolling = false; }
}
setInterval(pollDesktop, 1200);
