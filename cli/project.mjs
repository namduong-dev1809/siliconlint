// Load a PlatformIO project from disk for the linter (Node only). Shared by the CLI and the corpus audit.
import { readFileSync, readdirSync, lstatSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { chipFromBoard } from '../engine/lint.js';

const SRC = /\.(ino|cpp|cc|c|h|hpp)$/;
// The project's own code only: vendored third-party libraries (lib/, vendor/…) often carry code for other boards.
const SKIP_DIR = /^(\.pio|\.git|test|tests|examples|docs?|node_modules|build|lib|libs|vendor|third_party|thirdparty|external|managed_components)$/i;

export function walk(dir, out = []) {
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
export function readIni(text) {
  const boards = [...text.matchAll(/^\s*board\s*=\s*([^\s;#]+)/gm)].map(m => m[1]);
  const defines = [...text.matchAll(/-D\s*([A-Za-z_]\w*)=([^\s'"\\]+)/g)].map(m => `#define ${m[1]} ${m[2]}`);
  const psram = /BOARD_HAS_PSRAM|wrover|psram/i.test(text);
  return { boards, defines, psram };
}

/**
 * @returns {{files, chip, psramBoard, boards} | {error:string}}
 * `relTo` sets the base for reported file paths (defaults to the project dir).
 */
export function loadProject(projectDir, { chip, relTo = projectDir } = {}) {
  const iniPath = join(projectDir, 'platformio.ini');
  const ini = existsSync(iniPath) ? readIni(readFileSync(iniPath, 'utf8')) : { boards: [], defines: [], psram: false };
  if (!chip) {
    const chips = [...new Set(ini.boards.map(chipFromBoard))];
    if (chips.length !== 1 || !chips[0]) return { error: `boards ${ini.boards.join(',') || 'none'} → not exactly one supported chip`, boards: ini.boards };
    chip = chips[0];
  }
  const paths = walk(projectDir);
  if (!paths.length) return { error: 'no source files', boards: ini.boards };
  const files = paths.map(p => ({ path: relative(relTo, p), text: readFileSync(p, 'utf8') }));
  if (ini.defines.length) files.push({ path: relative(relTo, iniPath), text: ini.defines.join('\n') });
  return { files, chip, psramBoard: ini.psram, boards: ini.boards };
}
