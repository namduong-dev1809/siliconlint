// Recorded site clips with an easing camera that follows record.mjs focus events, a drawn cursor,
// 2-4 word captions from edge-tts word timings, and a link outro.
import React from "react";
import { AbsoluteFill, Audio, Easing, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { loadFont } from "@remotion/google-fonts/Inter";

const { fontFamily } = loadFont("normal", { weights: ["600", "800"], subsets: ["latin"] });

export const FPS = 30;
export const OUTRO = 4.5; // seconds
export const SCENES = [1, 2, 3, 4, 5, 6, 7, 8];
const SW = 2560, SH = 1440, W = 1920;
const MOVE = 0.7; // seconds per camera move
const MAX_ZOOM = 2.0;

type Ev = { t: number; type: "focus" | "reset" | "move" | "click"; x?: number; y?: number; rect?: [number, number, number, number] };
type Word = { t: number; d: number; w: string };
export type SceneData = { n: number; lag: number; length: number; frames: number; events: Ev[]; words: Word[] };
export type DemoProps = { scenes: SceneData[] };

type Cam = { cx: number; cy: number; z: number };
const FULL: Cam = { cx: SW / 2, cy: SH / 2, z: 1 };
const ease = Easing.bezier(0.65, 0, 0.35, 1);

const camFor = (e: Ev): Cam => {
  if (e.type === "reset" || !e.rect) return FULL;
  const [x, y, w, h] = e.rect;
  const z = Math.max(1, Math.min(MAX_ZOOM, 0.8 * Math.min(SW / w, SH / h)));
  return { cx: x + w / 2, cy: y + h / 2, z };
};

// Camera at time t: eases from the previous target to the latest one over MOVE seconds.
const camera = (events: Ev[], t: number): Cam => {
  const shots = events.filter((e) => e.type === "focus" || e.type === "reset");
  let from = FULL, to = FULL, start = -1;
  for (const e of shots) {
    if (e.t > t) break;
    from = start < 0 ? FULL : mix(from, to, ease(Math.min(1, (e.t - start) / MOVE)));
    to = camFor(e);
    start = e.t;
  }
  if (start < 0) return FULL;
  return mix(from, to, ease(Math.min(1, (t - start) / MOVE)));
};
const mix = (a: Cam, b: Cam, p: number): Cam => ({ cx: a.cx + (b.cx - a.cx) * p, cy: a.cy + (b.cy - a.cy) * p, z: a.z + (b.z - a.z) * p });

// Source-pixel window shown for a camera, kept inside the frame.
const view = (c: Cam) => {
  const vw = SW / c.z, vh = SH / c.z;
  const x0 = Math.max(0, Math.min(SW - vw, c.cx - vw / 2));
  const y0 = Math.max(0, Math.min(SH - vh, c.cy - vh / 2));
  return { x0, y0, k: W / vw };
};

const Cursor: React.FC<{ events: Ev[]; t: number; v: ReturnType<typeof view> }> = ({ events, t, v }) => {
  const moves = events.filter((e) => e.type === "move" && e.t <= t);
  if (!moves.length) return null;
  const m = moves[moves.length - 1];
  const px = (m.x! - v.x0) * v.k, py = (m.y! - v.y0) * v.k;
  const click = [...events].reverse().find((e) => e.type === "click" && e.t <= t && t - e.t < 0.5);
  const p = click ? (t - click.t) / 0.5 : 0;
  return (
    <>
      {click && (
        <div style={{ position: "absolute", left: px - 40 * p - 10, top: py - 40 * p - 10, width: 20 + 80 * p, height: 20 + 80 * p,
          borderRadius: "50%", border: "4px solid #c62828", opacity: 1 - p }} />
      )}
      <svg width="34" height="34" viewBox="0 0 24 24" style={{ position: "absolute", left: px - 4, top: py - 2, filter: "drop-shadow(0 2px 3px rgba(0,0,0,.35))" }}>
        <path d="M4 2 L4 20 L9 15 L12.5 22 L15.5 20.5 L12 13.5 L19 13.5 Z" fill="#111" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    </>
  );
};

// 2-4 word chunks. WordBoundary text has no punctuation, so a pause before the next word marks a sentence or clause end.
const chunks = (words: Word[]) => {
  const out: Word[][] = [];
  let cur: Word[] = [];
  words.forEach((w, i) => {
    cur.push(w);
    const next = words[i + 1];
    const pause = next ? next.t - (w.t + w.d) > 0.12 : true;
    if (cur.length >= 4 || pause) { out.push(cur); cur = []; }
  });
  if (cur.length) out.push(cur);
  return out;
};

const Caption: React.FC<{ words: Word[]; t: number }> = ({ words, t }) => {
  const c = chunks(words).find((g) => t >= g[0].t && t < g[g.length - 1].t + g[g.length - 1].d + 0.25);
  if (!c) return null;
  return (
    <div style={{ position: "absolute", bottom: 70, width: "100%", textAlign: "center" }}>
      <span style={{ fontFamily, fontWeight: 800, fontSize: 54, color: "#fff", background: "rgba(17,17,17,.82)", padding: "10px 26px", borderRadius: 14 }}>
        {c.map((w) => w.w).join(" ")}
      </span>
    </div>
  );
};

const Scene: React.FC<{ s: SceneData }> = ({ s }) => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const v = view(camera(s.events, t));
  const words = s.words.map((w) => ({ ...w, t: w.t + s.lag }));
  return (
    <AbsoluteFill style={{ background: "#f7f4ee", overflow: "hidden" }}>
      <div style={{ position: "absolute", width: SW, height: SH, transformOrigin: "0 0", transform: `scale(${v.k}) translate(${-v.x0}px, ${-v.y0}px)` }}>
        <OffthreadVideo src={staticFile(`scene-${s.n}.mp4`)} muted style={{ width: SW, height: SH }} />
      </div>
      <Cursor events={s.events} t={t} v={v} />
      <Caption words={words} t={t} />
      <Sequence from={Math.round(s.lag * FPS)}>
        <Audio src={staticFile(`voice-${s.n}.mp3`)} />
      </Sequence>
    </AbsoluteFill>
  );
};

const Outro: React.FC = () => {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 12], [0, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: "#111", color: "#fff", fontFamily, alignItems: "center", justifyContent: "center", opacity: o }}>
      <div style={{ fontSize: 110, fontWeight: 800 }}>Silicon<span style={{ color: "#e05a47" }}>Lint</span></div>
      <div style={{ fontSize: 40, fontWeight: 600, marginTop: 18, color: "#ddd" }}>Code that compiles is not code that boots.</div>
      <div style={{ fontSize: 38, fontWeight: 600, marginTop: 70, lineHeight: 1.6, textAlign: "center" }}>
        Try it: namduong-dev1809.github.io/siliconlint<br />Code: github.com/namduong-dev1809/siliconlint
      </div>
      <div style={{ fontSize: 26, marginTop: 50, color: "#999" }}>FRONTIER//26 · Voice: Microsoft Edge TTS (AndrewNeural)</div>
    </AbsoluteFill>
  );
};

export const Demo: React.FC<DemoProps> = ({ scenes }) => {
  let at = 0;
  return (
    <AbsoluteFill>
      {scenes.map((s) => {
        const from = at;
        at += s.frames;
        return (
          <Sequence key={s.n} from={from} durationInFrames={s.frames}>
            <Scene s={s} />
          </Sequence>
        );
      })}
      <Sequence from={at}>
        <Outro />
      </Sequence>
    </AbsoluteFill>
  );
};
