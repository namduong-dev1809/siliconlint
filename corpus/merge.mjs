// Merge sample A (dev: rules tuned on it) and sample B (held-out) into data/audit.json, with hand-review precision per set.
import { readFileSync, writeFileSync } from 'node:fs';
const load = p => JSON.parse(readFileSync(p, 'utf8'));
const sets = { dev: load('data/audit-a.json'), heldout: load('data/audit-b.json') };
const labels = load('corpus/labels.json');
const key = (repo, rule, pin) => `${repo}|${rule}|${pin}`;
const verdict = new Map(labels.map(l => [key(l.repo, l.rule, l.pin), l.verdict]));

const summary = { sampled: 0, audited: 0, skipped: 0, withPinUses: 0, reposWithCritical: 0, reposWithWarning: 0, byChip: {}, byRule: {} };
const repos = [], precision = {};
for (const [set, a] of Object.entries(sets)) {
  for (const k of ['sampled', 'audited', 'skipped', 'withPinUses', 'reposWithCritical', 'reposWithWarning']) summary[k] += a.summary[k];
  for (const [c, n] of Object.entries(a.summary.byChip)) summary.byChip[c] = (summary.byChip[c] || 0) + n;
  for (const [r, v] of Object.entries(a.summary.byRule)) {
    const t = summary.byRule[r] ||= { findings: 0, repos: 0 };
    t.findings += v.findings; t.repos += v.repos;
  }
  const p = precision[set] = { checked: 0, tp: 0, unlabeled: 0, flaggedRepos: 0, reposWithRealBug: 0, byRule: {} };
  for (const r of a.repos) {
    repos.push({ ...r, set });
    const crit = r.findings.filter(f => f.severity === 'critical');
    if (crit.length) p.flaggedRepos++;
    let real = false;
    for (const f of crit) {
      const v = verdict.get(key(r.repo, f.rule, f.pin));
      if (!v) { p.unlabeled++; continue; }
      const b = p.byRule[f.rule] ||= { checked: 0, tp: 0 };
      p.checked++; b.checked++;
      if (v === 'TP') { p.tp++; b.tp++; real = true; }
    }
    if (real) p.reposWithRealBug++;
  }
}
writeFileSync('data/audit.json', JSON.stringify({ generated: new Date().toISOString(), summary, precision, repos }));
writeFileSync('data/labels.json', JSON.stringify(labels));
console.log(JSON.stringify(precision, null, 1));
