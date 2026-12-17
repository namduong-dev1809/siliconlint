# SiliconLint

**Code that compiles is not code that boots.**

SiliconLint is a static checker for ESP32, ESP32-S3 and ESP32-C3 firmware (Arduino, PlatformIO, ESP-IDF). It reads the C/C++ source, follows `#define`, `const`, `constexpr`, enums, PlatformIO `-D` flags, const arrays and helper-function parameters down to the real GPIO number, and checks every pin use against the chip's datasheet. It reports pins the chip cannot use that way (flash pins, input-only pins driven as outputs, ADC2 reads while Wi-Fi is on, GPIOs that do not exist on that chip), warns about boot straps and USB/UART0 pins, then moves the bad pins to free ones and checks the fix again.

It runs in the browser (nothing leaves the page) and as a Node CLI.

## Try it

- Web: open `index.html` through any static server, e.g. `python3 -m http.server` and go to `http://localhost:8000/#/check`.
- CLI (Node 20+, no dependencies):

```bash
node cli/siliconlint.mjs path/to/platformio-project
node cli/siliconlint.mjs --chip esp32s3 sketch.ino --json
```

The CLI reads the board from `platformio.ini`; `--chip` overrides it. Exit code 1 if any critical finding, so it can gate CI.

## What it checks

14 rules, each with its source in [`research/esp32-facts.md`](research/esp32-facts.md) (Espressif datasheets, ESP-IDF GPIO docs, the arduino-esp32 board variants). Critical rules: `NO_SUCH_GPIO`, `FLASH_PIN`, `INPUT_ONLY_DRIVEN`, `ADC2_WITH_WIFI`, `NOT_ADC_PIN`, `NOT_DAC_PIN`, `NOT_TOUCH_PIN`. Warnings depend on the circuit or module (boot straps, PSRAM pins on PSRAM boards, UART0, USB-JTAG, two peripherals on one pin). The Method page of the site lists them all.

## Evidence

**GitHub audit.** Two disjoint seeded random samples of public PlatformIO projects whose `platformio.ini` names one ESP32/S3/C3 board. Rules were tuned on the dev sample and frozen (commit `239f859`) before the held-out sample was cloned. Every critical finding was checked by hand against the source (`corpus/labels.json`).

| Sample | Projects audited | Critical findings | Real | Flagged projects with a real bug |
|---|---|---|---|---|
| Held-out | 387 | 24 | 16 (67%) | 10 of 11 |
| Dev (tuned on it) | 384 | 14 | 14 | 8 of 8 |

Held-out false alarms: 5 from pins defined only under an `#ifdef` for another board, 3 from stale copies of `main.cpp` left in `src/`. Both are listed as known limits and were not "fixed" after seeing the held-out set. One dev-set false alarm (a parameter traced through the wrong `begin()`) was fixed after review; that fix changed no held-out finding.

**LLM benchmark.** Three models (through the Antigravity CLI) wrote ESP32 sketches from scratch, added Wi-Fi to working sketches, and ported sketches to the S3/C3. See the LLM page of the site and `data/bench.json`; raw responses are in `bench/out/`. From scratch the models chose safe pins. Asked to add Wi-Fi to a working sketch that reads an ADC2 pin, some models kept the pin. Those tasks were built to contain that trap, so the rate measures how often a model notices it, not how common it is.

## Layout

```
engine/   rules, chip tables, extractor, auto-fix (plain ES modules, Node + browser)
ui/       static site
cli/      Node CLI and PlatformIO project loader
corpus/   GitHub sampling, audit and hand labels
bench/    LLM prompts, runner, scorer
data/     generated JSON the site reads
research/ chip facts with sources, contest notes
```

Tests: `npm test`.

## Known limits

- No full C preprocessor: `#ifdef` branches are not evaluated. A name with two definitions is left unresolved; a pin defined once under an `#ifdef` for another board is still checked.
- Every source file in `src/` is assumed to be built.
- Runtime values and parameters of class methods called through an object are not followed. The tool reports how many pin uses it resolved.
- Strap, PSRAM and conflict findings depend on the circuit; they are warnings, never critical.
- Only ESP32, ESP32-S3 and ESP32-C3. No ADC2/Wi-Fi rule on the C3: we did not find it stated in the sources used.

## AI use

Built with Claude Code (Claude Opus 5.5). Ideas were stress-tested with Gemini through the Antigravity CLI. The benchmark sketches were written by the models named on the LLM page. Chip facts were checked against Espressif documents, not taken from a model.
