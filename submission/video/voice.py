"""Narration per scene with word timings (edge-tts WordBoundary), for the recorded-demo video.

Usage: ~/.venvs/whisper/bin/python submission/video/voice.py
Output: submission/video/rec/voice-N.mp3 and words-N.json ([{"t": start_s, "d": dur_s, "w": word}]).
"""
import asyncio
import json
import re
import subprocess
from pathlib import Path

import edge_tts

from build import VOICE_NAME, parts

OUT = Path(__file__).resolve().parent / "rec"

# Silence so a headline number stays on screen: part -> [(word, occurrence, seconds inserted after that word)]; END = seconds appended at the end.
PAUSES = {5: [("41", 0, 1.2)]}
END = {5: 0.7}


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def pad(n: int, words: list, mp3: Path) -> list:
    """Insert silence after chosen words (audio and word timings) and at the end."""
    cuts = []
    for w, k, secs in PAUSES.get(n, []):
        hits = [x for x in words if norm(x["w"]) == norm(w)]
        cuts.append((hits[k]["t"] + hits[k]["d"] + 0.05, secs))
    end = END.get(n, 0)
    if not cuts and not end:
        return words
    cuts.sort()
    parts, prev, shift = [], 0.0, 0.0
    chunks = []
    for t, secs in cuts:
        chunks.append(f"[0:a]atrim={prev}:{t},asetpts=PTS-STARTPTS[a{len(chunks)}]")
        chunks.append(f"anullsrc=r=24000:cl=mono,atrim=0:{secs}[s{len(chunks)}]")
        prev = t
    labels = []
    for i, (t, secs) in enumerate(cuts):
        labels += [f"[a{2 * i}]", f"[s{2 * i + 1}]"]
    chunks.append(f"[0:a]atrim={prev},asetpts=PTS-STARTPTS[tail]")
    labels.append("[tail]")
    if end:
        chunks.append(f"anullsrc=r=24000:cl=mono,atrim=0:{end}[endpad]")
        labels.append("[endpad]")
    chunks.append("".join(labels) + f"concat=n={len(labels)}:v=0:a=1[out]")
    tmp = mp3.with_suffix(".pad.mp3")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp3), "-filter_complex", ";".join(chunks), "-map", "[out]", "-ar", "24000", str(tmp)], check=True)
    tmp.replace(mp3)
    out = []
    for x in words:
        add = sum(secs for t, secs in cuts if x["t"] >= t - 0.04)
        out.append({**x, "t": x["t"] + add})
    return out


async def one(n: int, text: str) -> None:
    com = edge_tts.Communicate(text, VOICE_NAME, boundary="WordBoundary")
    audio, words = bytearray(), []
    async for chunk in com.stream():
        if chunk["type"] == "audio":
            audio += chunk["data"]
        elif chunk["type"] == "WordBoundary":
            words.append({"t": chunk["offset"] / 1e7, "d": chunk["duration"] / 1e7, "w": chunk["text"]})
    assert words, f"part {n}: no word boundaries"
    (OUT / f"voice-{n}.mp3").write_bytes(audio)
    words = pad(n, words, OUT / f"voice-{n}.mp3")
    (OUT / f"words-{n}.json").write_text(json.dumps(words))
    print(n, f"{words[-1]['t'] + words[-1]['d'] + END.get(n, 0):.1f}s", len(words), "words")


async def main() -> None:
    OUT.mkdir(exist_ok=True)
    for n, text in enumerate(parts(), 1):
        await one(n, text)


asyncio.run(main())
