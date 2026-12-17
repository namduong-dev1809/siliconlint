// Screenshots of the local site for the video, through headless Chrome's DevTools protocol (Node 22 WebSocket, no deps).
// Usage: node submission/video/shoot.mjs  (site must be served on :8326). Output: submission/video/frames/<name>.png
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = 'http://localhost:8326/';
const OUT = new URL('./frames/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

// name, hash route, JS to run after load, scrollY
const SHOTS = [
  ['01-overview', '#/', '', 0],
  ['02-check', '#/check', '', 0],
  ['03-check-findings', '#/check', "document.querySelector('#findings').scrollIntoView()", 0],
  ['04-check-map', '#/check', "document.querySelector('#map').scrollIntoView({block:'center'})", 0],
  ['05-autofix', '#/check', "document.getElementById('fix').click(); document.getElementById('fixout').scrollIntoView()", 0],
  ['06-llm', '#/llm', '', 0],
  ['07-llm-rows', '#/llm', "document.querySelectorAll('h2')[2].scrollIntoView()", 0],
  ['08-repos', '#/repos', '', 0],
  ['09-repos-table', '#/repos', "document.querySelector('table').scrollIntoView()", 0],
  ['10-method-precision', '#/method', "[...document.querySelectorAll('h2')].find(h=>h.textContent==='Precision').scrollIntoView()", 0],
  ['11-method-rules', '#/method', "[...document.querySelectorAll('h2')].find(h=>h.textContent==='Rules').scrollIntoView()", 0],
];

const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=9333', '--window-size=1920,1080',
  '--force-device-scale-factor=1', '--hide-scrollbars', `--user-data-dir=/tmp/claude-1000/s/883265340515/scratchpad/chrome`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50 && !targets; i++) { await sleep(200); targets = await fetch('http://127.0.0.1:9333/json').then(r => r.json()).catch(() => null); }
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });

await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await send('Network.setCacheDisabled', { cacheDisabled: true });
for (const [name, hash, js] of SHOTS) {
  await send('Page.navigate', { url: BASE + '?v=' + Date.now() + hash });
  await sleep(1500);
  if (js) { const r = await send('Runtime.evaluate', { expression: js }); if (r.result?.exceptionDetails) console.error(name, r.result.exceptionDetails.text); await sleep(500); }
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}${name}.png`, Buffer.from(shot.result.data, 'base64'));
  console.log('shot', name);
}
ws.close(); chrome.kill();
