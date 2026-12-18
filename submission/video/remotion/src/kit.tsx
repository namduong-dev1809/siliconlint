// Shared pieces for the v3 video: palette (same as the site), part clock, captions, chapter pill, LIVE stage with a scripted camera.
import React, { createContext, useContext } from "react";
import { AbsoluteFill, Easing, OffthreadVideo, interpolate, staticFile } from "remotion";
import { loadFont as loadSerif } from "@remotion/google-fonts/SourceSerif4";
import { loadFont as loadSans } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

export const serif = loadSerif("normal", { weights: ["700", "800"], subsets: ["latin"] }).fontFamily;
export const sans = loadSans("normal", { weights: ["500", "600", "800"], subsets: ["latin"] }).fontFamily;
export const mono = loadMono("normal", { weights: ["500", "700"], subsets: ["latin"] }).fontFamily;

export const C = { paper: "#f7f4ee", card: "#fffdf9", ink: "#1c1a17", mute: "#6b655c", line: "#ddd5c7", crit: "#b42318", critBg: "#fde8e6", warn: "#a15c07", warnBg: "#fdf1dc", good: "#1e6b3a", goodBg: "#e2f2e7", blue: "#1f5f99" };
export const FPS = 30;

export type Word = { t: number; d: number; w: string };
type Rect = [number, number, number, number];
export type LiveData = {
  lag: number; length: number;
  moves: { t: number; x: number; y: number }[];
  clicks: { t: number; x: number; y: number; name: string }[];
  marks: Record<string, { t: number; rect: Rect }>;
};
export type PartData = { n: number; frames: number; lag: number; words: Word[]; live?: LiveData };
export type VData = typeof import("../../rec/vdata.json");

type Ctx = { t: number; part: PartData; data: VData };
export const PartCtx = createContext<Ctx>(null as unknown as Ctx);
export const usePart = () => useContext(PartCtx);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
// Start time (s, part clock) of the k-th occurrence of a narration word. Throws when the word is gone, so a script edit cannot silently desync.
export const wt = (words: Word[], w: string, k = 0): number => {
  const h = words.filter((x) => norm(x.w) === norm(w));
  if (!h[k]) throw new Error(`word "${w}" #${k} not in narration`);
  return h[k].t;
};
export const useW = () => {
  const { part } = usePart();
  return (w: string, k = 0) => wt(part.words, w, k);
};

const ease = Easing.bezier(0.33, 1, 0.68, 1);
// 0 -> 1 over d seconds starting at t0.
export const prog = (t: number, t0: number, d = 0.4) => ease(Math.max(0, Math.min(1, (t - t0) / d)));
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// Show children while from <= t < to (part clock); 200 ms fade-in for graphics.
export const Seg: React.FC<{ from: number; to?: number; fade?: boolean; children: React.ReactNode }> = ({ from, to = 1e9, fade = true, children }) => {
  const { t } = usePart();
  if (t < from || t >= to) return null;
  const o = fade ? clamp01((t - from) / 0.2) : 1;
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

export const Pill: React.FC<{ label: string }> = ({ label }) => (
  <div style={{ position: "absolute", left: 24, top: 8, height: 28, padding: "0 14px", display: "flex", alignItems: "center", gap: 8, border: `2px solid ${C.ink}`, borderRadius: 16,
    background: C.card, fontFamily: sans, fontWeight: 800, fontSize: 17, letterSpacing: 1.4, textTransform: "uppercase", color: C.ink }}>
    <span style={{ width: 10, height: 10, borderRadius: 5, background: C.crit }} />{label}
  </div>
);

// 2-4 word chunks; a pause before the next word marks a sentence or clause end (WordBoundary text has no punctuation).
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
export const Caption: React.FC = () => {
  const { t, part } = usePart();
  const c = chunks(part.words).find((g) => t >= g[0].t && t < g[g.length - 1].t + g[g.length - 1].d + 0.25);
  if (!c) return null;
  return (
    <div style={{ position: "absolute", bottom: 80, width: "100%", textAlign: "center" }}>
      <span style={{ fontFamily: sans, fontWeight: 800, fontSize: 48, color: "#fff", background: "rgba(28,26,23,.9)", padding: "8px 26px", borderRadius: 12 }}>
        {c.map((w) => w.w).join(" ")}
      </span>
    </div>
  );
};

// ---------- LIVE stage ----------
export const SRC_W = 2560, SRC_H = 1344;
const FX = 110, FY = 40, FW = 1700, FH = Math.round((SRC_H * FW) / SRC_W);
const MAX_ZOOM = 1.8;
type Cam = { x: number; y: number; z: number };
const FULL: Cam = { x: 0, y: 0, z: 1 };
// Hard cuts between framings (no easing, no pans). rect = recorded element name(s); z = fixed zoom, else fit the element (max 1.8x).
export type CamMove = { t: number; rect?: string | string[]; z?: number; yMin?: number };
const unionR = (rs: Rect[]): Rect => {
  const x0 = Math.min(...rs.map((r) => r[0])), y0 = Math.min(...rs.map((r) => r[1]));
  const x1 = Math.max(...rs.map((r) => r[0] + r[2])), y1 = Math.max(...rs.map((r) => r[1] + r[3]));
  return [x0, y0, x1 - x0, y1 - y0];
};
const camFor = (rect: Rect, zFixed?: number, yMin = 0): Cam => {
  const [rx, ry, rw, rh] = rect;
  const z = zFixed ?? Math.max(1, Math.min(MAX_ZOOM, 0.9 * Math.min(SRC_W / rw, SRC_H / rh)));
  const vw = SRC_W / z, vh = SRC_H / z;
  return { z, x: Math.max(0, Math.min(SRC_W - vw, rx + rw / 2 - vw / 2)), y: Math.max(yMin, Math.min(SRC_H - vh, ry + rh / 2 - vh / 2)) };
};
const camAt = (moves: CamMove[], live: LiveData, t: number): Cam => {
  let cur = FULL;
  for (const m of moves) {
    if (m.t > t) break;
    if (!m.rect) { cur = FULL; continue; }
    const names = Array.isArray(m.rect) ? m.rect : [m.rect];
    cur = camFor(unionR(names.map((k) => live.marks[k].rect)), m.z, m.yMin);
  }
  return cur;
};

export type Box = { rect: string | Rect | string[]; t0: number; t1: number; color?: string; label?: string; labelIn?: boolean };
const union = (rs: Rect[]): Rect => {
  const x0 = Math.min(...rs.map((r) => r[0])), y0 = Math.min(...rs.map((r) => r[1]));
  const x1 = Math.max(...rs.map((r) => r[0] + r[2])), y1 = Math.max(...rs.map((r) => r[1] + r[3]));
  return [x0, y0, x1 - x0, y1 - y0];
};

export type Pin = { x: number; y: number; t0: number; t1: number; node: React.ReactNode }; // x,y = centre in clip px
export const LiveStage: React.FC<{ clip: string; moves?: CamMove[]; boxes?: Box[]; pins?: Pin[] }> = ({ clip, moves = [], boxes = [], pins = [] }) => {
  const { t, part } = usePart();
  const live = part.live!;
  const cam = camAt(moves, live, t);
  const vw = SRC_W / cam.z, s = FW / vw;
  const X = (x: number) => (x - cam.x) * s, Y = (y: number) => (y - cam.y) * s;
  const resolve = (r: Box["rect"]): Rect => (typeof r === "string" ? live.marks[r].rect : typeof r[0] === "string" ? union((r as string[]).map((k) => live.marks[k].rect)) : (r as Rect));
  const mv = [...live.moves].filter((m) => m.t <= t).pop();
  const click = [...live.clicks].reverse().find((c) => c.x > 0 && c.t <= t && t - c.t < 0.5);
  const cp = click ? (t - click.t) / 0.5 : 0;
  return (
    <>
      <div style={{ position: "absolute", left: FX, top: FY, width: FW, height: FH, overflow: "hidden", borderRadius: 10, boxShadow: `0 0 0 2px ${C.ink}, 0 10px 30px rgba(28,26,23,.18)`, background: C.paper }}>
        <div style={{ position: "absolute", width: SRC_W, height: SRC_H, transformOrigin: "0 0", transform: `scale(${s}) translate(${-cam.x}px, ${-cam.y}px)` }}>
          <OffthreadVideo src={staticFile(clip)} muted style={{ width: SRC_W, height: SRC_H }} />
        </div>
        {boxes.map((b, i) => {
          const o = Math.min(prog(t, b.t0, 0.25), 1 - prog(t, b.t1 - 0.2, 0.2));
          if (o <= 0.01) return null;
          const [rx, ry, rw, rh] = resolve(b.rect);
          const col = b.color ?? C.crit;
          const x = X(rx) - 6, y = Y(ry) - 4, w = rw * s + 12, h = rh * s + 8;
          return (
            <div key={i} style={{ position: "absolute", left: x, top: y, width: w, height: h, border: `5px solid ${col}`, borderRadius: 8, background: `${col}14`, opacity: o }}>
              {b.label && (
                <span style={{ position: "absolute", right: 14, top: b.labelIn ? 8 : y < 60 ? h + 6 : -58, padding: "2px 14px", fontFamily: sans, fontWeight: 800, fontSize: 32, lineHeight: "40px", color: "#fff", background: col, borderRadius: 10, whiteSpace: "nowrap" }}>
                  {b.label}
                </span>
              )}
            </div>
          );
        })}
        {pins.map((p, i) => t >= p.t0 && t < p.t1 && (
          <div key={`p${i}`} style={{ position: "absolute", left: X(p.x), top: Y(p.y), transform: "translate(-50%,-50%)", opacity: prog(t, p.t0, 0.4) }}>{p.node}</div>
        ))}
        {mv && (
          <>
            {click && <div style={{ position: "absolute", left: X(click.x) - 36 * cp - 8, top: Y(click.y) - 36 * cp - 8, width: 16 + 72 * cp, height: 16 + 72 * cp, borderRadius: "50%", border: `4px solid ${C.crit}`, opacity: 1 - cp }} />}
            <svg width="34" height="34" viewBox="0 0 24 24" style={{ position: "absolute", left: X(mv.x) - 4, top: Y(mv.y) - 2, filter: "drop-shadow(0 2px 3px rgba(0,0,0,.35))" }}>
              <path d="M4 2 L4 20 L9 15 L12.5 22 L15.5 20.5 L12 13.5 L19 13.5 Z" fill="#111" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          </>
        )}
      </div>
    </>
  );
};

export const fade = (t: number, a: number, b: number) => interpolate(t, [a, a + 0.2, b - 0.2, b], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

// Source px (2560x1344 clip) -> output px at the full (1x) view.
export const toScreen = (x: number, y: number) => ({ x: FX + (x * FW) / SRC_W, y: FY + (y * FW) / SRC_W });
