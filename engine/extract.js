// Turn C/C++ source files into resolved pin uses.
// 1. collect integer constants (#define, const/constexpr, single-assignment globals, enums)
// 2. find calls / constructors / struct fields that take a GPIO
// 3. resolve each pin expression to a number, keeping the trace of names it went through
import { sanitize, lineIndex, splitArgs, evaluate } from './source.js';

const INT_TYPE = '(?:unsigned\\s+|signed\\s+)?(?:int|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|byte|short|long|gpio_num_t|size_t|auto|pin_size_t|uint)';

// Arduino / ESP-IDF calls whose argument at `arg` is a GPIO, and the role it plays.
// role: out (must drive), in (read), io (bidirectional), adc, dac, touch, pwm (drive), gpio (neutral).
const PIN_CALLS = { __proto__: null,
  pinMode: [{ arg: 0, role: 'mode', modeArg: 1 }],
  digitalWrite: [{ arg: 0, role: 'out' }],
  digitalRead: [{ arg: 0, role: 'in' }],
  analogRead: [{ arg: 0, role: 'adc' }],
  analogReadMilliVolts: [{ arg: 0, role: 'adc' }],
  analogReadRaw: [{ arg: 0, role: 'adc' }],
  adcAttachPin: [{ arg: 0, role: 'adc' }],
  analogWrite: [{ arg: 0, role: 'pwm' }],
  ledcAttachPin: [{ arg: 0, role: 'pwm' }],
  ledcAttach: [{ arg: 0, role: 'pwm' }],
  ledcAttachChannel: [{ arg: 0, role: 'pwm' }],
  tone: [{ arg: 0, role: 'pwm' }],
  dacWrite: [{ arg: 0, role: 'dac' }],
  touchRead: [{ arg: 0, role: 'touch' }],
  touchAttachInterrupt: [{ arg: 0, role: 'touch' }],
  pulseIn: [{ arg: 0, role: 'in' }],
  shiftOut: [{ arg: 0, role: 'out' }, { arg: 1, role: 'out' }],
  shiftIn: [{ arg: 0, role: 'in' }, { arg: 1, role: 'out' }],
  gpio_set_level: [{ arg: 0, role: 'out' }],
  gpio_get_level: [{ arg: 0, role: 'in' }],
  gpio_set_direction: [{ arg: 0, role: 'mode', modeArg: 1 }],
  gpio_set_pull_mode: [{ arg: 0, role: 'mode', modeArg: 1 }],
  gpio_pullup_en: [{ arg: 0, role: 'in_pullup' }],
  gpio_pulldown_en: [{ arg: 0, role: 'in_pulldown' }],
  gpio_isr_handler_add: [{ arg: 0, role: 'in' }],
  gpio_reset_pin: [{ arg: 0, role: 'gpio' }],
  rtc_gpio_init: [{ arg: 0, role: 'gpio' }],
  uart_set_pin: [{ arg: 1, role: 'out', bus: 'uart' }, { arg: 2, role: 'in', bus: 'uart' }, { arg: 3, role: 'out', bus: 'uart' }, { arg: 4, role: 'in', bus: 'uart' }],
};

// Constructors / declarations `Type name(args...)` with a pin argument.
const PIN_CTORS = { __proto__: null,
  DHT: [{ arg: 0, role: 'io' }],
  DHTesp: [],
  OneWire: [{ arg: 0, role: 'io' }],
  Adafruit_NeoPixel: [{ arg: 1, role: 'out' }],
  Bounce: [],
  Button: [{ arg: 0, role: 'in' }],
  OneButton: [{ arg: 0, role: 'in' }],
  NewPing: [{ arg: 0, role: 'out' }, { arg: 1, role: 'in' }],
  AccelStepper: [{ arg: 1, role: 'out' }, { arg: 2, role: 'out' }],
  LiquidCrystal: 'allOut',
  Encoder: [{ arg: 0, role: 'in' }, { arg: 1, role: 'in' }],
  ESP32Encoder: [],
  HX711: [],
  TM1637Display: [{ arg: 0, role: 'out' }, { arg: 1, role: 'io' }],
  MFRC522: [{ arg: 0, role: 'out' }, { arg: 1, role: 'out' }],
  IRrecv: [{ arg: 0, role: 'in' }],
  IRsend: [{ arg: 0, role: 'out' }],
};

// Struct fields whose value is a GPIO (ESP-IDF configs, designated initializers or member assignment).
const PIN_FIELDS = { __proto__: null,
  gpio_num: 'out', sda_io_num: 'io', scl_io_num: 'io', mosi_io_num: 'out', miso_io_num: 'in',
  sclk_io_num: 'out', spics_io_num: 'out', quadwp_io_num: 'out', quadhd_io_num: 'out',
  tx_io_num: 'out', rx_io_num: 'in', bck_io_num: 'out', ws_io_num: 'out', data_out_num: 'out', data_in_num: 'in',
  mclk: 'out', bclk: 'out', ws: 'out', dout: 'out', din: 'in',
};

const MODE_ROLES = { __proto__: null,
  OUTPUT: 'out', OUTPUT_OPEN_DRAIN: 'out', INPUT: 'in', INPUT_PULLUP: 'in_pullup', INPUT_PULLDOWN: 'in_pulldown',
  ANALOG: 'adc', OPEN_DRAIN: 'out',
  GPIO_MODE_OUTPUT: 'out', GPIO_MODE_OUTPUT_OD: 'out', GPIO_MODE_INPUT_OUTPUT: 'out', GPIO_MODE_INPUT_OUTPUT_OD: 'out',
  GPIO_MODE_INPUT: 'in', GPIO_MODE_DISABLE: 'gpio',
  GPIO_PULLUP_ONLY: 'in_pullup', GPIO_PULLUP_PULLDOWN: 'in_pullup', GPIO_PULLDOWN_ONLY: 'in_pulldown', GPIO_FLOATING: 'in',
};

function collectConstants(files) {
  // name → list of {expr, file, line}; more than one distinct expr = ambiguous (e.g. #ifdef board variants)
  const defs = new Map();
  const add = (name, expr, file, line) => {
    expr = expr.trim();
    if (!expr) return;
    if (!defs.has(name)) defs.set(name, []);
    defs.get(name).push({ expr, file, line });
  };
  const assignCounts = new Map();
  for (const f of files) {
    const s = f.clean, ln = f.line;
    // #define NAME value (object-like only), with line continuations
    for (const m of s.matchAll(/^[ \t]*#[ \t]*define[ \t]+([A-Za-z_]\w*)(?![\w(])[ \t]*((?:[^\n\\]|\\\n)*)/gm)) {
      add(m[1], m[2].replace(/\\\n/g, ' '), f.path, ln(m.index));
    }
    // const / constexpr / static declarations: `const int A = 4, B = 5;`
    const declRe = new RegExp(`(?:\\b(?:static|const|constexpr|volatile|inline)\\s+)*\\b${INT_TYPE}\\s+(?:const\\s+)?([A-Za-z_]\\w*\\s*=[^;{}]{1,2000});`, 'g');
    for (const m of s.matchAll(declRe)) {
      if (/\bfor\s*\(\s*$/.test(s.slice(Math.max(0, m.index - 30), m.index))) continue; // loop variable
      for (const part of m[1].split(/,(?![^(]*\))/)) {
        const pm = part.match(/^\s*([A-Za-z_]\w*)\s*=\s*(.+)$/s);
        if (pm) add(pm[1], pm[2], f.path, ln(m.index));
      }
    }
    // enums: enum [class] [Name] [: type] { A = 4, B, C = A + 2 }
    for (const m of s.matchAll(/\benum\b(?:\s+class)?(?:\s+\w+)?(?:\s*:\s*\w+)?\s*\{/g)) {
      const [items] = splitArgs(s, m.index + m[0].length, '}');
      if (!items) continue;
      let prev = null, k = 0;
      for (const it of items) {
        const em = it.match(/^([A-Za-z_]\w*)\s*(?:=\s*(.+))?$/s);
        if (!em) break;
        const expr = em[2] !== undefined ? em[2] : prev === null ? '0' : `(${prev}) + 1`;
        add(em[1], expr, f.path, ln(m.index));
        prev = em[1]; k++;
      }
    }
    // count plain assignments `NAME = ...` (not ==, <=, >=, !=) to reject reassigned variables
    for (const m of s.matchAll(/(^|[^\w.>])([A-Za-z_]\w*)\s*(?:(?:<<|>>|[-+*/%|&^])?=(?!=)|\+\+|--)/g)) {
      assignCounts.set(m[2], (assignCounts.get(m[2]) || 0) + 1);
    }
    for (const m of s.matchAll(/(?:\+\+|--)\s*([A-Za-z_]\w*)/g)) assignCounts.set(m[1], (assignCounts.get(m[1]) || 0) + 1);
  }
  return { defs, assignCounts };
}

function makeResolver(defs, assignCounts, aliases) {
  const cache = new Map();
  function resolve(name, depth = 0) {
    if (cache.has(name)) return cache.get(name);
    let result = null;
    const gm = name.match(/^GPIO_NUM_(\d+)$/) || name.match(/^(?:gpio_num_t::)?GPIO_NUM_(\d+)$/);
    const list = defs.get(name);
    if (gm) result = { value: +gm[1], trace: [] };
    else if (list && depth < 12) {
      const exprs = [...new Set(list.map(d => d.expr))];
      // reject ambiguous names and variables assigned more than once (the declaration counts once)
      if (exprs.length === 1 && (assignCounts.get(name) || 0) <= list.length) {
        cache.set(name, null); // cycle guard
        const trace = [];
        const v = evaluate(exprs[0], n => {
          const r = resolve(n, depth + 1);
          if (!r) return null;
          trace.push(...r.trace);
          return r.value;
        });
        if (v !== null) result = { value: v, trace: [{ name, expr: exprs[0], file: list[0].file, line: list[0].line }, ...trace] };
      }
    } else if (name in aliases) result = { value: aliases[name], trace: [{ name, expr: String(aliases[name]), file: '(Arduino core alias)', line: 0 }] };
    cache.set(name, result);
    return result;
  }
  return expr => {
    const trace = [];
    const value = evaluate(expr, n => { const r = resolve(n); if (!r) return null; trace.push(...r.trace); return r.value; });
    return value === null ? null : { value, trace };
  };
}

// Feature evidence used by cross-cutting rules.
function detectFeatures(files) {
  const feats = { wifi: [], serial0: [] };
  for (const f of files) {
    const s = f.clean;
    for (const m of s.matchAll(/\bWiFi\s*\.\s*(begin|softAP|beginSmartConfig|mode)\s*\(([^)]*)\)|\besp_wifi_start\s*\(|\besp_now_init\s*\(|\bWiFiManager\b|\bWiFiMulti\b|\besp_wifi_init\s*\(/g)) {
      if (m[1] === 'mode' && /WIFI_OFF|WIFI_MODE_NULL/.test(m[2] || '')) continue;
      feats.wifi.push({ file: f.path, line: f.line(m.index), text: m[0].slice(0, 40) });
    }
    for (const m of s.matchAll(/(?<![\w.])Serial\s*\.\s*begin\s*\(/g)) feats.serial0.push({ file: f.path, line: f.line(m.index) });
  }
  return feats;
}

function findCalls(f, ctx) {
  const { resolveExpr, uses, objects } = ctx;
  const s = f.clean;
  const push = (expr, role, how, off, extra = {}, depth = 0) => {
    if (!expr) return;
    expr = expr.trim();
    // array element NAME[i], or the variable of a range-for over a const array
    const am = expr.match(/^([A-Za-z_]\w*)\s*\[([^\]]*)\]$/);
    const arr = ctx.arrays.get(am ? am[1] : forAlias(f, off, expr));
    if (arr) {
      const idx = am && /^\s*\d+\s*$/.test(am[2]) ? +am[2] : null;
      for (const el of idx === null ? arr.items : arr.items.slice(idx, idx + 1)) pushResolved(el, role, `${how} (${arr.name}[])`, off, extra, [{ name: `${arr.name}[]`, expr: `{${arr.items.join(', ')}}`, file: arr.file, line: arr.line }]);
      return;
    }
    if (/^[A-Za-z_]\w*$/.test(expr)) { // a parameter shadows a constant of the same name
      const fn = enclosingFn(f, off);
      const k = fn ? fn.params.indexOf(expr) : -1;
      if (k >= 0 && depth < 3) { ctx.paramUses.push({ fn: fn.name, def: `${f.path}:${fn.start}`, index: k, role, how, extra, depth }); return; }
    }
    pushResolved(expr, role, how, off, extra, []);
  };
  const pushResolved = (expr, role, how, off, extra, pre) => {
    const r = resolveExpr(expr);
    // no ESP32-family part has a GPIO above 48; a bigger number is a frequency or index, not a pin
    const ok = r && r.value >= 0 && r.value <= 63;
    uses.push({ expr, role, how, file: f.path, line: f.line(off), at: off, resolved: ok ? r.value : null, trace: ok ? [...r.trace, ...pre] : [], ...extra });
  };
  f.push = push;
  // free functions
  for (const m of s.matchAll(/(?<![\w.>:])([A-Za-z_]\w*)\s*\(/g)) {
    const specs = PIN_CALLS[m[1]];
    if (!specs) {
      if (m[1] === 'attachInterrupt') {
        const [args] = splitArgs(s, m.index + m[0].length);
        if (args && args[0]) push(args[0].replace(/^\s*digitalPinToInterrupt\s*\(([\s\S]*)\)\s*$/, '$1'), 'in', 'attachInterrupt', m.index);
      }
      continue;
    }
    const [args] = splitArgs(s, m.index + m[0].length);
    if (!args) continue;
    for (const sp of specs) {
      if (args[sp.arg] === undefined || /^(-1|UART_PIN_NO_CHANGE|GPIO_NUM_NC)$/.test(args[sp.arg])) continue;
      let role = sp.role;
      if (role === 'mode') role = MODE_ROLES[(args[sp.modeArg] || '').trim()] || 'gpio';
      // randomSeed(analogRead(x)) reads a floating pin on purpose, as noise
      const seed = role === 'adc' && /randomSeed\s*\([^;]*$/.test(s.slice(Math.max(0, m.index - 60), m.index));
      push(args[sp.arg], role, m[1], m.index, seed ? { seed: true } : {});
    }
  }
  // method calls on known bus objects
  for (const m of s.matchAll(/(?<![\w])([A-Za-z_]\w*)\s*(?:\.|->)\s*(begin|setPins|attach|setPin|addLeds)\s*(<|\()/g)) {
    const [obj, method, br] = [m[1], m[2], m[3]];
    const kind = objects.get(obj) || (/^Wire\d?$/.test(obj) ? 'i2c' : /^(SPI|hspi|vspi|fspi)$/i.test(obj) ? 'spi' : /^Serial[0-2]$/.test(obj) ? 'uart' : obj === 'FastLED' ? 'fastled' : null);
    if (!kind) continue;
    if (br === '<') {
      if (kind !== 'fastled' || method !== 'addLeds') continue;
      const [targs] = splitArgs(s, m.index + m[0].length, '>');
      if (!targs) continue;
      // addLeds<CHIPSET, DATA_PIN[, CLOCK_PIN], ORDER>: numeric template args after the chipset are pins
      targs.slice(1).forEach(a => { if (resolveExpr(a)) push(a, 'out', 'FastLED.addLeds', m.index); });
      continue;
    }
    const [args] = splitArgs(s, m.index + m[0].length);
    if (!args) continue;
    if (kind === 'i2c' && (method === 'begin' || method === 'setPins') && args.length >= 2) {
      push(args[0], 'io', `${obj}.${method} SDA`, m.index, { bus: 'i2c' });
      push(args[1], 'io', `${obj}.${method} SCL`, m.index, { bus: 'i2c' });
    } else if (kind === 'spi' && method === 'begin' && args.length >= 3) {
      // SS/CS is a plain output that drivers toggle with digitalWrite, so it is not counted as a bus line
      ['out', 'in', 'out', 'out'].forEach((role, k) => args[k] !== undefined && args[k] !== '-1' && push(args[k], role, `${obj}.begin ${['SCK', 'MISO', 'MOSI', 'SS'][k]}`, m.index, k < 3 ? { bus: 'spi' } : {}));
    } else if (kind === 'uart' && method === 'begin' && args.length >= 4) {
      push(args[2], 'in', `${obj}.begin RX`, m.index, { bus: 'uart' });
      push(args[3], 'out', `${obj}.begin TX`, m.index, { bus: 'uart' });
    } else if (kind === 'uart' && method === 'setPins' && args.length >= 2) {
      push(args[0], 'in', `${obj}.setPins RX`, m.index, { bus: 'uart' });
      push(args[1], 'out', `${obj}.setPins TX`, m.index, { bus: 'uart' });
    } else if (kind === 'servo' && method === 'attach' && args.length >= 1) {
      push(args[0], 'pwm', `${obj}.attach`, m.index);
    }
  }
  // constructors: `Type name(args)` or `Type name = Type(args)`
  const ctorRe = new RegExp(`\\b(${Object.keys(PIN_CTORS).join('|')})\\s+([A-Za-z_]\\w*)\\s*(?:\\(|\\{|=\\s*\\1\\s*\\()`, 'g');
  for (const m of s.matchAll(ctorRe)) {
    const close = m[0].endsWith('{') ? '}' : ')';
    const [args] = splitArgs(s, m.index + m[0].length, close);
    if (!args) continue;
    const specs = PIN_CTORS[m[1]];
    const list = specs === 'allOut' ? args.map((_, k) => ({ arg: k, role: 'out' })) : specs;
    for (const sp of list) if (args[sp.arg] !== undefined) push(args[sp.arg], sp.role, `${m[1]} ${m[2]}(…)`, m.index);
  }
  // struct fields: `.sda_io_num = X` or `cfg.sda_io_num = X;`
  const fieldRe = new RegExp(`(?:^|[\\s{,.])\\.?\\b(${Object.keys(PIN_FIELDS).join('|')})\\s*=\\s*([^,;}\\n]+)`, 'g');
  for (const m of s.matchAll(fieldRe)) {
    const before = s.slice(Math.max(0, m.index - 1), m.index + m[0].indexOf(m[1]));
    if (!/\.\s*$/.test(before)) continue; // only member fields
    if (/^(-1|GPIO_NUM_NC|I2S_PIN_NO_CHANGE|UART_PIN_NO_CHANGE)$/.test(m[2].trim())) continue;
    const bus = /^(sda|scl)_/.test(m[1]) ? 'i2c' : /^(mosi|miso|sclk|quadwp|quadhd)_/.test(m[1]) ? 'spi' : /^(tx|rx)_/.test(m[1]) ? 'uart' : m[1] === 'gpio_num' || /^spics_/.test(m[1]) ? undefined : 'i2s';
    push(m[2].trim(), PIN_FIELDS[m[1]], `.${m[1]}`, m.index, bus ? { bus } : {});
  }
  // gpio_config_t: .pin_bit_mask = (1ULL << A) | (1ULL << B), with .mode / .pull_up_en in the same initializer
  for (const m of s.matchAll(/\.?\bpin_bit_mask\s*=\s*([^;}]+?)\s*(?=[,;}]\s*(?:\.|\n|}|;|$|\w))/g)) {
    const window = s.slice(Math.max(0, m.index - 300), m.index + 400);
    const mode = (window.match(/\.?\bmode\s*=\s*(GPIO_MODE_\w+)/) || [])[1];
    const pullUp = /pull_up_en\s*=\s*(GPIO_PULLUP_ENABLE|1|true)\b/.test(window);
    const role = pullUp && MODE_ROLES[mode] === 'in' ? 'in_pullup' : MODE_ROLES[mode] || 'gpio';
    for (const bit of m[1].split('|')) {
      const bm = bit.match(/\(?\s*(?:1ULL|1ull|BIT64|BIT|1UL|1U|\(uint64_t\)\s*1|1)\s*(?:<<\s*)?\(?\s*([^()|]+?)\s*\)?\s*\)?\s*$/);
      if (bm) push(bm[1], role, 'gpio_config pin_bit_mask', m.index);
    }
  }
  // ESP-IDF legacy ADC2 by channel
  for (const m of s.matchAll(/\badc2_(?:get_raw|config_channel_atten)\s*\(\s*\(?\s*(?:adc2_channel_t\s*\)\s*)?ADC2_CHANNEL_(\d+)/g)) {
    uses.push({ expr: `ADC2_CHANNEL_${m[1]}`, role: 'adc', how: 'adc2_get_raw', file: f.path, line: f.line(m.index), resolved: null, adc2Channel: +m[1], trace: [] });
  }
}


const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'sizeof', 'else', 'do', 'defined']);

// Function definitions with their parameter names and body span.
function collectFunctions(f) {
  const s = f.clean, fns = [];
  for (const m of s.matchAll(/(?<![\w.])([A-Za-z_]\w*)\s*\(([^()]*)\)\s*(?:const\s*)?(?:override\s*)?\{/g)) {
    if (KEYWORDS.has(m[1])) continue;
    const open = m.index + m[0].length;
    const [, end] = splitArgs(s, open, '}');
    const params = m[2].split(',').map(p => (p.replace(/=.*$/s, '').match(/([A-Za-z_]\w*)\s*(?:\[\s*\])?\s*$/) || [])[1] || '');
    fns.push({ name: m[1], params, start: m.index, open, end });
  }
  return fns;
}
const enclosingFn = (f, off) => f.fns.filter(fn => off > fn.open && off < fn.end).sort((a, b) => b.open - a.open)[0] || null;

// Range-for loops `for (auto p : PINS)`: variable → array name inside the loop span.
function collectForAliases(f) {
  const out = [];
  for (const m of f.clean.matchAll(/\bfor\s*\(\s*(?:const\s+)?[\w:]+\s*&?\s*([A-Za-z_]\w*)\s*:\s*([A-Za-z_]\w*)\s*\)/g)) {
    const after = m.index + m[0].length, brace = /^\s*\{/.exec(f.clean.slice(after));
    const end = brace ? splitArgs(f.clean, after + brace[0].length, '}')[1] : f.clean.indexOf(';', after);
    out.push({ v: m[1], arr: m[2], start: m.index, end: end < 0 ? f.clean.length : end });
  }
  return out;
}
const forAlias = (f, off, name) => (f.forAliases.find(a => a.v === name && off > a.start && off < a.end) || {}).arr;

// const integer arrays: `const uint8_t PINS[] = {32, 33, LED};` (skipped if any element is ever assigned)
function collectArrays(files) {
  const arrays = new Map(), dup = new Set();
  const re = new RegExp(`\\b${INT_TYPE}\\s+(?:const\\s+)?([A-Za-z_]\\w*)\\s*(?:\\[[^\\]]*\\]\\s*)+=\\s*\\{([^{}]*)\\}`, 'g');
  for (const f of files) {
    for (const m of f.clean.matchAll(re)) {
      if (arrays.has(m[1])) dup.add(m[1]);
      arrays.set(m[1], { name: m[1], items: m[2].split(',').map(x => x.trim()).filter(Boolean), file: f.path, line: f.line(m.index) });
    }
    for (const m of f.clean.matchAll(/\b([A-Za-z_]\w*)\s*\[[^\]]*\]\s*=(?!=)/g)) if (!/\{/.test(f.clean.slice(m.index, m.index + m[0].length + 3))) dup.add(m[1]);
  }
  for (const d of dup) arrays.delete(d);
  return arrays;
}

// A pin passed into a helper function: resolve it at each call site (up to 3 levels deep).
function expandParams(files, ctx) {
  const done = new Set(), defCount = new Map();
  for (const f of files) for (const fn of f.fns) defCount.set(fn.name, (defCount.get(fn.name) || 0) + 1);
  for (let round = 0; round < 4 && ctx.paramUses.length; round++) {
    const pending = ctx.paramUses.splice(0);
    for (const pu of pending) {
      // a name defined twice (begin() of two classes) cannot be matched to its call sites by name
      if (defCount.get(pu.fn) !== 1) continue;
      for (const f of files) {
        // `obj.fn(` / `p->fn(` call a method of some object, maybe another class's: skip
        for (const m of f.clean.matchAll(new RegExp(`(?<![\\w.>:])${pu.fn}\\s*\\(`, 'g'))) {
          if (`${f.path}:${m.index}` === pu.def) continue;
          const [args, end] = splitArgs(f.clean, m.index + m[0].length);
          if (!args || /^\s*(const\s*)?\{/.test(f.clean.slice(end, end + 12))) continue; // a definition, not a call
          const key = `${pu.fn}|${pu.index}|${pu.how}|${f.path}:${m.index}`;
          if (done.has(key) || args[pu.index] === undefined) continue;
          done.add(key);
          f.push(args[pu.index], pu.role, `${pu.how} in ${pu.fn}()`, m.index, pu.extra, pu.depth + 1);
        }
      }
    }
  }
}

// Known object declarations so `myServo.attach(5)` and `TwoWire I2Cone = TwoWire(0)` are recognised.
function collectObjects(files) {
  const objects = new Map();
  for (const f of files) {
    for (const m of f.clean.matchAll(/\b(Servo|ESP32PWM|TwoWire|SPIClass|HardwareSerial)\s*\*?\s*([A-Za-z_]\w*)\s*[;({=]/g)) {
      objects.set(m[2], { Servo: 'servo', ESP32PWM: 'servo', TwoWire: 'i2c', SPIClass: 'spi', HardwareSerial: 'uart' }[m[1]]);
    }
  }
  return objects;
}

/**
 * @param {{path:string,text:string}[]} files
 * @param {object} chip  entry of CHIPS (for Arduino aliases like A0, SDA)
 */
export function extract(files, chip) {
  const prepared = files.map(f => {
    const clean = sanitize(f.text);
    return { path: f.path, text: f.text, clean, line: lineIndex(f.text) };
  });
  const { defs, assignCounts } = collectConstants(prepared);
  const resolveExpr = makeResolver(defs, assignCounts, chip ? chip.aliases : {});
  for (const f of prepared) { f.fns = collectFunctions(f); f.forAliases = collectForAliases(f); }
  const ctx = { resolveExpr, uses: [], objects: collectObjects(prepared), arrays: collectArrays(prepared), paramUses: [] };
  const uses = ctx.uses;
  for (const f of prepared) findCalls(f, ctx);
  expandParams(prepared, ctx);
  if (chip) for (const u of uses) if (u.adc2Channel !== undefined) u.resolved = chip.adc2Channels[u.adc2Channel] ?? null;
  return { uses, features: detectFeatures(prepared), constants: defs.size };
}
