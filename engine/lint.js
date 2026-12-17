// Public API: lint a project (one or more C/C++ files) for one ESP32-family chip.
import { CHIPS, chipFromBoard } from './chips.js';
import { extract } from './extract.js';
import { applyRules } from './rules.js';
import { suggest, applyMoves } from './remap.js';

export { CHIPS, chipFromBoard };
export { RULES } from './rules.js';

/**
 * @param {{files:{path:string,text:string}[], chip:'esp32'|'esp32s3'|'esp32c3', psramBoard?:boolean}} input
 */
export function lint({ files, chip: chipId, psramBoard = false }) {
  const chip = CHIPS[chipId];
  if (!chip) throw new Error(`unknown chip ${chipId}`);
  const { uses, features, constants } = extract(files, chip);
  const findings = applyRules(uses, features, chip, { psramBoard });
  const resolvedCount = uses.filter(u => Number.isInteger(u.resolved)).length;
  return {
    chip: chipId,
    findings,
    uses,
    features,
    stats: { pinUses: uses.length, resolved: resolvedCount, constants, critical: findings.filter(f => f.severity === 'critical').length, warning: findings.filter(f => f.severity === 'warning').length },
  };
}

// Suggest moves, rewrite literal definitions, re-lint, and report whether the fix verified.
export function autofix(input) {
  const before = lint(input);
  const chip = CHIPS[input.chip];
  const moves = suggest(before.findings, before.uses, before.features, chip);
  const { files, changes } = applyMoves(input.files, before.uses, moves);
  const after = lint({ ...input, files });
  const left = after.findings.filter(f => f.severity !== 'info');
  return { moves, changes, files, before, after, verified: left.length === 0 };
}
