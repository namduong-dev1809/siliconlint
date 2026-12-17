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
  const bad = new Set(findings.filter(f => f.severity !== 'info').map(f => f.pin));
  const taken = new Set([...used].filter(p => !bad.has(p)));
  const pool = cleanPins(chip, wifi);
  const moves = [];
  for (const pin of [...bad].sort((a, b) => a - b)) {
    const roles = new Set(uses.filter(u => u.resolved === pin).map(u => u.role));
    const ok = p => !taken.has(p) &&
      (![...roles].some(r => DRIVES.has(r) || r === 'in_pullup' || r === 'in_pulldown') || !chip.inputOnly.includes(p)) &&
      (!roles.has('adc') || chip.adc1.includes(p) || (!wifi && chip.adc2.includes(p))) &&
      (!roles.has('dac') || chip.dac.includes(p)) &&
      (!roles.has('touch') || chip.touch.includes(p));
    // PIN_CONFLICT: keep one job on the old pin only if the pin itself is otherwise fine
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
  const changes = [];
  for (const m of moves) {
    if (m.to === null) continue;
    const sites = new Map();
    for (const u of uses.filter(u => u.resolved === m.from)) {
      const def = u.trace.length ? u.trace[u.trace.length - 1] : { file: u.file, line: u.line, expr: u.expr };
      if (/^\s*(GPIO_NUM_)?\d+\s*$/.test(def.expr) && edits.has(def.file)) sites.set(`${def.file}:${def.line}`, def);
    }
    for (const def of sites.values()) {
      const lines = edits.get(def.file);
      const before = lines[def.line - 1];
      const re = new RegExp(`(GPIO_NUM_)?\\b${m.from}\\b`);
      const after = before.replace(re, (_, g) => `${g || ''}${m.to}`);
      if (after !== before) {
        lines[def.line - 1] = after;
        changes.push({ file: def.file, line: def.line, before, after, from: m.from, to: m.to });
      }
    }
  }
  return { files: files.map(f => ({ path: f.path, text: edits.get(f.path).join('\n') })), changes };
}
