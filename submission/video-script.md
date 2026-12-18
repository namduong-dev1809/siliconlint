# Video v3 script (scene types, per Video rules in ../../CLAUDE.md)

Narration: `narration.md` (numbers filled from data/*.json by build.py). Voice: edge-tts en-US-AndrewNeural, `video/voice.py`.
Pipeline: `video/prep.mjs` (data -> rec/vdata.json), `video/record3.mjs` (LIVE clips, :98 / 9234 / 8766), `video/remotion` (composition), render to `video/out/siliconlint-v3.mp4`.

| Time | Part | Type | What the judge learns |
|---|---|---|---|
| 0:00-0:19 | 1 hook | LIVE | Code compiles, real Check flags GPIO34 / GPIO26 / GPIO12 with the offending lines |
| 0:19-0:27 | 1 | GRAPHIC | 12 of 41 add-Wi-Fi answers kept a pin Wi-Fi breaks |
| 0:27-0:33 | 2 | LIVE | Chip select ESP32 / S3 / C3 re-runs the real check |
| 0:33-0:45 | 2 | DIAGRAM | sketch -> constants -> pin uses -> 14 rules (source) -> findings |
| 0:45-1:00 | 3 | LIVE | trace + source on a finding (one zoom, whole card), each finding tied to its line |
| 1:00-1:15 | 4 | LIVE | Auto-fix diff, Apply, clean re-check |
| 1:15-1:41 | 5 | GRAPHIC + DIAGRAM | 0/112 from scratch, 12/41 add Wi-Fi, write/lint/repair loop 11/11 |
| 1:41-2:05 | 6 | GRAPHIC | 771 audited, tune/freeze/held-out flow, 10/11 real |
| 2:05-2:17 | 7 | GRAPHIC | 16 real / 8 false, real CLI run, exit code 1 |
| 2:17-2:23 | 8 | GRAPHIC | tagline |
| 2:23-2:27 | outro | GRAPHIC | links |
