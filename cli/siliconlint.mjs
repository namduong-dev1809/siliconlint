#!/usr/bin/env node
// Usage: node cli/siliconlint.mjs [project-dir | file.ino ...] [--chip esp32|esp32s3|esp32c3] [--json] [--all]
// Exit code: 1 if any critical finding, else 0. Reads the chip from platformio.ini when --chip is not given.
import { readFileSync, statSync } from 'node:fs';
import { lint, CHIPS } from '../engine/lint.js';
import { loadProject } from './project.mjs';

const args = process.argv.slice(2);
if (args.includes('-h') || args.includes('--help')) { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 3).join('\n').replace(/^\/\/ /gm, '')); process.exit(0); }
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const flag = name => { const i = args.indexOf(name); return i >= 0 ? (args.splice(i, 1), true) : false; };
const chipArg = opt('--chip');
const asJson = flag('--json');
const showInfo = flag('--all');
if (chipArg && !CHIPS[chipArg]) { console.error(`unknown chip "${chipArg}" (use ${Object.keys(CHIPS).join(', ')})`); process.exit(2); }
const targets = args.length ? args : ['.'];

let input;
const missing = targets.find(t => { try { statSync(t); return false; } catch { return true; } });
if (missing) { console.error(`siliconlint: no such file or directory: ${missing}`); process.exit(2); }
if (targets.length === 1 && statSync(targets[0]).isDirectory()) {
  input = loadProject(targets[0], { chip: chipArg });
  if (input.error) { console.error(`siliconlint: ${input.error}. Pass --chip.`); process.exit(2); }
} else {
  if (!chipArg) { console.error('siliconlint: pass --chip when linting single files'); process.exit(2); }
  input = { chip: chipArg, files: targets.map(p => ({ path: p, text: readFileSync(p, 'utf8') })) };
}

const r = lint(input);
if (asJson) { console.log(JSON.stringify({ chip: r.chip, stats: r.stats, findings: r.findings }, null, 1)); process.exit(r.stats.critical ? 1 : 0); }

const COLOR = { critical: '\x1b[31m', warning: '\x1b[33m', info: '\x1b[90m' };
const tty = process.stdout.isTTY;
console.log(`SiliconLint · ${CHIPS[r.chip].name} · ${input.files.length} files · ${r.stats.resolved}/${r.stats.pinUses} pin uses resolved`);
for (const f of r.findings) {
  if (f.severity === 'info' && !showInfo) continue;
  const o = f.occurrences[0];
  const sev = tty ? `${COLOR[f.severity]}${f.severity}\x1b[0m` : f.severity;
  console.log(`${o.file}:${o.line}: ${sev} ${f.rule} GPIO${f.pin}: ${f.detail}`);
  console.log(`    ${f.impact}`);
  if (o.trace.length) console.log(`    ${o.expr} → ${o.trace.map(t => `${t.name}=${t.expr}`).join(' → ')}`);
}
console.log(`${r.stats.critical} critical, ${r.stats.warning} warning`);
process.exit(r.stats.critical ? 1 : 0);
