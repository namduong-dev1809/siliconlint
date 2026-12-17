// Sample N candidates with a fixed seed and shallow, sparse-clone only source files + platformio.ini.
// Output: corpus/repos/<owner>__<name>/ and corpus/sample.json [{repo, ini, board, sha}]
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const run = promisify(execFile);
const N = Number(process.env.N || 600);
const OFFSET = Number(process.env.OFFSET || 0); // sample B = the next N in the same seeded order
const OUT = process.env.OUT || 'corpus/sample.json';
const cands = JSON.parse(readFileSync('corpus/candidates.json', 'utf8'));

// mulberry32: deterministic shuffle so the sample is reproducible
let seed = 2612;
const rand = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const order = cands.map(c => [rand(), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(OFFSET, OFFSET + N);

const sample = [];
async function one(c) {
  const dir = `corpus/repos/${c.repo.replace('/', '__')}`;
  try {
    if (!existsSync(dir)) {
      await run('git', ['clone', '--quiet', '--depth', '1', '--filter=blob:limit=512k', '--no-checkout', `https://github.com/${c.repo}.git`, dir], { timeout: 120000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
      await run('git', ['-C', dir, 'sparse-checkout', 'set', '--no-cone', '*.ino', '*.cpp', '*.c', '*.h', '*.hpp', '*.cc', 'platformio.ini', '!.pio/', '!**/examples/', '!**/.pio/'], { timeout: 60000 });
      await run('git', ['-C', dir, 'checkout', '--quiet'], { timeout: 120000 });
    }
    const { stdout } = await run('git', ['-C', dir, 'rev-parse', 'HEAD']);
    sample.push({ ...c, sha: stdout.trim() });
  } catch (e) { console.error('skip', c.repo, String(e.message).split('\n')[0].slice(0, 120)); }
}

const queue = [...order];
await Promise.all(Array.from({ length: 8 }, async () => { while (queue.length) await one(queue.shift()); }));
sample.sort((a, b) => a.repo.localeCompare(b.repo));
writeFileSync(OUT, JSON.stringify(sample, null, 1));
console.log('cloned', sample.length, 'of', order.length);
