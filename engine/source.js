// Lexical helpers: blank out comments and literal contents (keeping offsets and newlines),
// split call arguments, and evaluate small constant expressions.

// Replace comments with spaces and the inside of string/char literals with spaces.
// Offsets and line numbers of everything else stay unchanged.
export function sanitize(text) {
  const out = text.split('');
  let i = 0;
  const n = text.length;
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  while (i < n) {
    const c = text[i], d = text[i + 1];
    if (c === '/' && d === '/') {
      let j = i;
      while (j < n && text[j] !== '\n') j++;
      blank(i, j); i = j;
    } else if (c === '/' && d === '*') {
      let j = text.indexOf('*/', i + 2);
      j = j < 0 ? n : j + 2;
      blank(i, j); i = j;
    } else if (c === 'R' && d === '"' && !/\w/.test(text[i - 1] || '')) {
      // C++ raw string R"delim( ... )delim"
      const open = text.indexOf('(', i + 2);
      const delim = text.slice(i + 2, open);
      const close = text.indexOf(')' + delim + '"', open);
      const j = close < 0 ? n : close + delim.length + 2;
      blank(i + 1, j); i = j;
    } else if (c === "'" && /[0-9a-fA-F]/.test(d || '') && /(^|[^\w])\d\w*$/.test(text.slice(Math.max(0, i - 40), i))) {
      i++; // C++14 digit separator 1'000
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      blank(i + 1, Math.min(j, n)); i = j + 1;
    } else i++;
  }
  return out.join('');
}

// Line number (1-based) for each offset, via a precomputed index.
export function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return off => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= off) lo = m; else hi = m - 1; }
    return lo + 1;
  };
}

// Given text and the offset just after an opening bracket, return [args, endOffset]:
// the arguments split on top-level commas, or [null, offset] if a ';' appears first (not a call).
export function splitArgs(text, start, close = ')') {
  const stack = [close];
  const args = [];
  let last = start;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === '(') stack.push(')');
    else if (c === '[') stack.push(']');
    else if (c === '{') stack.push('}');
    else if (c === stack[stack.length - 1]) {
      stack.pop();
      if (!stack.length) {
        args.push(text.slice(last, i).trim());
        return [args.length === 1 && args[0] === '' ? [] : args, i + 1];
      }
    } else if (c === ',' && stack.length === 1) { args.push(text.slice(last, i).trim()); last = i + 1; }
    else if (c === ';' && close !== '}') return [null, i];
  }
  return [null, text.length];
}

// Evaluate an integer constant expression. `lookup(name)` returns a number or null.
// Supports literals (dec/hex/bin/oct, U/L suffixes), names, casts like (gpio_num_t), unary -,~,
// binary + - * / % << >> & | ^, and parentheses. Returns null when anything is unknown.
export function evaluate(expr, lookup) {
  const toks = expr.match(/0[xX][0-9a-fA-F]+[uUlL]*|0[bB][01]+[uUlL]*|\d+[uUlL]*|[A-Za-z_]\w*(?:::\w+)*|<<|>>|[-+*/%&|^~()]/g);
  if (!toks || toks.join('').replace(/\s/g, '').length !== expr.replace(/\s/g, '').length) return null;
  let p = 0;
  const peek = () => toks[p];
  const num = t => {
    const s = t.replace(/[uUlL]+$/, '');
    if (/^0[xX]/.test(s)) return parseInt(s, 16);
    if (/^0[bB]/.test(s)) return parseInt(s.slice(2), 2);
    if (/^0\d+$/.test(s)) return parseInt(s, 8);
    return parseInt(s, 10);
  };
  const CASTS = /^(gpio_num_t|int|unsigned|uint8_t|uint16_t|uint32_t|uint64_t|int8_t|int16_t|int32_t|byte|long|short|size_t)$/;
  function primary() {
    const t = toks[p++];
    if (t === undefined) throw 0;
    if (t === '(') {
      if (CASTS.test(peek() || '') && toks[p + 1] === ')') { p += 2; return unary(); }
      const v = binary(0);
      if (toks[p++] !== ')') throw 0;
      return v;
    }
    if (/^\d/.test(t)) return num(t);
    if (/^[A-Za-z_]/.test(t)) {
      if (toks[p] === '(') {
        // function-style cast or static_cast-like wrappers: gpio_num_t(5), uint8_t(5)
        if (CASTS.test(t)) { p++; const v = binary(0); if (toks[p++] !== ')') throw 0; return v; }
        throw 0;
      }
      const v = lookup(t);
      if (v === null || v === undefined) throw 0;
      return v;
    }
    throw 0;
  }
  function unary() {
    const t = peek();
    if (t === '-') { p++; return -unary(); }
    if (t === '+') { p++; return unary(); }
    if (t === '~') { p++; return ~unary(); }
    return primary();
  }
  const PREC = { '*': 5, '/': 5, '%': 5, '+': 4, '-': 4, '<<': 3, '>>': 3, '&': 2, '^': 1, '|': 0 };
  function binary(min) {
    let left = unary();
    for (;;) {
      const op = peek();
      if (!(op in PREC) || PREC[op] < min) return left;
      p++;
      const right = binary(PREC[op] + 1);
      // BigInt for shifts so 1ULL << 40 stays exact.
      if (op === '<<') left = Number(BigInt(left) << BigInt(right));
      else if (op === '>>') left = Number(BigInt(left) >> BigInt(right));
      else if (op === '|') left = Number(BigInt(left) | BigInt(right));
      else if (op === '&') left = Number(BigInt(left) & BigInt(right));
      else if (op === '^') left = Number(BigInt(left) ^ BigInt(right));
      else left = { '*': left * right, '/': Math.trunc(left / right), '%': left % right, '+': left + right, '-': left - right }[op];
    }
  }
  try {
    const v = binary(0);
    return p === toks.length && Number.isFinite(v) ? v : null;
  } catch { return null; }
}
