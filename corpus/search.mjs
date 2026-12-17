// Find public PlatformIO projects targeting ESP32 / S3 / C3 via GitHub code search (gh CLI auth).
// Output: corpus/candidates.json  [{repo, ini, board}]
// Code search caps each query at 1000 results and ~10 requests/minute, so we query per board and sleep.
import { execFileSync } from 'node:child_process';
import { writeFileSync, existsSync, readFileSync } from 'node:fs';

const BOARDS = ['esp32dev', 'esp32doit-devkit-v1', 'nodemcu-32s', 'wemos_d1_mini32', 'lolin32', 'esp32-s3-devkitc-1',
  'esp32-c3-devkitm-1', 'lolin_s3', 'lolin_c3_mini', 'esp32-s3-devkitm-1', 'seeed_xiao_esp32c3', 'seeed_xiao_esp32s3', 'upesy_wroom', 'az-delivery-devkit-v4'];
const PAGES = Number(process.env.PAGES || 2);
const out = 'corpus/candidates.json';
const seen = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : [];
const have = new Set(seen.map(c => c.repo));
const sleep = ms => new Promise(r => setTimeout(r, ms));

for (const board of BOARDS) {
  for (let page = 1; page <= PAGES; page++) {
    let items = [];
    try {
      const res = execFileSync('gh', ['api', '-X', 'GET', 'search/code', '-f', `q="board = ${board}" filename:platformio.ini`, '-f', 'per_page=100', '-f', `page=${page}`,
        '--jq', '.items[] | [.repository.full_name, .path, .repository.fork] | @tsv'], { encoding: 'utf8' });
      items = res.trim().split('\n').filter(Boolean).map(l => l.split('\t'));
    } catch (e) { console.error(board, page, String(e.stderr || e).slice(0, 200)); await sleep(30000); continue; }
    for (const [repo, ini, fork] of items) {
      if (fork === 'true' || have.has(repo) || !/(^|\/)platformio\.ini$/.test(ini)) continue;
      have.add(repo);
      seen.push({ repo, ini, board });
    }
    console.log(board, page, items.length, 'total', seen.length);
    writeFileSync(out, JSON.stringify(seen, null, 1));
    if (items.length < 100) break;
    await sleep(7000);
  }
}
