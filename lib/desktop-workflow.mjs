import { AppError } from './formula.mjs';
import { formatLatex } from '../public/formats.mjs';

// Keep only the most recent desktop job in memory so a reopened window can show it.
export function createDesktopWorkflow({ recognize, copy }) {
  let revision = 0;
  let latest = null;
  return {
    snapshot(after = 0) { return { revision, update: revision > after ? latest : null }; },
    async run(image, clipboardSequence, signal, format = 'inline') {
      if (latest?.status === 'working') throw new AppError('正在识别上一张公式，请稍候。', 429);
      latest = { status: 'working', image, format };
      revision++;
      const started = Date.now();
      try {
        const result = await recognize(image, signal);
        let copied = false;
        let copyFailed = false;
        try { copied = await copy(formatLatex(result.latex, format), clipboardSequence, image); }
        catch { copyFailed = true; }
        latest = { ...result, image, format, status: 'done', copied, copyFailed, elapsedMs: Date.now() - started };
        revision++;
        return latest;
      } catch (error) {
        latest = { image, format, status: 'error', error: error instanceof AppError ? error.message : '识别失败，请检查网络后重试。' };
        revision++;
        throw error;
      }
    }
  };
}
