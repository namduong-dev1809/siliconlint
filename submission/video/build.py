"""Build the SiliconLint demo video: edge-tts narration over site screenshots, burned-in subtitles.

Usage (from the repo root, site served on :8326):
  node submission/video/shoot.mjs
  ~/.venvs/whisper/bin/python submission/video/build.py
Numbers in submission/narration.md ({name}) are filled from data/*.json, so the video says what the site says.
Output: submission/video/out/siliconlint.mp4 (1920x1080).
"""
import json
import os
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = ROOT / "submission/video"
FRAMES, VOICE, OUT = HERE / "frames", HERE / "voice", HERE / "out"
TTS = Path.home() / ".venvs/whisper/bin/edge-tts"
VOICE_NAME, RATE = "en-US-AndrewNeural", "+0%"
W, H, FPS, TAIL, FADE = 1920, 1080, 30, 0.5, 0.4

# Screenshots per narration part, shown in order and split evenly over the part.
SHOTS = {
    1: ["01-overview"], 2: ["02-check"], 3: ["03-check-findings", "04-check-map"], 4: ["05-autofix"],
    5: ["06-llm", "07-llm-rows"], 6: ["08-repos", "09-repos-table"], 7: ["10-method-precision", "11-method-rules"],
    8: ["01-overview"],
}


def numbers() -> dict:
    bench = json.loads((ROOT / "data/bench.json").read_text())["summary"]
    audit = json.loads((ROOT / "data/audit.json").read_text())
    kind = {k["kind"]: k for k in bench["byKind"]}
    ho = audit["precision"]["heldout"]
    return {
        "scratch_crit": kind["new"]["withCritical"], "scratch_n": kind["new"]["sketches"],
        "wifi_crit": kind["add-wifi"]["withCritical"], "wifi_n": kind["add-wifi"]["sketches"],
        "wifi_fixed": kind["add-wifi"]["repairedClean"], "wifi_tries": kind["add-wifi"]["repairAttempts"],
        "audited": audit["summary"]["audited"], "ho_real": ho["reposWithRealBug"], "ho_flagged": ho["flaggedRepos"],
    }


def parts() -> list[str]:
    text = (ROOT / "submission/narration.md").read_text()
    bodies = re.split(r"^## \d+ · .*$", text, flags=re.M)[1:]
    vals = numbers()
    return [b.strip().format(**vals) for b in bodies]


def run(*args: str) -> None:
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


def duration(path: Path) -> float:
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                                check=True, capture_output=True, text=True).stdout)


def srt_time(t: float) -> str:
    ms = round(t * 1000)
    return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"


def parse_srt(path: Path) -> list[tuple[float, float, str]]:
    def secs(s: str) -> float:
        h, m, rest = s.replace(",", ".").split(":")
        return int(h) * 3600 + int(m) * 60 + float(rest)
    cues = []
    for block in path.read_text().strip().split("\n\n"):
        lines = block.strip().splitlines()
        if len(lines) >= 3 and "-->" in lines[1]:
            a, b = (x.strip() for x in lines[1].split("-->"))
            cues.append((secs(a), secs(b), " ".join(lines[2:])))
    return cues


def segment(n: int, length: float) -> Path:
    """Silent clip for part n: its screenshots with a slow zoom, crossfaded."""
    shots = SHOTS[n]
    each = length / len(shots) + (FADE if len(shots) > 1 else 0)
    clips = []
    for i, name in enumerate(shots):
        clip = OUT / f"seg{n}_{i}.mp4"
        frames = int(each * FPS) + 1
        zoom = f"zoompan=z='min(1+0.00025*on,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={W}x{H}:fps={FPS}"
        run("-loop", "1", "-i", str(FRAMES / f"{name}.png"), "-vf", f"scale={W * 2}:{H * 2},{zoom},format=yuv420p",
            "-t", f"{each:.3f}", "-r", str(FPS), "-c:v", "libx264", "-preset", "veryfast", str(clip))
        clips.append(clip)
    if len(clips) == 1:
        return clips[0]
    out = OUT / f"seg{n}.mp4"
    inputs = sum((["-i", str(c)] for c in clips), [])
    chain, prev, offset = [], "[0:v]", 0.0
    for i in range(1, len(clips)):
        offset += each - FADE
        tag = f"[v{i}]"
        chain.append(f"{prev}[{i}:v]xfade=transition=fade:duration={FADE}:offset={offset:.3f}{tag}")
        prev = tag
    run(*inputs, "-filter_complex", ";".join(chain), "-map", prev, "-t", f"{length:.3f}", "-c:v", "libx264", "-preset", "veryfast", str(out))
    return out


def main() -> None:
    VOICE.mkdir(exist_ok=True)
    OUT.mkdir(exist_ok=True)
    os.chdir(OUT)  # the subtitles filter takes a bare file name
    texts = parts()
    assert len(texts) == len(SHOTS), f"{len(texts)} narration parts, {len(SHOTS)} shot groups"
    segs, audio, cues, t = [], [], [], 0.0
    for n, text in enumerate(texts, 1):
        mp3, srt = VOICE / f"part{n}.mp3", VOICE / f"part{n}.srt"
        (VOICE / f"part{n}.txt").write_text(text)
        subprocess.run([str(TTS), "-v", VOICE_NAME, f"--rate={RATE}", "-t", text, "--write-media", str(mp3), "--write-subtitles", str(srt)], check=True)
        length = duration(mp3) + TAIL
        wav = OUT / f"part{n}.wav"
        run("-i", str(mp3), "-af", f"apad=pad_dur={TAIL}", "-ar", "48000", "-ac", "2", "-t", f"{length:.3f}", str(wav))
        segs.append(segment(n, length))
        audio.append(wav)
        cues += [(t + a, t + b, s) for a, b, s in parse_srt(srt)]
        t += length
        print(f"part {n}: {length:.1f}s")
    (OUT / "list.txt").write_text("".join(f"file '{p.name}'\n" for p in segs))
    (OUT / "alist.txt").write_text("".join(f"file '{p.name}'\n" for p in audio))
    run("-f", "concat", "-safe", "0", "-i", str(OUT / "list.txt"), "-c", "copy", str(OUT / "video.mp4"))
    run("-f", "concat", "-safe", "0", "-i", str(OUT / "alist.txt"), "-c:a", "pcm_s16le", str(OUT / "voice.wav"))
    (OUT / "subs.srt").write_text("".join(f"{i}\n{srt_time(a)} --> {srt_time(b)}\n{s}\n\n" for i, (a, b, s) in enumerate(cues, 1)))
    style = "FontName=DejaVu Sans,FontSize=12,PrimaryColour=&H00FFFFFF,BackColour=&H99000000,BorderStyle=4,Outline=0,MarginV=28"
    run("-i", str(OUT / "video.mp4"), "-i", str(OUT / "voice.wav"), "-vf", f"subtitles=subs.srt:force_style='{style}'",
        "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-c:a", "aac", "-b:a", "160k", "-shortest", str(OUT / "siliconlint.mp4"))
    total = duration(OUT / "siliconlint.mp4")
    print(f"total {total:.1f}s")
    assert total <= 180, "video over 3 minutes"


if __name__ == "__main__":
    main()
