import test from 'node:test';
import assert from 'node:assert/strict';
import { editedLatex, formatLatex, formulaBody } from '../public/formats.mjs';

test('boxed output preserves fractions and aligned equations in a single math wrapper', () => {
  const raw = '\\begin{aligned}x &= \\frac{a}{b} \\\\ y &= c^2\\end{aligned}';
  assert.equal(formatLatex(raw, 'boxed'), '$\\boxed{' + raw + '}$');
  assert.equal(formulaBody(raw, 'boxed'), '\\boxed{' + raw + '}');
  assert.equal(formatLatex(raw, 'display'), '$$\n' + raw + '\n$$');
  assert.equal(formatLatex(raw, 'raw'), raw);
  assert.equal(formatLatex('', 'boxed'), '');
});

test('editing a boxed formula and switching format never accumulates generated boxes', () => {
  const edited = editedLatex('$\\boxed{\\frac{a+1}{b} + \\text{set \\{x\\}}}$', 'boxed');
  assert.equal(edited, '\\frac{a+1}{b} + \\text{set \\{x\\}}');
  assert.equal(formatLatex(edited, 'boxed'), '$\\boxed{' + edited + '}$');
  assert.equal(formatLatex(edited, 'inline'), '$' + edited + '$');
  assert.equal(formatLatex('\\boxed{x}', 'boxed'), '$\\boxed{x}$');
  assert.equal(formatLatex('\\boxed{x} + y', 'boxed'), '$\\boxed{\\boxed{x} + y}$');
  assert.equal(editedLatex('$\\boxed{x', 'boxed'), '$\\boxed{x');
});
