# Devpost draft: SiliconLint (FRONTIER//26, SHIP track)

Numbers below match data/*.json at commit time. Re-check them against the live site before pasting.

**Tagline:** A datasheet-backed checker that catches ESP32 pin bugs the compiler never sees, in your browser.

## Inspiration

I study embedded systems and IoT. The bugs that cost me the most hours on ESP32 boards were never compile errors. A relay that never switched because GPIO 34 has no output driver. A soil sensor that read fine on the bench and returned nothing once Wi-Fi came up, because GPIO 26 is on ADC2 and the Wi-Fi driver takes ADC2. A board that would not boot because an LED held GPIO 12 high at reset. Every one of those rules is in Espressif's datasheet. None of them is checked by the compiler, and AI coding assistants now write a lot of this code.

## What it does

SiliconLint reads Arduino, PlatformIO or ESP-IDF source for the ESP32, ESP32-S3 and ESP32-C3. It follows `#define`, `const`, `constexpr`, enums, PlatformIO `-D` flags, Arduino aliases (`A0`, `SDA`), const arrays and helper-function parameters down to the real GPIO number. Then it checks each pin use against 14 rules taken from Espressif's datasheets and ESP-IDF docs: pins that do not exist on that chip, SPI flash pins, input-only pins driven as outputs, ADC2 reads while Wi-Fi is on, pins without ADC, DAC or touch, plus warnings for boot straps, UART0, USB-JTAG, PSRAM and two peripherals sharing a pin.

Each finding says what breaks in plain words, shows the trace from the name to the number, and cites its source. Auto-fix picks free pins that satisfy every role a pin plays (ADC1 for analog under Wi-Fi, an output-capable pin for a relay), rewrites the definitions, and runs the checker again so you can see the fix is clean before you rewire. A "Copy AI fix prompt" button hands the findings to whatever assistant you use.

Everything runs in the browser; code never leaves the page. The same engine is a Node CLI that exits with code 1 on any critical finding, so it can gate CI.

## How I built it

- **Engine:** plain ES modules with no dependencies, so one codebase runs in Node and the browser. A sanitizer blanks comments and strings while keeping line numbers, a small recursive-descent evaluator handles casts, shifts and arithmetic, and the extractor knows where the pin goes in 28 Arduino and ESP-IDF calls, 17 library constructors, the Wire/SPI/Serial begin methods and the ESP-IDF config struct fields. A name with two different definitions is left unresolved instead of guessed.
- **Chip facts:** every rule cites a line in `research/esp32-facts.md`, which was checked against the ESP32, S3 and C3 datasheets, the ESP-IDF GPIO pages, esptool's boot-mode page and the arduino-esp32 3.3.12 variant headers.
- **GitHub audit:** about 2,100 PlatformIO projects found through GitHub code search, seeded shuffle, two disjoint samples of 600. I tuned the rules on the first (dev) sample and froze them in a commit before cloning the second (held-out) sample. Every critical finding in both was checked by hand against the source.
- **LLM benchmark:** three models (Gemini 4 Neon, Gemini 4 Hydrogen, Claude Sonnet 5.5, all through the Antigravity CLI) wrote sketches from scratch, added Wi-Fi to working sketches, and ported sketches to the S3 or C3. Every answer was linted; answers with findings got one repair round that showed the model only SiliconLint's findings.
- **Site:** static HTML, CSS and JS with no framework.

## Results (measured)

- Held-out GitHub sample: 387 projects audited, 24 critical findings, 16 real on hand review. 10 of the 11 flagged projects had at least one real pin bug: flash pins driven as LEDs, I2C on a GPIO the S3 does not have, outputs on input-only pins. Across both samples, 771 projects were audited.
- The 8 held-out false alarms had two causes: pins defined only under an `#ifdef` for a different board (5), and stale copies of `main.cpp` left in `src/` (3). I left both unfixed, because fixing them after looking at the held-out set would turn it into a second dev set. They are listed on the site as known limits.
- LLM benchmark: written from scratch, 0 of 112 sketches had a critical pin bug, so the models choose safe pins when they choose. Asked to add Wi-Fi to a working sketch that reads an ADC2 pin, they kept the pin in 12 of 41 answers, and SiliconLint's findings got all 11 repaired answers clean in one round (the twelfth got no repair round: Claude Sonnet hit its API quota, which also left it at 32 of 40 from-scratch tasks and 19 of 20 edit tasks). Those tasks were built to contain that trap, so the rate measures how often a model notices it.

## Challenges

The first version of the rules looked fine on hand-written tests and was wrong on real code: 17 of 30 critical findings on the dev sample were false. Most came from vendored multi-board SDKs inside `lib/`, `tone(800, 20)` member functions read as pin numbers, and `randomSeed(analogRead(0))`, which reads a floating pin on purpose. Fixing those taught me to keep a frozen held-out set; without it I would have reported 100% precision from the set I tuned on.

The benchmark result also surprised me. I expected models to pick bad pins from scratch, and they mostly did not. The failures showed up only when a model edited code that already worked, which is how people use assistants on real projects.

## What I learned

Static checks on embedded code are easy to build and hard to make precise. Constant propagation, scoping and preprocessor branches decide whether a finding is real, and a held-out sample is the only honest way to report precision.

## What's next

- Evaluate `#ifdef` branches with the board's build flags, the largest source of false alarms.
- Treat files that cannot link (a second `setup()`) as outside the build.
- More chips (ESP32-S2, C6, H2) once their facts are checked against the datasheets.
- A GitHub Action wrapper around the CLI.

## Built with

JavaScript (ES modules), Node.js, HTML/CSS, GitHub code search API, Espressif datasheets and ESP-IDF documentation.

## AI and data disclosure

- Built with Claude Code (Claude Opus 5.5). Ideas were stress-tested with Gemini through the Antigravity CLI.
- Benchmark sketches were generated by Gemini 4 Neon, Gemini 4 Hydrogen and Claude Sonnet 5.5 via the Antigravity CLI; raw responses are in `bench/out/`.
- The GitHub audit reads public repositories at a fixed commit; the site links to each finding at that commit. Hand-review labels are in `corpus/labels.json`.
- Chip facts come from Espressif documents, not from a model.

## Links (fill in)

- Demo: https://namduong-dev1809.github.io/siliconlint/
- Repo: https://github.com/namduong-dev1809/siliconlint
- Video: https://youtu.be/HNyC0Ya7UtQ (uploaded; must be set to Public in YouTube Studio)
