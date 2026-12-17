// Lint every sampled repo. Output: data/audit.json
import { readFileSync, writeFileSync, readdirSync, lstatSync, mkdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { lint, chipFromBoard } from '../engine/lint.js';

const SAMPLE = process.env.SAMPLE || 'corpus/sample.json';
const OUT = process.env.OUT || 'data/audit.json';
const sample = JSON.parse(readFileSync(SAMPLE, 'utf8'));
const SRC = /\.(ino|cpp|cc|c|h|hpp)$/;
// Audit the project's own code only: vendored third-party libraries (lib/, vendor/…) often carry code for other boards.
const SKIP_DIR = /^(\.pio|\.git|test|tests|examples|docs?|node_modules|build|lib|libs|vendor|third_party|thirdparty|external|managed_components)$/i;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = lstatSync(p);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) { if (!SKIP_DIR.test(name)) walk(p, out); }
    else if (SRC.test(name) && st.size < 300_000) out.push(p);
  }
  return out;
}

// platformio.ini: boards of all envs, -D build flags as #defines, PSRAM hint
function readIni(text) {
  const boards = [...text.matchAll(/^\s*board\s*=\s*([^\s;#]+)/gm)].map(m => m[1]);
  const defines = [...text.matchAll(/-D\s*([A-Za-z_]\w*)=([^\s'"\\]+)/g)].map(m => `#define ${m[1]} ${m[2]}`);
  const psram = /BOARD_HAS_PSRAM|wrover|psram/i.test(text);
  return { boards, defines, psram };
}

const repos = [], skipped = [];
for (const c of sample) {
  const root = `corpus/repos/${c.repo.replace('/', '__')}`;
  let iniText;
  try { iniText = readFileSync(join(root, c.ini), 'utf8'); } catch { skipped.push({ repo: c.repo, why: 'platformio.ini missing' }); continue; }
  const ini = readIni(iniText);
  const chips = [...new Set(ini.boards.map(chipFromBoard))];
  if (chips.length !== 1 || !chips[0]) { skipped.push({ repo: c.repo, why: `boards ${ini.boards.join(',') || 'none'} → not exactly one supported chip` }); continue; }
  const projectDir = join(root, dirname(c.ini));
  const paths = walk(projectDir);
  if (!paths.length) { skipped.push({ repo: c.repo, why: 'no source files' }); continue; }
  const files = paths.map(p => ({ path: relative(root, p), text: readFileSync(p, 'utf8') }));
  if (ini.defines.length) files.push({ path: c.ini, text: ini.defines.join('\n') });
  const r = lint({ files, chip: chips[0], psramBoard: ini.psram });
  repos.push({
    repo: c.repo, sha: c.sha, board: ini.boards[0], chip: chips[0], files: files.length,
    pinUses: r.stats.pinUses, resolved: r.stats.resolved, wifi: r.features.wifi.length > 0,
    findings: r.findings.map(f => ({ rule: f.rule, severity: f.severity, pin: f.pin, detail: f.detail,
      occurrences: f.occurrences.slice(0, 5).map(o => ({ file: o.file, line: o.line, how: o.how, expr: o.expr, trace: o.trace.map(t => `${t.name}=${t.expr}`) })) })),
  });
}

const count = sev => repos.filter(r => r.findings.some(f => f.severity === sev)).length;
const byRule = {};
for (const r of repos) for (const f of r.findings) (byRule[f.rule] ||= { findings: 0, repos: new Set() }, byRule[f.rule].findings++, byRule[f.rule].repos.add(r.repo));
const summary = {
  sampled: sample.length, audited: repos.length, skipped: skipped.length,
  withPinUses: repos.filter(r => r.resolved > 0).length,
  reposWithCritical: count('critical'), reposWithWarning: count('warning'),
  byChip: Object.fromEntries(['esp32', 'esp32s3', 'esp32c3'].map(k => [k, repos.filter(r => r.chip === k).length])),
  byRule: Object.fromEntries(Object.entries(byRule).map(([k, v]) => [k, { findings: v.findings, repos: v.repos.size }])),
};
mkdirSync('data', { recursive: true });
writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString(), summary, repos, skipped }));
console.log(JSON.stringify(summary, null, 1));
