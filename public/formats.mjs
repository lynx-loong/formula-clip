export const outputFormats = ['inline', 'display', 'raw', 'boxed'];

export function stripMathDelimiters(value) {
  let result = value.trim();
  for (let i = 0; i < 4; i++) {
    if (result.startsWith('$$') && result.endsWith('$$')) result = result.slice(2, -2).trim();
    else if (result.startsWith('$') && result.endsWith('$') && result.length > 1) result = result.slice(1, -1).trim();
    else if ((result.startsWith('\\[') && result.endsWith('\\]')) || (result.startsWith('\\(') && result.endsWith('\\)'))) result = result.slice(2, -2).trim();
    else break;
  }
  return result;
}

function outerBoxContents(value) {
  if (!value.startsWith('\\boxed{')) return null;
  let depth = 1;
  for (let i = 7; i < value.length; i++) {
    if (value[i] === '\\') { i++; continue; }
    if (value[i] === '{') depth++;
    if (value[i] === '}') depth--;
    if (depth === 0) return i === value.length - 1 ? value.slice(7, -1) : null;
  }
  return null;
}

export function formulaBody(latex, format = 'inline') {
  if (!latex) return '';
  return format === 'boxed' && outerBoxContents(latex) === null ? `\\boxed{${latex}}` : latex;
}

export function formatLatex(latex, format = 'inline') {
  if (!latex) return '';
  if (format === 'display') return `$$\n${latex}\n$$`;
  if (format === 'raw') return latex;
  return `$${formulaBody(latex, format)}$`;
}

export function editedLatex(value, format = 'inline') {
  const body = stripMathDelimiters(value);
  return format === 'boxed' ? outerBoxContents(body) ?? body : body;
}
