# Notes (facts for the write-up; every number here was measured)

## GitHub corpus
- Candidates: 2,115 PlatformIO repos from GitHub code search (`"board = <x>" filename:platformio.ini`, 14 board ids, 2 pages each, forks skipped). Code search ranks by "best match", so this is not a uniform sample of all ESP32 projects.
- Seeded shuffle (seed 2612). Sample A = first 600 (dev set). Sample B = next 600 (held-out).
- A: 600 cloned, 384 audited, 216 skipped (215: platformio.ini names boards of more than one chip family or an unsupported one; 1: no sources).
- Audit scope: the project's own sources. lib/, vendor/, third_party/, external/, managed_components/, test/, examples/ are skipped (decided on A, see below).

## Dev set A: tuning history
- v1 engine on A: 30 critical findings (per repo, rule, pin). Hand review: 13 real, 17 false.
  - 12 from one repo's vendored multi-board SDK (code for an S3 board inside a C3 project) → skip vendored dirs.
  - 1 from an AVR VGA driver inside lib/ → same fix.
  - 2 `tone(800, 20)` / `tone(freq)` member functions read as tone(pin) → numbers > 63 are not pins.
  - 1 `randomSeed(analogRead(0))` → info, not critical (reading a floating pin for noise is intended).
  - 1 deliberate flash WP-pin handling before deep sleep (`GPIO_SPIWP`) → info when the name says flash.
- v2 engine on A: 13 critical findings in 8 repos, all 13 real (see corpus/labels.json, set "dev"). This is tuned on A, so it is NOT a precision estimate.
- Engine frozen at commit 239f859 before looking at B; later changes (arrays, helper params, SPI CS) came from the LLM benchmark code, not from B.

## Held-out set B
- B: 600 cloned, 387 audited. Engine as of the commit before B was looked at (239f859 rules + array/param/SPI-CS support from the LLM bench).
- 24 critical findings in 11 repos. Hand review (corpus/labels.json, set "heldout-b"): 16 real, 8 false. 10 of 11 flagged repos have at least one real bug.
  - 5 false: 4wheeljive/FlowFields, pins defined only under `#ifdef` for an ESP32-P4 board config, project built for XIAO S3.
  - 3 false: stale copies of main.cpp in src/ (old_main.cpp, main(Pre-Segmentation).cpp) that define their own setup(); they cannot link with main.cpp.
  - By rule: FLASH_PIN 10/12, NO_SUCH_GPIO 4/8, INPUT_ONLY_DRIVEN 2/2, ADC2_WITH_WIFI 0/2.
- These two FP causes were NOT fixed: fixing after seeing B would make B a dev set. Listed as known limits instead.

## Dev-informed fix after B review
- Parameter expansion matched call sites by name only; CircuitSetup's `ENTER_DEBOUNCE=50` reached pinMode through another class's begin(). Fix: expand only free functions defined once, skip `obj.fn(` / `p->fn(` sites. Effect: A 15 → 14 critical (the FP), B 24 → 24 (unchanged).

## LLM benchmark
- Write-from-scratch prompts (bench/prompts.json, 40 tasks): Gemini 4 Neon medium had 0 critical findings in its first 29 sketches. Models choose ADC1 pins and avoid straps when asked to pick pins.
- Added edit tasks (bench/edit-tasks.json, 12): add Wi-Fi to a working analog sketch (pins valid without Wi-Fi), and port a classic ESP32 sketch to S3/C3 ("I will rewire to whatever pins you choose"). Base sketches lint clean on their original chip.

## Code review fixes (after the held-out review)
- code-reviewer found: autofix rewrote the first match on a line (could hit a string or another call), conflict-only moves, default bus pins in the remap pool, parameter shadowed by a global of the same name, loop/incremented variables treated as constants, C++14 digit separator, `p[0]` expanding to the whole array, spics as an i2s bus, range-for alias span, quadratic scans (240 KB file: 9.4 s → 0.24 s), missing facts-file entries for DAC/touch/UART0/aliases (now verified from datasheets and arduino-esp32 3.3.12 variants; S3/C3 SPI aliases added).
- Effect on audits: no critical finding changed in either sample; one held-out PIN_CONFLICT warning (spics) gone.

## Final LLM bench (18/12/2026)
- Claude Sonnet 5.5 via agy hit the 5-hour quota, then the weekly one (reset after the deadline). Final coverage: 32/40 scratch, 19/20 edit, e19 repair missing. Missing answers are excluded, not counted clean; the LLM page says so.
- Totals: scratch 0/112 critical; add-wifi 12/41 (Hydrogen 8/14, Sonnet 4/13, Neon 0/14), 11/11 repaired clean; port 0/18.
- History was rewritten before publishing (author set to the GitHub noreply address, internal planning notes removed); the rule-freeze commit is now 239f859, same content.

## Submitted (18/12/2026)
- Devpost: https://devpost.com/software/siliconlint (FRONTIER//26, SHIP prize category). Editable until 25/12/2026 11:45 GMT+7.
- Demo https://namduong-dev1809.github.io/siliconlint/ · Repo https://github.com/namduong-dev1809/siliconlint · Video https://youtu.be/ymGTLzXIpWw (v5, 18/12; v1 was https://youtu.be/HNyC0Ya7UtQ)
