// Record the live site, one clip per narration part, with actions timed to the narration's word timings.
// Xvfb 2560x1440 + Chrome --kiosk + ffmpeg x11grab 30 fps. Mouse and keys go through the DevTools protocol.
// Usage (site served on :8326, voice.py run first): node submission/video/record.mjs [part ...]
// Output: submission/video/rec/scene-N.mp4 and events-N.json
//   events: {t (s in the clip), type: focus|click|move|reset, x, y, rect: [x, y, w, h] in screen px}
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const REC = new URL('./rec/', import.meta.url).pathname;
const BASE = 'http://localhost:8326/';
const W = 2560, H = 1440, DSF = 1.5, DISPLAY = ':98', PORT = 9335, TAIL = 0.6;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const xvfb = spawn('Xvfb', [DISPLAY, '-screen', '0', `${W}x${H}x24`, '-nolisten', 'tcp'], { stdio: 'ignore' });
await sleep(800);
const chrome = spawn('google-chrome', ['--ozone-platform=x11', '--kiosk', '--hide-scrollbars', `--window-size=${Math.round(W / DSF)},${Math.round(H / DSF)}`, '--window-position=0,0', `--force-device-scale-factor=${DSF}`,
  `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/claude-1000/s/883265340515/scratchpad/kiosk', '--no-first-run',
  '--no-default-browser-check', '--disable-infobars', '--hide-crash-restore-bubble', '--password-store=basic',
  '--disable-features=Translate', 'about:blank'], { stdio: 'ignore', env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'WAYLAND_DISPLAY')), DISPLAY } });
let ff = null;
const stop = () => { ff?.kill(); chrome.kill(); xvfb.kill(); };
process.on('exit', stop);

let targets;
for (let i = 0; i < 50 && !targets; i++) { await sleep(200); targets = await fetch(`http://127.0.0.1:${PORT}/json`).then(r => r.json()).catch(() => null); }
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(`${expr}: ${r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text}`);
  return r.result?.result?.value;
};
await send('Page.addScriptToEvaluateOnNewDocument', { source: "addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='::-webkit-scrollbar{display:none}html{scrollbar-width:none}';document.head.append(s)})" });

// ---- per-scene state ----
let t0 = 0, words = [], events = [], mouse = [W / 2 / DSF, H / 2 / DSF];
const now = () => (Date.now() - t0) / 1000;
const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const word = (w, k = 0) => {
  const hits = words.filter(x => norm(x.w) === norm(w));
  if (!hits[k]) throw new Error(`word "${w}" #${k} not in narration`);
  return hits[k].t;
};
// Wait until `lead` seconds before the narration says `w`.
const at = async (w, k = 0, lead = 0.4) => { const d = (word(w, k) - lead) * 1000 - (Date.now() - t0); if (d > 0) await sleep(d); };
// Screen rect of the element an expression returns, in screen px.
const rectOf = async el => {
  const r = await js(`(()=>{const e=${el};if(!e)return null;const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]})()`);
  if (!r) throw new Error(`no element: ${el}`);
  return r;
};
const toScreen = r => r.map(v => Math.round(v * DSF));
const focus = async (el, pad = 16) => { const r = await rectOf(el); events.push({ t: now(), type: 'focus', rect: toScreen([r[0] - pad, r[1] - pad, r[2] + 2 * pad, r[3] + 2 * pad]) }); };
const reset = () => events.push({ t: now(), type: 'reset' });
const moveTo = async (x, y, ms = 450) => {
  const [x0, y0] = mouse, steps = Math.max(8, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    const p = i / steps, e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
    const cx = x0 + (x - x0) * e, cy = y0 + (y - y0) * e;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
    events.push({ t: now(), type: 'move', x: Math.round(cx * DSF), y: Math.round(cy * DSF) });
    await sleep(ms / steps);
  }
  mouse = [x, y];
};
const click = async (el, { focusAfter = true } = {}) => {
  await js(`${el}.scrollIntoView({block:'nearest',behavior:'smooth'})`); await sleep(350);
  const r = await rectOf(el), x = r[0] + r[2] / 2, y = r[1] + r[3] / 2;
  if (focusAfter) events.push({ t: now(), type: 'focus', rect: toScreen([r[0] - 120, r[1] - 60, r[2] + 240, r[3] + 120]) });
  await moveTo(x, y);
  await sleep(120);
  events.push({ t: now(), type: 'click', x: Math.round(x * DSF), y: Math.round(y * DSF) });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(90);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};
const scrollTo = async (el, block = 'start', ms = 900) => { await js(`${el}.scrollIntoView({block:'${block}',behavior:'smooth'})`); await sleep(ms); };
const open = async hash => { await send('Page.navigate', { url: `${BASE}?v=${Date.now()}${hash}` }); await sleep(1800); };

const $ = s => `document.querySelector(${JSON.stringify(s)})`;
const withText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find(e=>e.textContent.includes(${JSON.stringify(text)}))`;
const card = text => withText('.finding', text);

// ---- scenes: setup (not recorded), then actions timed to words ----
const SCENES = {
  1: {
    setup: async () => { await open('#/check'); },
    run: async () => {
      await focus($('.checker'), 10);
      await at('34');
      await click(`${card('GPIO34')}.querySelector('button.line')`);
      await sleep(500); await focus($('.editor'), 10);
      await sleep(1600); await focus(card('GPIO34'));
      await at('26');
      await click(`${card('GPIO26')}.querySelector('button.line')`);
      await sleep(500); await focus($('.editor'), 10);
      await sleep(1600); await focus(card('GPIO26'));
      await at('compiler'); reset();
      await at('datasheet', 0, 0.9); await scrollTo($('#map'), 'center', 700); await focus($('#map'));
    },
  },
  2: {
    setup: async () => { await open('#/'); },
    run: async () => {
      await focus($('.hero h1'), 30);
      await at('paste', 0, 0.9);
      await click(withText('a.btn', 'Check a sketch'));
      await sleep(900); await focus($('.editor'));
      await at('fourteen', 0, 1.2);
      await click($('#run'));
      await sleep(300); await focus($('#verdict'), 24);
    },
  },
  3: {
    setup: async () => { await open('#/check'); await js(`${$('#findings')}.scrollIntoView()`); await js('scrollBy(0,-150)'); await sleep(300); },
    run: async () => {
      await focus(card('GPIO26'));
      await at('trace'); await focus(`${card('GPIO26')}.querySelector('.trace')`, 30);
      await at('cites'); await focus(`${card('GPIO26')}.querySelector('p.small')`, 30);
      await at('ADC2'); await focus(card('GPIO26'));
      await at('relay'); await scrollTo(card('GPIO34'), 'center', 600); await focus(card('GPIO34'));
      await at('boot'); await scrollTo(card('GPIO12'), 'center', 600); await focus(card('GPIO12'));
    },
  },
  4: {
    setup: async () => { await open('#/check'); },
    run: async () => {
      await at('autofix', 0, 0.9);
      await click($('#fix'));
      await sleep(400); await scrollTo($('#fixout'), 'center', 800); await focus($('#fixout pre') + '||' + $('#fixout'));
      await at('rewrites'); await focus($('#fixout'));
      await at('rewire', 0, 1.2);
      await click($('#apply'));
      await sleep(500); await scrollTo($('#verdict'), 'center', 700); await focus($('#verdict'), 24);
    },
  },
  5: {
    setup: async () => { await open('#/llm'); },
    run: async () => {
      await focus($('h1'), 24);
      await at('scratch', 0, 0.6); await scrollTo($('table'), 'center', 700); await focus(withText('tr', 'Write from scratch'), 10);
      await at('add', 0, 0.3); await focus(withText('tr', 'Add Wi-Fi'), 10);
      await at('compiles'); reset();
      await at('fixed', 0, 0.3); await focus(`${withText('tr', 'Add Wi-Fi')}.lastElementChild`, 40);
    },
  },
  6: {
    setup: async () => { await open('#/repos'); },
    run: async () => {
      await focus($('h1'), 24);
      await at('tuned', 0, 0.3); await focus($('.lede'), 20);
      await at('flash', 0, 1.0); await scrollTo(withText('tr', 'AFS-pt/PROMETHEUS-1'), 'center', 900); await focus(withText('tr', 'AFS-pt/PROMETHEUS-1'), 10);
      await at('I2C', 0, 0.8); await scrollTo(withText('tr', 'DanielMorera23/P5'), 'center', 900); await focus(withText('tr', 'DanielMorera23/P5'), 10);
      await at('outputs', 0, 0.8); await scrollTo(withText('tr', 'SqrtMz'), 'center', 900); await focus(withText('tr', 'SqrtMz'), 10);
    },
  },
  7: {
    setup: async () => { await open('#/method'); await js(`${withText('h2', 'Precision')}.scrollIntoView()`); await sleep(300); },
    run: async () => {
      await focus(`${withText('h2', 'Precision')}.nextElementSibling.nextElementSibling`, 20);
      await at('causes', 0, 0.3); await focus(`${withText('h2', 'Precision')}.nextElementSibling.nextElementSibling.nextElementSibling`, 20);
      await at('source', 0, 0.9); await scrollTo(withText('h2', 'Rules'), 'start', 900); reset();
      await at('commandline', 0, 0.9); await scrollTo(withText('h2', 'Known limits'), 'start', 900);
    },
  },
  8: {
    setup: async () => { await open('#/'); },
    run: async () => { await focus($('.hero'), 20); await at('code', 0, 0.2); await focus($('.hero h1'), 30); },
  },
};

const want = process.argv.slice(2).map(Number);
for (const [n, scene] of Object.entries(SCENES)) {
  if (want.length && !want.includes(+n)) continue;
  words = JSON.parse(readFileSync(`${REC}words-${n}.json`, 'utf8'));
  const length = words.at(-1).t + words.at(-1).d + TAIL;
  events = [];
  await scene.setup();
  await moveTo(W / 2 / DSF + 200, H / 2 / DSF + 150, 50);
  events = [];
  ff = spawn('ffmpeg', ['-hide_banner', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-video_size', `${W}x${H}`, '-framerate', '30',
    '-i', DISPLAY, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', `${REC}scene-${n}.mp4`],
  { stdio: ['pipe', 'ignore', 'pipe'] });
  let log = '';
  ff.stderr.on('data', d => { log += d; });
  // The clip starts at the first captured frame; ffmpeg reports its wallclock time as the input's "start".
  let start;
  for (let i = 0; i < 100 && !start; i++) { await sleep(20); start = +(log.match(/start: (\d+\.\d+)/) || [])[1]; }
  if (!start) throw new Error(`scene ${n}: ffmpeg did not start\n${log}`);
  t0 = Date.now();
  const lag = t0 / 1000 - start; // seconds of video before t0
  await scene.run();
  const left = length * 1000 - (Date.now() - t0);
  if (left > 0) await sleep(left);
  ff.stdin.end('q');
  await new Promise(r => ff.on('close', r));
  const out = events.map(e => ({ ...e, t: +(e.t + lag).toFixed(3) }));
  writeFileSync(`${REC}events-${n}.json`, JSON.stringify({ lag: +lag.toFixed(3), length: +(length + lag).toFixed(3), events: out }));
  console.log(`scene ${n}: ${length.toFixed(1)}s voice, lag ${lag.toFixed(2)}s, ${events.length} events`);
}
ws.close();
stop();
process.exit(0);
