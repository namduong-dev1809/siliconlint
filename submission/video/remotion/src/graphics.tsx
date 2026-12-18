// Remotion-native GRAPHIC and DIAGRAM building blocks. All numbers come from vdata.json (prep.mjs, from data/*.json and the engine).
import React from "react";
import { C, clamp01, mono, prog, sans, serif, usePart } from "./kit";

// Everything lives in the safe area y 70..900 (captions sit at 920..1000).
export const Count: React.FC<{ value: number; t0: number; t1: number; of?: number; color?: string; size?: number; label: string; x: number; y: number; w?: number }> = ({ value, t0, t1, of, color = C.ink, size = 280, label, x, y, w = 900 }) => {
  const { t } = usePart();
  const p = clamp01((t - t0) / (t1 - t0));
  const shown = Math.round(value * p);
  const o = prog(t, t0 - 0.2, 0.3);
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, opacity: o }}>
      <div style={{ fontFamily: serif, fontWeight: 800, fontSize: size, lineHeight: 1, color, letterSpacing: -4 }}>
        {shown}{of !== undefined && <span style={{ fontSize: size * 0.5, color: C.mute, fontWeight: 700 }}> / {of}</span>}
      </div>
      <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 38, lineHeight: 1.25, color: C.ink, marginTop: 14 }}>{label}</div>
    </div>
  );
};

// n cells in a grid; `red` of them (spread evenly) are marked. Cells appear left to right from t0 over `dur`; marked ones turn red from tr.
export const Cells: React.FC<{ n: number; red: number; cols: number; cell: number; gap: number; x: number; y: number; t0: number; dur: number; tr: number }> = ({ n, red, cols, cell, gap, x, y, t0, dur, tr }) => {
  const { t } = usePart();
  const isRed = (i: number) => Math.floor(((i + 1) * red) / n) > Math.floor((i * red) / n);
  return (
    <div style={{ position: "absolute", left: x, top: y, display: "grid", gridTemplateColumns: `repeat(${cols}, ${cell}px)`, gap }}>
      {Array.from({ length: n }, (_, i) => {
        const on = t >= t0 + (i / n) * dur;
        const redOn = isRed(i) && t >= tr + (i / n) * 0.9;
        return <div key={i} style={{ width: cell, height: cell, borderRadius: 6, background: redOn ? C.crit : on ? C.goodBg : "transparent", border: `3px solid ${redOn ? C.crit : on ? C.good : C.line}`, transition: "none" }} />;
      })}
    </div>
  );
};

export const Node: React.FC<{ x: number; y: number; w: number; h: number; title: string; sub?: string; t0: number; accent?: string; bg?: string; big?: string }> = ({ x, y, w, h, title, sub, t0, accent = C.ink, bg = C.card, big }) => {
  const { t } = usePart();
  const p = prog(t, t0, 0.4);
  return (
    <div style={{ position: "absolute", left: x, top: y + (1 - p) * 24, width: w, height: h, opacity: p, background: bg, border: `4px solid ${accent}`, borderRadius: 16, boxShadow: "0 8px 0 rgba(28,26,23,.08)",
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 14, boxSizing: "border-box" }}>
      {big && <div style={{ fontFamily: serif, fontWeight: 800, fontSize: 96, lineHeight: 1, color: accent }}>{big}</div>}
      <div style={{ fontFamily: serif, fontWeight: 800, fontSize: 40, lineHeight: 1.1 }}>{title}</div>
      {sub && <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 32, color: C.mute, marginTop: 8, lineHeight: 1.2 }}>{sub}</div>}
    </div>
  );
};

export const Arrow: React.FC<{ x1: number; y1: number; x2: number; y2: number; t0: number; color?: string }> = ({ x1, y1, x2, y2, t0, color = C.ink }) => {
  const { t } = usePart();
  const p = prog(t, t0, 0.35);
  const ex = x1 + (x2 - x1) * p, ey = y1 + (y2 - y1) * p;
  const a = Math.atan2(y2 - y1, x2 - x1);
  const head = [[0, 0], [-22, -12], [-22, 12]].map(([dx, dy]) => `${ex + dx * Math.cos(a) - dy * Math.sin(a)},${ey + dx * Math.sin(a) + dy * Math.cos(a)}`).join(" ");
  return (
    <svg width={1920} height={1080} style={{ position: "absolute", left: 0, top: 0, opacity: p > 0 ? 1 : 0 }}>
      <line x1={x1} y1={y1} x2={ex} y2={ey} stroke={color} strokeWidth={6} strokeLinecap="round" />
      <polygon points={head} fill={color} />
    </svg>
  );
};

export const Chip: React.FC<{ x: number; y: number; text: string; t0: number; color?: string; font?: string; size?: number }> = ({ x, y, text, t0, color = C.ink, font = sans, size = 34 }) => {
  const { t } = usePart();
  const p = prog(t, t0, 0.35);
  return (
    <div style={{ position: "absolute", left: x, top: y + (1 - p) * 16, opacity: p, padding: "8px 22px", borderRadius: 14, border: `3px solid ${color}`, background: C.card, color, fontFamily: font, fontWeight: 700, fontSize: size, whiteSpace: "nowrap" }}>{text}</div>
  );
};

export const Title: React.FC<{ text: string; t0: number; y?: number; size?: number; x?: number; align?: "left" | "center"; w?: number }> = ({ text, t0, y = 110, size = 72, x = 0, align = "center", w = 1920 }) => {
  const { t } = usePart();
  const p = prog(t, t0, 0.4);
  return <div style={{ position: "absolute", left: x, top: y, width: w, textAlign: align, opacity: p, transform: `translateY(${(1 - p) * 18}px)`, fontFamily: serif, fontWeight: 800, fontSize: size, lineHeight: 1.1, color: C.ink }}>{text}</div>;
};

export const Foot: React.FC<{ text: string; t0: number; y?: number }> = ({ text, t0, y = 840 }) => {
  const { t } = usePart();
  return <div style={{ position: "absolute", left: 0, width: 1920, top: y, textAlign: "center", opacity: prog(t, t0, 0.4), fontFamily: sans, fontWeight: 600, fontSize: 32, color: C.mute }}>{text}</div>;
};

// Dots: n dots, `on` of them filled (spread evenly), appear from t0.
export const Dots: React.FC<{ n: number; on: number; x: number; y: number; t0: number; size?: number }> = ({ n, on, x, y, t0, size = 64 }) => {
  const { t } = usePart();
  return (
    <div style={{ position: "absolute", left: x, top: y, display: "flex", gap: 14 }}>
      {Array.from({ length: n }, (_, i) => {
        const shown = t >= t0 + i * 0.07;
        const real = i < on;
        return <div key={i} style={{ width: size, height: size, borderRadius: size / 2, opacity: shown ? 1 : 0, background: real ? C.good : "transparent", border: `4px solid ${real ? C.good : C.mute}` }} />;
      })}
    </div>
  );
};

// Real CLI output, typed on. `lines` come from the actual run (prep.mjs).
export const Terminal: React.FC<{ cmd: string; lines: string[]; t0: number; tLines: number; x: number; y: number; w: number }> = ({ cmd, lines, t0, tLines, x, y, w }) => {
  const { t } = usePart();
  const typed = cmd.slice(0, Math.round(Math.max(0, Math.min(1, (t - t0) / 1.2)) * cmd.length));
  const shown = Math.max(0, Math.min(lines.length, Math.floor((t - tLines) / 0.35) + 1));
  const o = prog(t, t0 - 0.2, 0.3);
  const col = (l: string) => (/ critical /.test(l) ? "#ff8a7a" : / warning /.test(l) ? "#f0b45a" : "#ece6da");
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, opacity: o, background: C.ink, borderRadius: 16, padding: "26px 32px", fontFamily: mono, fontWeight: 500, fontSize: 30, color: "#ece6da", boxShadow: "0 10px 0 rgba(28,26,23,.12)" }}>
      <div><span style={{ color: "#8fd19e" }}>$ </span>{typed}</div>
      {t >= tLines && lines.slice(0, shown).map((l, i) => (
        <div key={i} style={{ color: col(l), whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 8 }}>{l}</div>
      ))}
    </div>
  );
};
