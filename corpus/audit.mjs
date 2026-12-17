// Lint every sampled repo. Output: data/audit.json
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { lint } from '../engine/lint.js';
import { loadProject } from '../cli/project.mjs';

const SAMPLE = process.env.SAMPLE || 'corpus/sample.json';
const OUT = process.env.OUT || 'data/audit.json';
const sample = JSON.parse(readFileSync(SAMPLE, 'utf8'));

const repos = [], skipped = [];
for (const c of sample) {
  const root = `corpus/repos/${c.repo.replace('/', '__')}`;
  if (!existsSync(join(root, c.ini))) { skipped.push({ repo: c.repo, why: 'platformio.ini missing' }); continue; }
  const proj = loadProject(join(root, dirname(c.ini)), { relTo: root });
  if (proj.error) { skipped.push({ repo: c.repo, why: proj.error }); continue; }
  const { files } = proj;
  const r = lint(proj);
  repos.push({
    repo: c.repo, sha: c.sha, board: proj.boards[0], chip: proj.chip, files: files.length,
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
