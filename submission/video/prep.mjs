// Collect every number/label the v3 video shows from the project's real data into remotion/public/vdata.json.
// Usage: node submission/video/prep.mjs   (run from anywhere)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lint, autofix, RULES, CHIPS } from '../../engine/lint.js';
import { SOURCES } from '../../engine/chips.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = p => JSON.parse(readFileSync(ROOT + p, 'utf8'));
const bench = read('data/bench.json').summary, audit = read('data/audit.json');

// DEMO sketch = the one on the Check page (ui/app.js), so the video shows what the site shows.
const app = readFileSync(ROOT + 'ui/app.js', 'utf8');
const code = Function('return `' + app.match(/const DEMO = \{[\s\S]*?code: `([\s\S]*?)`,\n\};/)[1] + '`')();
const input = { files: [{ path: 'sketch.ino', text: code }], chip: 'esp32' };
const r = lint(input);
const findings = r.findings.filter(f => f.severity !== 'info').map(f => ({
  rule: f.rule, severity: f.severity, pin: f.pin, title: f.title, impact: f.impact, source: f.source, sourceUrl: SOURCES[f.source] ?? null,
  lines: [...new Set(f.occurrences.map(o => o.line))],
  trace: f.occurrences[0].trace?.map(t => `${t.name} = ${t.expr}`) ?? [],
}));
const fx = autofix(input);
const left = fx.after.findings.filter(f => f.severity !== 'info').length;

// CLI run on the same sketch: real output and exit code.
mkdirSync('/tmp/claude-1000/s/373429925655/scratchpad/cli', { recursive: true });
const dir = '/tmp/claude-1000/s/373429925655/scratchpad/cli';
writeFileSync(dir + '/plant.ino', code);
const c = spawnSync('node', [ROOT + 'cli/siliconlint.mjs', 'plant.ino', '--chip', 'esp32'], { encoding: 'utf8', cwd: dir });

const kind = k => bench.byKind.find(x => x.kind === k);
const ho = audit.precision.heldout;
const out = {
  chips: Object.fromEntries(Object.entries(CHIPS).map(([k, v]) => [k, v.name])),
  rules: { count: Object.keys(RULES).length, critical: Object.entries(RULES).filter(([, v]) => v.severity === 'critical').map(([k]) => k) },
  demo: { chip: 'esp32', code: code.split('\n'), findings, critical: r.stats.critical, pinUses: r.stats.pinUses, resolved: r.stats.resolved },
  fix: { verified: fx.verified, remaining: left, moves: fx.moves.map(m => ({ from: m.from, to: m.to })), changes: fx.changes.map(x => ({ line: x.line, before: x.before.trim(), after: x.after.trim() })) },
  cli: { cmd: 'siliconlint plant.ino --chip esp32', lines: c.stdout.split('\n').filter(l => l && !l.startsWith(' ')), exit: c.status },
  bench: {
    models: bench.models,
    scratch: { crit: kind('new').withCritical, n: kind('new').sketches },
    wifi: { crit: kind('add-wifi').withCritical, n: kind('add-wifi').sketches, fixed: kind('add-wifi').repairedClean, tries: kind('add-wifi').repairAttempts, byModel: kind('add-wifi').byModel.map(m => ({ label: m.label, crit: m.withCritical, n: m.sketches })) },
    port: { crit: kind('port').withCritical, n: kind('port').sketches },
    // answers never received (Sonnet quota ran out): tasks x models - answers, for the two kinds shown
    missing: ['new', 'add-wifi'].reduce((a, k) => a + kind(k).tasks * bench.models.length - kind(k).sketches, 0),
  },
  audit: {
    audited: audit.summary.audited,
    heldout: { checked: ho.checked, tp: ho.tp, flagged: ho.flaggedRepos, realRepos: ho.reposWithRealBug, byRule: ho.byRule },
  },
};
writeFileSync(new URL('./rec/vdata.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1).slice(0, 4000));
