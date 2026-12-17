import { sanitize } from './source.js';

// Deterministic pin remapping: for each pin with a critical/warning finding, pick a free GPIO
// that satisfies every role the pin plays, then re-lint to prove the fix.

const DRIVES = new Set(['out', 'pwm', 'io', 'dac']);

// A pin is "clean" if no rule could fire on it for any role.
function cleanPins(chip, wifi) {
  return chip.gpios.filter(p =>
    !chip.flash.includes(p) && !chip.psram.includes(p) && !(p in chip.strapping) &&
    p !== chip.uart0.tx && p !== chip.uart0.rx && !chip.usbJtag.includes(p) &&
    !(wifi && chip.adc2WifiConflict && chip.adc2.includes(p)));
}

export function suggest(findings, uses, features, chip) {
  const wifi = features.wifi.length > 0;
  const used = new Set(uses.filter(u => Number.isInteger(u.resolved)).map(u => u.resolved));
  // a pin whose only problem is PIN_CONFLICT is not moved: moving every use keeps the conflict
  const bad = new Set(findings.filter(f => f.severity !== 'info' && f.rule !== 'PIN_CONFLICT').map(f => f.pin));
  const taken = new Set([...used].filter(p => !bad.has(p)));
  // default I2C/SPI pins last: Wire.begin() / SPI.begin() with no arguments use them without naming them
  const busDefault = new Set(['SDA', 'SCL', 'SS', 'MOSI', 'MISO', 'SCK'].map(k => chip.aliases[k]));
  const pool = cleanPins(chip, wifi).sort((a, b) => busDefault.has(a) - busDefault.has(b));
  const moves = [];
  for (const pin of [...bad].sort((a, b) => a - b)) {
    const roles = new Set(uses.filter(u => u.resolved === pin).map(u => u.role));
    const ok = p => !taken.has(p) &&
      (![...roles].some(r => DRIVES.has(r) || r === 'in_pullup' || r === 'in_pulldown') || !chip.inputOnly.includes(p)) &&
      (!roles.has('adc') || chip.adc1.includes(p) || (!wifi && chip.adc2.includes(p))) &&
      (!roles.has('dac') || chip.dac.includes(p)) &&
      (!roles.has('touch') || chip.touch.includes(p));
    const to = pool.find(ok);
    if (to === undefined) { moves.push({ from: pin, to: null, roles: [...roles] }); continue; }
    taken.add(to);
    moves.push({ from: pin, to, roles: [...roles] });
  }
  return moves;
}

// Rewrite the definition sites of each moved pin. Only literal definitions are rewritten
// (`#define X 34`, `const int X = 34;`, or a literal call argument); returns new file texts and a diff list.
export function applyMoves(files, uses, moves) {
  const edits = new Map(files.map(f => [f.path, f.text.split('\n')]));
  // comments and strings blanked, same line/column layout: matches are only taken at code positions
  const clean = new Map(files.map(f => [f.path, sanitize(f.text).split('\n')]));
  const starts = new Map(files.map(f => [f.path, f.text.split('\n').reduce((a, l) => (a.push(a[a.length - 1] + l.length + 1), a), [0])]));
  const changes = [];
  const sites = new Map();
  for (const m of moves) {
    if (m.to === null) continue;
    for (const u of uses.filter(u => u.resolved === m.from)) {
      // a definition line rewrites its first code match; a literal call argument rewrites the first match after the call start
      const def = u.trace.length ? { ...u.trace[u.trace.length - 1], col: 0 } : { file: u.file, line: u.line, expr: u.expr, col: u.at - starts.get(u.file)[u.line - 1] };
      if (/^\s*(GPIO_NUM_)?\d+\s*$/.test(def.expr) && edits.has(def.file)) sites.set(`${def.file}:${def.line}:${def.col}`, { ...def, m });
    }
  }
  // right to left within a line, so earlier columns stay valid after a rewrite changes the length
  for (const def of [...sites.values()].sort((a, b) => b.col - a.col)) {
    const { m } = def;
    const lines = edits.get(def.file), cl = clean.get(def.file);
    const before = lines[def.line - 1];
    const re = new RegExp(`(GPIO_NUM_)?\\b${m.from}\\b`, 'g');
    re.lastIndex = Math.max(0, def.col);
    const hit = re.exec(cl[def.line - 1]);
    if (!hit) continue;
    const after = before.slice(0, hit.index) + (hit[1] || '') + m.to + before.slice(hit.index + hit[0].length);
    lines[def.line - 1] = after;
    cl[def.line - 1] = cl[def.line - 1].slice(0, hit.index) + (hit[1] || '') + m.to + cl[def.line - 1].slice(hit.index + hit[0].length);
    const prev = changes.find(c => c.file === def.file && c.line === def.line);
    if (prev) prev.after = after; else changes.push({ file: def.file, line: def.line, before, after, from: m.from, to: m.to });
  }
  return { files: files.map(f => ({ path: f.path, text: edits.get(f.path).join('\n') })), changes };
}
