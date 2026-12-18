# Video narration (target under 2:40, voice en-US-AndrewNeural)

Numbers marked {like this} come from data/*.json and are filled in by build.py, so the script cannot drift from the site.

## 1 · overview
An ESP32 sketch can compile with zero warnings and still never work. Put a relay on GPIO 34 and it never switches, because that pin has no output driver. Read a sensor on GPIO 26 and it works on your desk, until you turn on Wi-Fi. The compiler can't see any of this. The datasheet can. AI-written code hits it too: {wifi_crit} of {wifi_n} answers that added Wi-Fi to a working sketch kept a pin that Wi-Fi breaks.

## 2 · check
SiliconLint is a static checker for ESP32, S3 and C3 firmware. Paste a sketch and it follows every define, const, enum and build flag down to the real GPIO number, then checks each pin use against fourteen rules taken from Espressif's datasheets.

## 3 · check-findings
Each finding says what breaks in plain words, shows the trace from the name to the number, and cites its source. Here: ADC2 read while Wi-Fi is on, a relay on an input-only pin, and a boot strap pin that can stop the module from booting.

## 4 · autofix
Auto-fix picks free pins that satisfy every role: ADC1 for the analog sensor, an output-capable pin for the relay. It rewrites the definitions, then runs the checker again on the result, so you see whether the fix is clean before you rewire anything.

## 5 · llm
Does this matter when an AI writes the code? We tested three models. Writing from scratch, they picked safe pins: {scratch_crit} of {scratch_n} sketches had a critical bug. But when we asked them to add Wi-Fi to a sketch that already works on an ADC2 pin, they kept the pin {wifi_crit} times out of {wifi_n}. That code compiles, and the analog reading fails once Wi-Fi is up. Given SiliconLint's findings, the models fixed {wifi_fixed} of {wifi_tries} in one round.

## 6 · repos
We also ran it on {audited} public ESP32 projects from GitHub. We tuned the rules on one random sample, froze them, then checked a second, held-out sample and verified every critical finding by hand. {ho_real} of {ho_flagged} flagged projects had a real bug: flash pins driven as LEDs, I2C on a GPIO the S3 doesn't have, outputs on input-only pins.

## 7 · method
The false alarms are listed too, with their causes, along with every rule's source and the tool's limits. The same engine runs as a command-line tool that fails a CI build on any critical finding.

## 8 · close
SiliconLint. Code that compiles is not code that boots. Check yours before you flash it.
