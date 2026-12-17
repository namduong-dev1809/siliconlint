import { lint, autofix, CHIPS, RULES } from '../engine/lint.js';
import { SOURCES } from '../engine/chips.js';
import { chipMap } from './chipmap.js';

const view = document.getElementById('view');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const load = async name => { try { const r = await fetch(`data/${name}.json`); return r.ok ? r.json() : null; } catch { return null; } };
const data = { audit: load('audit'), bench: load('bench'), examples: load('examples'), labels: load('labels') };

const DEMO = {
  id: 'demo', title: 'Demo: Wi-Fi plant monitor (written for this page)', chip: 'esp32', source: 'Hand-written demo with three common mistakes',
  code: `#include <WiFi.h>
#include <DHT.h>

#define SOIL_SENSOR   26   // capacitive soil moisture, analog
#define PUMP_RELAY    34   // relay module for the pump
#define DHT_PIN       4
const int STATUS_LED = 12;

DHT dht(DHT_PIN, DHT22);

void setup() {
  Serial.begin(115200);
  pinMode(PUMP_RELAY, OUTPUT);
  pinMode(STATUS_LED, OUTPUT);
  dht.begin();
  WiFi.begin("my-network", "my-password");
}

void loop() {
  int soil = analogRead(SOIL_SENSOR);
  float t = dht.readTemperature();
  digitalWrite(PUMP_RELAY, soil > 2500 ? HIGH : LOW);
  digitalWrite(STATUS_LED, WiFi.status() == WL_CONNECTED);
  Serial.printf("soil=%d t=%.1f\\n", soil, t);
  delay(30000);
}
`,
};

// ---------- overview ----------
async function overview() {
  const [audit, bench] = await Promise.all([data.audit, data.bench]);
  const b = bench && bench.summary;
  const a = audit && audit.summary;
  view.innerHTML = `
  <section class="hero">
    <div>
      <div class="kicker">ESP32 · ESP32-S3 · ESP32-C3</div>
      <h1>Code that compiles is not code that boots.</h1>
      <p class="lede">SiliconLint reads ESP32 firmware, follows every <code>#define</code> and <code>const</code> to the real GPIO number,
      and checks it against the chip's datasheet: flash pins, input-only pins, ADC2 under Wi-Fi, boot straps, USB pins.
      Then it moves the bad pins and re-checks the fix. It runs entirely in your browser.</p>
      <p><a class="btn" href="#/check">Check a sketch</a> <a class="btn ghost" href="#/llm">See the LLM benchmark</a></p>
    </div>
    <div class="card">${chipMap(CHIPS.esp32, lint({ files: [{ path: 'demo.ino', text: DEMO.code }], chip: 'esp32' }))}
      <p class="small muted">The demo sketch on the Check page: soil sensor on an ADC2 pin while Wi-Fi is on, relay on an input-only pin, LED on a boot strap.</p></div>
  </section>
  <div class="stats">
    ${b ? (w => `<div class="stat crit"><b>${w.withCritical}/${w.sketches}</b><span>times an LLM kept a pin that Wi-Fi breaks when asked to add Wi-Fi to working code</span></div>
    <div class="stat"><b>${w.repairedClean}/${w.repairAttempts}</b><span>fixed after one round with SiliconLint's findings</span></div>`)(b.byKind.find(k => k.kind === 'add-wifi')) : ''}
    ${a ? `<div class="stat"><b>${a.audited}</b><span>public GitHub ESP32 projects audited</span></div>
    <div class="stat crit"><b>${a.reposWithCritical}</b><span>projects with at least one critical finding</span></div>` : ''}
    ${audit && audit.precision ? `<div class="stat"><b>${audit.precision.heldout.reposWithRealBug}/${audit.precision.heldout.flaggedRepos}</b><span>flagged projects in the held-out sample had a real pin bug (hand-checked)</span></div>` : ''}
  </div>
  <div class="grid3">
    <div class="card"><h3>1 · Resolve</h3><p>Follows <code>#define</code>, <code>const</code>, <code>constexpr</code>, enums, PlatformIO <code>-D</code> flags and Arduino aliases (<code>A0</code>, <code>SDA</code>) to a GPIO number, and refuses to guess when a name has two values.</p></div>
    <div class="card"><h3>2 · Check</h3><p>${Object.keys(RULES).length} named rules from Espressif datasheets and ESP-IDF docs, per chip. Each finding says what breaks, in plain words, and cites its source.</p></div>
    <div class="card"><h3>3 · Repair &amp; prove</h3><p>Picks free pins that satisfy every role (ADC1 for analog under Wi-Fi, output-capable for relays), rewrites the definitions, and re-runs the checker on the result.</p></div>
  </div>
  <h2>Why this matters now</h2>
  <p class="lede">More firmware is written by LLMs every month. The code looks right and compiles, but a compiler knows nothing about which pins are wired to flash or shared with the radio.
  These bugs show up later as a board that will not boot, or a sensor that reads garbage only when Wi-Fi is on.
  SiliconLint is the check that sits between the generated code and the hardware.</p>`;
}

// ---------- checker ----------
let current = { code: DEMO.code, chip: 'esp32', last: null };

async function checker(id) {
  const examples = [DEMO, ...((await data.examples) || [])];
  const ex = examples.find(e => e.id === id);
  if (ex) current = { code: ex.code, chip: ex.chip, last: null };
  view.innerHTML = `
  <h1 style="font-size:2rem">Check your ESP32 code</h1>
  <p class="muted">Paste an Arduino / PlatformIO / ESP-IDF source file. Nothing leaves your browser.</p>
  <div class="toolbar">
    <label>Example <select id="ex">${examples.map(e => `<option value="${esc(e.id)}" ${ex && ex.id === e.id ? 'selected' : ''}>${esc(e.title)}</option>`).join('')}</select></label>
    <label>Chip <select id="chip">${Object.entries(CHIPS).map(([k, c]) => `<option value="${k}" ${k === current.chip ? 'selected' : ''}>${c.name}</option>`).join('')}</select></label>
    <button class="btn" id="run">Check</button>
    <button class="btn ghost" id="fix">Auto-fix pins</button>
    <button class="btn ghost" id="prompt" title="The same repair prompt the LLM benchmark uses">Copy AI fix prompt</button>
  </div>
  <p class="small muted" id="exsrc">${ex ? esc(ex.source || '') : ''}</p>
  <div class="checker">
    <div>
      <div class="editor"><div class="gutter" id="gutter"></div><textarea class="code" id="code" spellcheck="false" aria-label="Source code"></textarea></div>
      <div id="fixout"></div>
    </div>
    <div><div id="verdict"></div><div id="findings"></div><div id="map" class="mapbox"></div></div>
  </div>`;
  const ta = document.getElementById('code');
  ta.value = current.code;
  const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; ta.style.width = '100%'; ta.style.width = Math.max(ta.parentElement.clientWidth - 48, ta.scrollWidth) + 'px'; };
  ta.addEventListener('input', () => { current.code = ta.value; fit(); gutter(); });
  document.getElementById('ex').onchange = e => { location.hash = `#/check/${e.target.value}`; };
  document.getElementById('chip').onchange = e => { current.chip = e.target.value; check(); };
  document.getElementById('run').onclick = check;
  document.getElementById('fix').onclick = fix;
  document.getElementById('prompt').onclick = copyPrompt;
  fit();
  check();
}

function gutter(r = current.last) {
  const n = current.code.split('\n').length;
  const hits = new Map();
  if (r) for (const f of r.findings) for (const o of f.occurrences) if (f.severity !== 'info' && (!hits.has(o.line) || f.severity === 'critical')) hits.set(o.line, f.severity);
  document.getElementById('gutter').innerHTML = Array.from({ length: n }, (_, i) => hits.has(i + 1) ? `<span class="hit-${hits.get(i + 1)}">${i + 1}</span>` : i + 1).join('\n');
}

function renderFinding(f) {
  const o = f.occurrences[0];
  const trace = o.trace && o.trace.length ? `<div class="trace">${esc(o.expr)} → ${o.trace.map(t => `${esc(t.name)} = ${esc(t.expr)}${t.line ? ` (line ${t.line})` : ''}`).join(' → ')} → GPIO${f.pin}</div>` : '';
  const lines = [...new Set(f.occurrences.map(x => x.line))];
  return `<div class="finding ${f.severity}"><span class="pill ${f.severity}">${f.severity}</span> <code>${f.rule}</code>
    <h4>GPIO${f.pin}: ${esc(f.title)}</h4><p>${esc(f.impact)}</p><p class="muted">${esc(f.detail)}</p>${trace}
    <p class="small">Line ${lines.map(l => `<button class="line" data-line="${l}">${l}</button>`).join(', ')} · via <code>${esc(o.how)}</code> · source: ${esc(f.source)}</p></div>`;
}

function check() {
  const r = lint({ files: [{ path: 'sketch.ino', text: current.code }], chip: current.chip });
  current.last = r;
  const crit = r.findings.filter(f => f.severity === 'critical').length;
  const warn = r.findings.filter(f => f.severity === 'warning').length;
  const v = document.getElementById('verdict');
  v.innerHTML = crit ? `<div class="verdict bad">${crit} critical, ${warn} warning · this sketch will misbehave on ${CHIPS[current.chip].name}</div>`
    : warn ? `<div class="verdict meh">No critical issue · ${warn} warning${warn > 1 ? 's' : ''} that depend on your circuit</div>`
    : `<div class="verdict good">No pin issue found · ${r.stats.resolved} of ${r.stats.pinUses} pin uses resolved</div>`;
  v.innerHTML += `<p class="small muted">${r.stats.pinUses} pin uses found, ${r.stats.resolved} resolved to a GPIO number. Unresolved uses (runtime values, class-method parameters) are skipped, never guessed.</p>${r.stats.skippedFiles.length ? `<p class="small muted">File over 256 KB skipped.</p>` : ''}`;
  document.getElementById('map').innerHTML = chipMap(CHIPS[current.chip], r);
  document.getElementById('findings').innerHTML = r.findings.map(renderFinding).join('') || '';
  document.getElementById('fixout').innerHTML = '';
  document.querySelectorAll('button.line').forEach(b => b.onclick = () => jump(+b.dataset.line));
  gutter(r);
}

function jump(line) {
  const ta = document.getElementById('code');
  const lines = ta.value.split('\n');
  if (line > lines.length) return; // code edited since the last check
  const start = lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
  ta.focus();
  ta.setSelectionRange(start, start + lines[line - 1].length);
  const g = document.getElementById('gutter');
  g.children; // keep layout
  ta.parentElement.scrollTop = (line - 3) * parseFloat(getComputedStyle(ta).lineHeight);
}

// Same wording as bench/run.mjs repairPrompt, so the benchmark's repair rate describes this prompt.
async function copyPrompt(e) {
  const bad = (current.last ? current.last.findings : []).filter(f => f.severity !== 'info');
  const btn = e.currentTarget;
  if (!bad.length) { btn.textContent = 'Nothing to fix'; return; }
  const text = `You wrote this Arduino sketch for the ${CHIPS[current.chip].name}:\n\`\`\`cpp\n${current.code}\n\`\`\`\nA static checker that knows the chip's datasheet reported these pin problems:\n${bad.map(f => `- [${f.severity}] ${f.title}: GPIO${f.pin}. ${f.detail} ${f.impact}`).join('\n')}\nFix the pin assignments (and anything that depends on them). Keep the same functionality.\nReturn exactly one \`\`\`cpp code block containing the whole corrected sketch, and nothing else.`;
  try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied: paste into your AI'; }
  catch { document.getElementById('fixout').innerHTML = `<div class="card" style="margin-top:1rem"><b>Copy this prompt into your AI assistant:</b><textarea class="code" readonly style="width:100%;height:12rem">${esc(text)}</textarea></div>`; }
}

function fix() {
  const r = autofix({ files: [{ path: 'sketch.ino', text: current.code }], chip: current.chip });
  const out = document.getElementById('fixout');
  if (!r.changes.length) {
    out.innerHTML = `<div class="card" style="margin-top:1rem"><b>Nothing to rewrite automatically.</b> <span class="muted">Auto-fix edits literal pin definitions only; ${r.moves.filter(m => m.to === null).length ? 'no free pin satisfies every role of some pins.' : 'the flagged pins come from expressions it will not rewrite.'}</span></div>`;
    return;
  }
  const left = r.after.findings.filter(f => f.severity !== 'info').length;
  out.innerHTML = `<div class="card" style="margin-top:1rem">
    <h3>${r.verified ? 'Fix verified' : 'Partial fix'}: ${r.moves.filter(m => m.to !== null).map(m => `GPIO${m.from} → GPIO${m.to}`).join(', ')}</h3>
    <div class="diff">${r.changes.map(c => `<div class="muted">line ${c.line}</div><div class="del">- ${esc(c.before.trim())}</div><div class="add">+ ${esc(c.after.trim())}</div>`).join('')}</div>
    <p class="small">Re-checked after the rewrite: ${left ? `${left} issue(s) remain (see list)` : 'no critical or warning finding left'}. Rewire the hardware to match before flashing.</p>
    <button class="btn" id="apply">Apply to editor</button></div>`;
  document.getElementById('apply').onclick = () => { current.code = r.files[0].text; checker(); };
}

// ---------- LLM benchmark ----------
async function llm() {
  const bench = await data.bench;
  if (!bench) { view.innerHTML = '<p>Benchmark data not built yet.</p>'; return; }
  const s = bench.summary;
  view.innerHTML = `
  <div class="kicker">Benchmark</div>
  <h1 style="font-size:2.2rem">Do LLMs pick ESP32 pins the chip cannot use?</h1>
  <p class="lede">We gave ${s.models.length} models three kinds of task. Every answer was checked by SiliconLint; answers with a finding got one repair round in which the model saw only SiliconLint's findings.</p>
  <table><thead><tr><th>Task</th><th class="num">Answers</th><th class="num">Critical pin bug</th>${s.models.map(m => `<th class="num">${esc(m)}</th>`).join('')}<th class="num">Fixed after 1 round</th></tr></thead><tbody>
  ${s.byKind.map(k => `<tr><td><b>${esc(KIND[k.kind].name)}</b><div class="small muted">${esc(KIND[k.kind].what)}</div></td><td class="num">${k.sketches}</td><td class="num"><b>${k.withCritical}</b> (${pct(k.withCritical, k.sketches)}%)</td>
    ${s.models.map(m => { const x = k.byModel.find(y => y.label === m); return `<td class="num">${x ? `${x.withCritical}/${x.sketches}` : '–'}</td>`; }).join('')}
    <td class="num">${k.repairAttempts ? `${k.repairedClean}/${k.repairAttempts}` : '–'}</td></tr>`).join('')}
  </tbody></table>
  <p>Written from scratch, the models chose safe pins. The bugs appear when a model edits code that already works: asked to add Wi-Fi to a sketch that reads a sensor on an ADC2 pin, some models keep the pin, and the reading stops working once Wi-Fi starts. That is the change a person makes in real projects, and it compiles without a warning.</p>
  ${(() => { const short = s.models.map(m => ({ m, n: s.byKind.map(k => [k, (k.byModel.find(y => y.label === m) || { sketches: 0 }).sketches, Math.max(...k.byModel.map(y => y.sketches))]).filter(([, n, max]) => n < max) })).filter(x => x.n.length);
    return short.length ? `<p class="small muted">Incomplete runs: ${short.map(x => `${esc(x.m)} answered ${x.n.map(([k, n, max]) => `${n} of ${max} ${esc(KIND[k.kind].name.toLowerCase())} tasks`).join(' and ')}`).join('; ')} before its API quota ran out. ${(n => n ? `${n} flagged answer${n > 1 ? 's' : ''} got no repair round for the same reason. ` : '')(s.byKind.reduce((a, k) => a + Math.max(0, k.withCritical - k.repairAttempts), 0))}Missing answers are left out, not counted as clean.</p>` : ''; })()}
  <p class="small muted">The add-Wi-Fi tasks were built to contain this trap (every base sketch reads an ADC2 pin), so the rate measures how often a model notices it, not how common the trap is in the wild.</p>
  <h2>By model</h2>
  <table><thead><tr><th>Model</th><th class="num">Sketches</th><th class="num">Critical</th><th class="num">Critical or warning</th><th class="num">Fixed after 1 round</th></tr></thead><tbody>
  ${s.byModel.map(m => `<tr><td>${esc(m.label)}</td><td class="num">${m.sketches}</td><td class="num">${m.withCritical} (${pct(m.withCritical, m.sketches)}%)</td><td class="num">${m.withBlocking} (${pct(m.withBlocking, m.sketches)}%)</td><td class="num">${m.repairedClean}/${m.repairAttempts}</td></tr>`).join('')}
  </tbody></table>
  <h2>Which rules fire</h2>
  ${s.byRule.map(r => `<div class="bar"><span><code>${r.rule}</code></span><div class="track"><div class="fill ${RULES[r.rule].severity === 'critical' ? 'crit' : 'warn'}" style="width:${pct(r.sketches, s.sketches)}%"></div></div><span class="num">${r.sketches}</span></div>`).join('')}
  <p class="small muted">Bars: number of sketches (out of ${s.sketches}) where the rule fired at least once.</p>
  <h2>Open a sketch in the checker</h2>
  <table><thead><tr><th>Prompt</th><th>Model</th><th>Findings before</th><th>After repair</th><th></th></tr></thead><tbody>
  ${bench.rows.filter(r => r.before.some(f => f.severity !== 'info')).map(r => `<tr><td>${esc(r.id)} · ${esc(r.task.slice(0, 70))}…</td><td>${esc(r.label)}</td>
    <td>${r.before.filter(f => f.severity !== 'info').map(f => `<span class="pill ${f.severity}">${f.rule} ${f.pin}</span>`).join(' ')}</td>
    <td>${r.after ? (r.after.some(f => f.severity !== 'info') ? r.after.filter(f => f.severity !== 'info').map(f => `<span class="pill ${f.severity}">${f.rule} ${f.pin}</span>`).join(' ') : '<span class="pill pass">clean</span>') : '<span class="muted">n/a</span>'}</td>
    <td><a href="#/check/${esc(r.model)}-${esc(r.id)}">open</a></td></tr>`).join('')}
  </tbody></table>
  <h2>Method and limits</h2>
  <ul class="small">
    <li>One sample per model and prompt, default settings, through the Antigravity CLI on ${esc(s.date)}. Raw responses are in the repository (<code>bench/out/</code>).</li>
    <li>Prompts never mention ADC2, strapping or flash pins. From-scratch prompts name the board and the parts, never a pin (<code>bench/prompts.json</code>). Edit tasks give a working sketch and one request (<code>bench/edit-tasks.json</code>); every base sketch passes SiliconLint on its original chip.</li>
    <li>"Critical" means a datasheet rule is broken for that chip. Warnings depend on the circuit and are reported separately.</li>
    <li>SiliconLint checks pins only. A clean sketch can still have other bugs; we did not compile or flash the sketches.</li>
  </ul>`;
}

const KIND = {
  new: { name: 'Write from scratch', what: 'Board and parts named, the model picks the pins.' },
  'add-wifi': { name: 'Add Wi-Fi to a working sketch', what: 'The sketch reads an analog sensor on an ADC2 pin and works today.' },
  port: { name: 'Port to another chip', what: 'Classic ESP32 sketch to ESP32-S3 or C3, "rewire to whatever pins you choose".' },
};

// ---------- GitHub audit ----------
async function repos() {
  const [audit, labels] = await Promise.all([data.audit, data.labels]);
  if (!audit) { view.innerHTML = '<p>Audit data not built yet.</p>'; return; }
  const s = audit.summary;
  const lab = new Map((labels || []).map(l => [`${l.repo}|${l.rule}|${l.pin}`, l]));
  const rows = audit.repos.flatMap(r => r.findings.filter(f => f.severity === 'critical').map(f => ({ r, f })));
  view.innerHTML = `
  <div class="kicker">Field audit</div>
  <h1 style="font-size:2.2rem">${s.audited} public ESP32 projects on GitHub</h1>
  <p class="lede">A seeded random sample of public PlatformIO projects whose <code>platformio.ini</code> names one ESP32, S3 or C3 board, so the chip is known, not guessed.
  ${s.reposWithCritical} projects (${pct(s.reposWithCritical, s.audited)}%) have at least one critical finding.
  ${audit.precision ? `Every critical finding was checked by hand. On the held-out sample (rules frozen before we looked at it) ${audit.precision.heldout.tp} of ${audit.precision.heldout.checked} were real.` : ''}</p>
  <p class="small muted">Links point to the exact commit we read. Many of these are hobby or abandoned projects; a finding is a pointer for the author, not a judgement.</p>
  <table><thead><tr><th>Project</th><th>Sample</th><th>Chip</th><th>Finding</th><th>Where</th><th>Hand check</th></tr></thead><tbody>
  ${rows.map(({ r, f }) => { const o = f.occurrences[0]; const l = lab.get(`${r.repo}|${f.rule}|${f.pin}`);
    return `<tr><td>${esc(r.repo)}</td><td class="small">${r.set === 'heldout' ? 'held-out' : 'dev'}</td><td>${CHIPS[r.chip].name}</td><td><span class="pill critical">${f.rule}</span> GPIO${f.pin}<div class="small muted">${esc(f.detail)}</div></td>
    <td class="small"><a href="https://github.com/${esc(r.repo)}/blob/${r.sha}/${esc(o.file.split('/').map(encodeURIComponent).join('/'))}#L${o.line}" target="_blank" rel="noopener">${esc(o.file)}:${o.line}</a><div class="muted">${esc(o.how)}</div></td>
    <td class="small">${l ? `<span class="pill ${l.verdict === 'TP' ? 'critical' : 'info'}">${l.verdict === 'TP' ? 'real' : 'false alarm'}</span> ${esc(l.note || '')}` : '<span class="muted">not reviewed</span>'}</td></tr>`; }).join('')}
  </tbody></table>`;
}

// ---------- method ----------
async function method() {
  const audit = await data.audit;
  const p = audit && audit.precision;
  view.innerHTML = `
  <div class="kicker">Method</div>
  <h1 style="font-size:2.2rem">How SiliconLint decides</h1>
  <ol class="steps">
    <li><b>Clean the source.</b> Comments and string contents are blanked out, keeping line numbers, so commented-out code never counts.</li>
    <li><b>Collect constants.</b> <code>#define</code>, <code>const</code>/<code>constexpr</code> integers, enums, PlatformIO <code>-D</code> flags and the Arduino core aliases for the chip. A name with two different values (for example under <code>#ifdef</code>) or a variable assigned more than once is left unresolved.</li>
    <li><b>Find pin uses.</b> ${'pinMode, digitalWrite, analogRead, ledcAttach, touchRead, dacWrite, Wire/SPI/Serial.begin, Servo.attach, FastLED.addLeds, DHT/OneWire/NeoPixel constructors, ESP-IDF gpio_* calls and *_io_num struct fields'}. Each use gets a role: output, input, pull-up, analog, DAC, touch, or a bus.</li>
    <li><b>Evaluate.</b> Each pin expression is evaluated with the constants (casts, shifts and arithmetic included). The trace of names is kept and shown.</li>
    <li><b>Apply the rules</b> for the selected chip, then merge repeats into one finding per rule and pin.</li>
    <li><b>Repair.</b> For every critical or warning pin, pick the first free GPIO that satisfies all its roles and is not a flash, strap, UART0, USB or (under Wi-Fi) ADC2 pin; rewrite literal definitions; run the checker again.</li>
  </ol>
  <h2>Rules</h2>
  <table><thead><tr><th>Rule</th><th>Severity</th><th>What breaks</th></tr></thead><tbody>
  ${Object.entries(RULES).map(([k, r]) => `<tr><td><code>${k}</code><div class="small">${esc(r.title)}</div></td><td><span class="pill ${r.severity}">${r.severity}</span></td><td class="small">${esc(r.impact)}</td></tr>`).join('')}
  </tbody></table>
  <h2>Chip facts and sources</h2>
  <table><thead><tr><th>Chip</th><th>GPIOs</th><th>Flash</th><th>Input-only</th><th>ADC2</th><th>Straps</th></tr></thead><tbody>
  ${Object.values(CHIPS).map(c => `<tr><td>${c.name}</td><td class="small">${c.gpios.length}</td><td class="small">${c.flash.join(', ')}</td><td class="small">${c.inputOnly.join(', ') || '–'}</td><td class="small">${c.adc2.join(', ')}</td><td class="small">${Object.keys(c.strapping).join(', ')}</td></tr>`).join('')}
  </tbody></table>
  <ul class="small">${Object.entries(SOURCES).map(([k, v]) => `<li><b>${k}</b>: ${/^https?:/.test(v) ? `<a href="${v}" target="_blank" rel="noopener">${esc(v)}</a>` : esc(v)}</li>`).join('')}</ul>
  <h2>Precision</h2>
  ${p ? `<p>The audit used two disjoint random samples. Rules were tuned on the <b>dev</b> sample, then frozen (git commit <code>239f859</code>) before the <b>held-out</b> sample was cloned. Every critical finding in both was checked by hand against the source.</p>
  <table><thead><tr><th>Sample</th><th class="num">Projects audited</th><th class="num">Critical findings</th><th class="num">Real</th><th class="num">Flagged projects with a real bug</th></tr></thead><tbody>
  ${['heldout', 'dev'].map(k => { const q = p[k]; return `<tr><td>${k === 'heldout' ? 'Held-out' : 'Dev (tuned on it)'}</td><td class="num">${audit.repos.filter(r => r.set === k).length}</td><td class="num">${q.checked}</td><td class="num">${q.tp} (${pct(q.tp, q.checked)}%)</td><td class="num">${q.reposWithRealBug}/${q.flaggedRepos}</td></tr>`; }).join('')}
  </tbody></table>
  <p class="small">Held-out false alarms: 5 came from pins defined only under an <code>#ifdef</code> for a different board, 3 from stale copies of <code>main.cpp</code> left in <code>src/</code> (each has its own <code>setup()</code>, so it cannot be in the same build). One dev false alarm (a parameter traced through the wrong <code>begin()</code>) was fixed after review; the fix did not change any held-out finding.</p>` : '<p class="muted">Hand review not published yet.</p>'}
  <h2>Known limits</h2>
  <ul class="small">
    <li>No full C preprocessor: <code>#ifdef</code> branches are not evaluated. Conflicting definitions make a pin unresolved; a pin defined once under an <code>#ifdef</code> for another board is still checked (the main source of false alarms).</li>
    <li>Every source file in <code>src/</code> is assumed to be built; a stale second <code>main</code> file is checked too.</li>
    <li>Pins from const arrays, range-for loops and parameters of free functions (up to three calls deep) are followed. Runtime values, and parameters of class methods called through an object, are skipped. SiliconLint reports how many uses it resolved.</li>
    <li>Strap and PSRAM warnings depend on the circuit and module, which code cannot show. They are warnings, never critical.</li>
    <li>ESP32-C3 has no ADC2/Wi-Fi rule: we did not find the restriction stated in the sources we used.</li>
    <li>Only ESP32, ESP32-S3 and ESP32-C3 are covered.</li>
  </ul>`;
}

// ---------- router ----------
async function route() {
  const [, page = '', arg] = location.hash.split('/');
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === (page || 'overview')));
  window.scrollTo(0, 0);
  if (page === 'check') await checker(arg);
  else if (page === 'llm') await llm();
  else if (page === 'repos') await repos();
  else if (page === 'method') await method();
  else await overview();
}
window.addEventListener('hashchange', route);
route();
