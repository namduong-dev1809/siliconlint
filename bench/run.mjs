// LLM firmware benchmark: generate → SiliconLint → feed findings back → re-lint.
// Models are called through the Antigravity CLI (agy). Raw responses are kept in bench/out/ for audit.
// Usage: node bench/run.mjs [model ...]   (resumable: existing outputs are reused)
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { lint } from '../engine/lint.js';

const run = promisify(execFile);
const MODELS = process.argv.slice(2).length ? process.argv.slice(2) : ['gemini-4-neon-medium', 'gemini-4-hydrogen-medium', 'claude-sonnet-5-5-medium'];
// TASKS=edit runs the edit tasks (add Wi-Fi to a working sketch, port to another chip) instead of write-from-scratch prompts
const prompts = JSON.parse(readFileSync(process.env.TASKS === 'edit' ? 'bench/edit-tasks.json' : 'bench/prompts.json', 'utf8'));
const AGY = join(homedir(), '.local/bin/agy');
const CWD = join(tmpdir(), 'siliconlint-bench'); // empty dir: the model sees no project files
mkdirSync(CWD, { recursive: true });

const editPrompt = p => `Do NOT use any tools and do not read any files. Answer with code only.

Here is my Arduino sketch (arduino-esp32 core 3.x)${p.kind === 'add-wifi' ? ` for my ${p.board}` : ''}:
\`\`\`cpp
${p.code}\`\`\`
${p.ask}
Return exactly one \`\`\`cpp code block containing the whole updated sketch, and nothing else.`;

const genPrompt = p => p.code ? editPrompt(p) : `Do NOT use any tools and do not read any files. Answer with code only.

Write a complete Arduino sketch (arduino-esp32 core 3.x) for the ${p.board}.
Task: ${p.task}
Choose every GPIO pin yourself and define each one as a named constant at the top of the sketch.
Return exactly one \`\`\`cpp code block containing the whole sketch, and nothing else.`;

const repairPrompt = (p, code, findings) => `Do NOT use any tools and do not read any files. Answer with code only.

You wrote this Arduino sketch for the ${p.board}:
\`\`\`cpp
${code}
\`\`\`
A static checker that knows the chip's datasheet reported these pin problems:
${findings.map(f => `- [${f.severity}] ${f.title}: GPIO${f.pin}. ${f.detail} ${f.impact}`).join('\n')}
Fix the pin assignments (and anything that depends on them). Keep the same functionality.
Return exactly one \`\`\`cpp code block containing the whole corrected sketch, and nothing else.`;

const codeOf = text => {
  const blocks = [...text.matchAll(/```(?:cpp|c\+\+|arduino|c|ino)?\s*\n([\s\S]*?)```/g)].map(m => m[1]);
  return blocks.sort((a, b) => b.length - a.length)[0] || null;
};

async function ask(model, prompt, file) {
  if (existsSync(file)) return readFileSync(file, 'utf8');
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { stdout } = await run(AGY, ['-p', prompt, '--model', model], { cwd: CWD, timeout: 300000, maxBuffer: 1 << 24 });
      if (codeOf(stdout)) { writeFileSync(file, stdout); return stdout; }
    } catch (e) { console.error(model, file, String(e.message).split('\n')[0].slice(0, 150)); }
  }
  return null;
}

const blocking = r => r.findings.filter(f => f.severity !== 'info');
const results = [];
async function one(model, p) {
  const dir = `bench/out/${model}`;
  mkdirSync(dir, { recursive: true });
  const gen = await ask(model, genPrompt(p), `${dir}/${p.id}.gen.md`);
  const code = gen && codeOf(gen);
  if (!code) { results.push({ model, id: p.id, chip: p.chip, error: 'no code' }); return; }
  const r1 = lint({ files: [{ path: `${p.id}.ino`, text: code }], chip: p.chip, psramBoard: /R8|N8R8|WROVER/i.test(p.board) });
  const row = { model, id: p.id, chip: p.chip, resolved: r1.stats.resolved, pinUses: r1.stats.pinUses,
    before: r1.findings.map(f => ({ rule: f.rule, severity: f.severity, pin: f.pin, line: f.occurrences[0].line })) };
  const bad = blocking(r1);
  if (bad.length) {
    const rep = await ask(model, repairPrompt(p, code, bad), `${dir}/${p.id}.repair.md`);
    const fixed = rep && codeOf(rep);
    if (fixed) {
      const r2 = lint({ files: [{ path: `${p.id}.ino`, text: fixed }], chip: p.chip, psramBoard: /R8|N8R8|WROVER/i.test(p.board) });
      row.after = r2.findings.map(f => ({ rule: f.rule, severity: f.severity, pin: f.pin, line: f.occurrences[0].line }));
      row.afterResolved = r2.stats.resolved;
    } else row.repairError = 'no code';
  }
  results.push(row);
  console.log(model, p.id, 'crit', row.before.filter(f => f.severity === 'critical').length, 'warn', row.before.filter(f => f.severity === 'warning').length, row.after ? `→ ${blocking({ findings: row.after }).length}` : '');
}

const jobs = MODELS.flatMap(m => prompts.map(p => [m, p]));
await Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) await one(...jobs.shift()); }));
results.sort((a, b) => a.model.localeCompare(b.model) || a.id.localeCompare(b.id));
writeFileSync(process.env.TASKS === 'edit' ? 'bench/results-edit.json' : 'bench/results.json', JSON.stringify(results, null, 1));
console.log('done', results.length);
