// v3: record only the LIVE moments (real input -> real output) of the site, one clip per narration part.
// Xvfb 2560x1344 + Chrome --kiosk (CSS viewport 1600x840 @1.6) + ffmpeg x11grab 30 fps; input goes through the DevTools protocol.
// Usage (site served on :8766, voice.py + prep.mjs run first): node submission/video/record3.mjs [part ...]
// Output: rec/live-N.mp4 and rec/live-N.json = {lag, length, moves:[{t,x,y}], clicks:[{t,x,y,name}], marks:{name:{t,rect:[x,y,w,h]}}}  (px of the 2560x1344 clip)
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const REC = new URL('./rec/', import.meta.url).pathname;
const BASE = 'http://localhost:8766/';
const W = 2560, H = 1344, CW = 1600, DSF = W / CW, DISPLAY = ':98', PORT = 9234, TAIL = 0.6;
const KIOSK = '/tmp/claude-1000/s/373429925655/scratchpad/frontier-kiosk';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const xvfb = spawn('Xvfb', [DISPLAY, '-screen', '0', `${W}x${H}x24`, '-nolisten', 'tcp'], { stdio: 'ignore' });
await sleep(800);
const chrome = spawn('google-chrome', ['--ozone-platform=x11', '--kiosk', '--hide-scrollbars', `--window-size=${CW},${H / DSF}`, '--window-position=0,0', `--force-device-scale-factor=${DSF}`,
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${KIOSK}`, '--no-first-run', '--no-default-browser-check', '--disable-infobars', '--hide-crash-restore-bubble',
  '--password-store=basic', '--disable-features=Translate', 'about:blank'], { stdio: 'ignore', env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'WAYLAND_DISPLAY')), DISPLAY } });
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
// Recording-only cosmetics: no scrollbars, no explanatory paragraph under the verdict (keeps all three finding cards in frame), tall body so the scroll offset survives clearing.
const CSS = '::-webkit-scrollbar{display:none}html{scrollbar-width:none}#verdict p.small{display:none}.toolbar{flex-wrap:nowrap}#ex{max-width:380px}#exsrc{display:none}body{min-height:2600px}';

let t0 = 0, words = [], moves = [], clicks = [], marks = [], mouse = [CW * 0.8, 40];
const now = () => (Date.now() - t0) / 1000;
const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const word = (w, k = 0) => { const h = words.filter(x => norm(x.w) === norm(w)); if (!h[k]) throw new Error(`word "${w}" #${k} not in narration`); return h[k].t; };
const at = async (w, k = 0, lead = 0.4) => { const d = (word(w, k) - lead) * 1000 - (Date.now() - t0); if (d > 0) await sleep(d); };
const rectOf = async el => { const r = await js(`(()=>{const e=${el};if(!e)return null;const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]})()`); if (!r) throw new Error(`no element: ${el}`); return r; };
const S = r => r.map(v => Math.round(v * DSF));
const mark = async (name, el) => { marks.push({ name, t: now(), rect: S(await rectOf(el)) }); };
// Rect of source line n in the editor textarea.
const lineEl = n => `({getBoundingClientRect(){const t=document.getElementById('code'),b=t.getBoundingClientRect(),c=getComputedStyle(t),lh=parseFloat(c.lineHeight),pt=parseFloat(c.paddingTop);return {x:b.x,y:b.y+pt+(${n}-1)*lh,width:b.width,height:lh}}})`;
const moveTo = async (x, y, ms = 500) => {
  const [x0, y0] = mouse, steps = Math.max(8, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    const p = i / steps, e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
    const cx = x0 + (x - x0) * e, cy = y0 + (y - y0) * e;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
    moves.push({ t: now(), x: Math.round(cx * DSF), y: Math.round(cy * DSF) });
    await sleep(ms / steps);
  }
  mouse = [x, y];
};
const click = async (name, el) => {
  const r = await rectOf(el), x = r[0] + r[2] / 2, y = r[1] + r[3] / 2;
  await moveTo(x, y);
  await sleep(120);
  clicks.push({ t: now(), x: Math.round(x * DSF), y: Math.round(y * DSF), name });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(90);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};
const jump = async (el, top = 80) => { await js(`window.scrollTo(0, ${el}.getBoundingClientRect().top + scrollY - ${top})`); await sleep(150); };
const open = async hash => { await send('Page.navigate', { url: `${BASE}?v=${Date.now()}${hash}` }); await sleep(2000); await js(`(()=>{const s=document.createElement('style');s.textContent=${JSON.stringify(CSS)};document.head.append(s)})()`); await sleep(200); };
const $ = s => `document.querySelector(${JSON.stringify(s)})`;
const card = i => `document.querySelectorAll('.finding')[${i}]`;
const lineBtn = (c, n) => `[...${card(c)}.querySelectorAll('button.line')].find(b=>b.textContent==='${n}')`;
const blank = () => js(`(()=>{for(const i of ['verdict','findings','map'])document.getElementById(i).innerHTML='';const n=document.getElementById('code').value.split('\\n').length;document.getElementById('gutter').innerHTML=Array.from({length:n},(_,i)=>i+1).join('\\n')})()`);

const SCENES = {
  // 1: the hook. Code on screen, then the real Check run flags the pins named in the narration.
  1: {
    setup: async () => { await open('#/check'); await jump($('.toolbar'), 72); await blank(); },
    run: async () => {
      await mark('editor', $('.editor'));
      for (const n of [13, 14, 16, 20, 22]) await mark(`line${n}`, lineEl(n));
      await at('zero', 0, 0.2); // first 5 s: result must be on screen
      await click('check-run', $('#run'));
      await sleep(250);
      for (let i = 0; i < 3; i++) await mark(`card${i}`, card(i));
      await mark('verdict', $('#verdict'));
      await at('34', 0, 1.3); await click('line13', lineBtn(1, 13)); await sleep(150); await mark('sel13', lineEl(13));
      await at('26', 0, 1.1); await click('line20', lineBtn(0, 20)); await sleep(150); await mark('sel20', lineEl(20));
    },
  },
  // 2: the chips named in the narration. Switching the chip select re-runs the real check.
  2: {
    setup: async () => { await open('#/check'); await jump($('.toolbar'), 72); },
    run: async () => {
      await mark('chip', $('#chip')); await mark('verdict', $('#verdict')); await mark('editor', $('.editor')); await mark('card0', card(0));
      const pick = async (v, name) => { await js(`(()=>{const s=${$('#chip')};s.value='${v}';s.dispatchEvent(new Event('change'))})()`); await sleep(200); clicks.push({ t: now(), x: 0, y: 0, name }); await mark(name, $('#verdict')); };
      await at('S3', 0, 0.3); await pick('esp32s3', 'chip-s3');
      await at('C3', 0, 0.3); await pick('esp32c3', 'chip-c3');
    },
  },
  // 3: findings. Page already checked; each finding's line link is clicked as the narration names it.
  3: {
    setup: async () => { await open('#/check'); await jump($('.toolbar'), 72); },
    run: async () => {
      for (let i = 0; i < 3; i++) await mark(`card${i}`, card(i));
      await mark('trace0', `${card(0)}.querySelector('.trace')`);
      await mark('src0', `${card(0)}.querySelector('p.small')`);
      await mark('editor', $('.editor'));
      for (const n of [13, 14, 20, 22]) await mark(`line${n}`, lineEl(n));
      await at('ADC2', 0, 1.2); await click('line20', lineBtn(0, 20));
      await at('relay', 0, 1.2); await click('line13', lineBtn(1, 13));
      await at('boot', 0, 1.2); await click('line14', lineBtn(2, 14));
    },
  },
  // 4: Auto-fix, then Apply and the re-check. Instant scroll jumps are hard cuts, not pans.
  4: {
    setup: async () => { await open('#/check'); await jump($('.toolbar'), 72); },
    run: async () => {
      await mark('fixbtn', $('#fix')); await mark('editor0', $('.editor')); await mark('card0', card(0));
      await sleep(1350); await click('fix', $('#fix'));
      await sleep(300); await js(`document.getElementById('findings').style.display='none'`); await jump($('#fixout'), 76); await sleep(200);
      await mark('fixcard', `${$('#fixout')}.firstElementChild`);
      const n = await js(`document.querySelectorAll('#fixout .add').length`);
      for (let i = 0; i < n; i++) { await mark(`del${i}`, `document.querySelectorAll('#fixout .del')[${i}]`); await mark(`add${i}`, `document.querySelectorAll('#fixout .add')[${i}]`); }
      await mark('fixhead', `${$('#fixout')}.querySelector('h3')`);
      await mark('fixnote', `${$('#fixout')}.querySelector('p.small')`);
      await at('whether', 0, 1.6); await click('apply', $('#apply'));
      await sleep(500); await jump($('.toolbar'), 72); await sleep(150);
      await mark('verdict', $('#verdict'));
      await mark('editor', $('.editor'));
    },
  },
};

const want = process.argv.slice(2).map(Number);
for (const [n, scene] of Object.entries(SCENES)) {
  if (want.length && !want.includes(+n)) continue;
  words = JSON.parse(readFileSync(`${REC}words-${n}.json`, 'utf8'));
  const length = words.at(-1).t + words.at(-1).d + TAIL;
  await scene.setup();
  await moveTo(CW * 0.8, 40, 50);
  moves = []; clicks = []; marks = [];
  ff = spawn('ffmpeg', ['-hide_banner', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-video_size', `${W}x${H}`, '-framerate', '30',
    '-i', DISPLAY, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', `${REC}live-${n}.mp4`], { stdio: ['pipe', 'ignore', 'pipe'] });
  let log = '';
  ff.stderr.on('data', d => { log += d; });
  let start;
  for (let i = 0; i < 100 && !start; i++) { await sleep(20); start = +(log.match(/start: (\d+\.\d+)/) || [])[1]; }
  if (!start) throw new Error(`scene ${n}: ffmpeg did not start\n${log}`);
  t0 = Date.now();
  const lag = t0 / 1000 - start;
  await scene.run();
  const left = length * 1000 - (Date.now() - t0);
  if (left > 0) await sleep(left);
  ff.stdin.end('q');
  await new Promise(r => ff.on('close', r));
  const sh = e => ({ ...e, t: +(e.t + lag).toFixed(3) });
  const out = { lag: +lag.toFixed(3), length: +(length + lag).toFixed(3), moves: moves.map(sh), clicks: clicks.map(sh), marks: Object.fromEntries(marks.map(m => [m.name, sh(m)])) };
  writeFileSync(`${REC}live-${n}.json`, JSON.stringify(out));
  console.log(`scene ${n}: ${length.toFixed(1)}s, lag ${lag.toFixed(2)}s, ${marks.length} marks, ${clicks.length} clicks`);
}
ws.close();
stop();
process.exit(0);
