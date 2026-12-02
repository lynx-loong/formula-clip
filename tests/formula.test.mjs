import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLatex, imageFromDataUrl, recognizeFormula } from '../lib/formula.mjs';

const image = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 72, 68, 82]).toString('base64')}`;

test('strip nested math wrappers without changing exponents, line breaks or LaTeX commands', () => {
  const formula = '\\phi(x,c)=e^{-\\frac{\\|x-c\\|^2}{2\\sigma^2}}';
  assert.equal(normalizeLatex('```latex\n$$' + formula + '$$\n```'), formula);
  const multiline = '\\begin{aligned}a &= b \\\\\nc &= d\\end{aligned}';
  assert.equal(normalizeLatex('\\[\n' + multiline + '\n\\]'), multiline);
  assert.equal(normalizeLatex('$x + \\$5$'), 'x + \\$5');
});

test('empty and non-formula responses produce a useful error instead of copyable garbage', () => {
  for (const value of ['', null, 'NO_FORMULA', '```latex\nNO_FORMULA\n```', '$$ $$']) {
    assert.throws(() => normalizeLatex(value), error => error.status === 422);
  }
});

test('reject disguised files, remote URLs and oversized images before any API call', () => {
  assert.equal(imageFromDataUrl(image), image);
  assert.throws(() => imageFromDataUrl('https://example.com/image.png'));
  assert.throws(() => imageFromDataUrl(`data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`));
  const huge = Buffer.alloc(12 * 1024 * 1024 + 1);
  assert.throws(() => imageFromDataUrl('data:image/png;base64,' + huge.toString('base64')), error => error.status === 413);
});

test('send real image content with fast vision mode and normalize the returned formula', async () => {
  let request;
  const result = await recognizeFormula({ apiKey: 'test-secret', dataUrl: image, fetchImpl: async (url, options) => {
    request = { url, options, body: JSON.parse(options.body) };
    return new Response(JSON.stringify({ model: 'deepseek-flash', choices: [{ finish_reason: 'stop', message: { content: '$x^2$' } }], usage: { total_tokens: 42 } }));
  } });
  assert.equal(request.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(request.options.headers.Authorization, 'Bearer test-secret');
  assert.equal(request.body.model, 'deepseek-flash');
  assert.equal(request.body.thinking.type, 'disabled');
  assert.equal(request.body.messages[1].content[1].image_url.url, image);
  assert.match(request.body.messages[0].content, /untrusted/);
  assert.equal(result.latex, 'x^2');
  assert.equal(result.tokens, 42);
});

test('do not copy truncated completions and do not expose upstream secrets in errors', async () => {
  await assert.rejects(recognizeFormula({ apiKey: 'test', dataUrl: image, fetchImpl: async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: 'x^' } }] })) }), /完整/);
  for (const [status, expected] of [[401, /Key/], [402, /余额/], [429, /频繁/], [503, /繁忙/]]) {
    await assert.rejects(recognizeFormula({ apiKey: 'test', dataUrl: image, fetchImpl: async () => new Response('secret from upstream', { status }) }), expected);
  }
});

test('a cancelled operation passes its cancellation signal to the API request', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(recognizeFormula({ apiKey: 'test', dataUrl: image, signal: controller.signal, fetchImpl: async (_url, options) => { options.signal.throwIfAborted(); } }), error => error.name === 'AbortError');
});
