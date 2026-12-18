"""Narration per scene with word timings (edge-tts WordBoundary), for the recorded-demo video.

Usage: ~/.venvs/whisper/bin/python submission/video/voice.py
Output: submission/video/rec/voice-N.mp3 and words-N.json ([{"t": start_s, "d": dur_s, "w": word}]).
"""
import asyncio
import json
from pathlib import Path

import edge_tts

from build import VOICE_NAME, parts

OUT = Path(__file__).resolve().parent / "rec"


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
    (OUT / f"words-{n}.json").write_text(json.dumps(words))
    print(n, f"{words[-1]['t'] + words[-1]['d']:.1f}s", len(words), "words")


async def main() -> None:
    OUT.mkdir(exist_ok=True)
    for n, text in enumerate(parts(), 1):
        await one(n, text)


asyncio.run(main())
