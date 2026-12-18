// SiliconLint v3: LIVE clips only where a real input changes a real output; everything else is rebuilt as Remotion graphics from vdata.json.
import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame } from "remotion";
import { Arrow, Cells, Chip, Count, Dots, Foot, Node, Terminal, Title } from "./graphics";
import { Box, C, Caption, FPS, LiveStage, PartCtx, PartData, Pill, Seg, VData, mono, prog, sans, serif, useW, usePart } from "./kit";

export { FPS };
export const OUTRO = 4.5;
export const PARTS = [1, 2, 3, 4, 5, 6, 7, 8];
export type DemoProps = { parts: PartData[]; data: VData | null };

const pinLabel = (p: number) => `GPIO${p}`;
const sevColor = (s: string) => (s === "critical" ? C.crit : C.warn);

// ---------- 1 · overview: LIVE hook (code compiles, then the real check flags the pins), then the AI number ----------
const P1: React.FC = () => {
  const { part, data } = usePart();
  const w = useW();
  const f = data.demo.findings;
  const check = part.live!.clicks.find((c) => c.name === "check-run")!.t;
  const lineBoxes = (i: number, t0: number, t1: number): Box[] =>
    f[i].lines.filter((n) => part.live!.marks[`line${n}`]).map((n) => ({ rect: `line${n}`, t0, t1, color: sevColor(f[i].severity) }));
  const card = (i: number, t0: number, t1: number): Box[] => [{ rect: `card${i}`, t0, t1, color: sevColor(f[i].severity), label: pinLabel(f[i].pin), labelIn: true }, ...lineBoxes(i, t0, t1)];
  const tEnd = w("AI-written") - 0.05;
  const wifi = data.bench.wifi;
  return (
    <>
      <Seg from={0} to={tEnd} fade={false}>
        <LiveStage clip="live-1.mp4" moves={[
          { t: 0, rect: ["editor", "card0"], z: 1.38, yMin: 200 },
          { t: w("relay") - 0.1, rect: ["line13", "line22", "card1"], z: 1.45, yMin: 200 },
          { t: w("Read") - 0.1, rect: ["line20", "card0"], z: 1.45, yMin: 200 },
          { t: w("compiler") - 0.1, rect: ["card0", "card2"], z: 1.3, yMin: 200 },
        ]} pins={[{ x: 1776, y: 470, t0: 0.3, t1: check + 0.1, node: (
          <div style={{ width: 560, textAlign: "center", padding: "14px 0", borderRadius: 16, border: `4px solid ${C.good}`, background: C.goodBg, color: C.good, fontFamily: sans, fontWeight: 800, fontSize: 44 }}>Compiles · 0 warnings</div>
        ) }]} boxes={[
          ...card(1, w("relay") - 0.1, w("Read") - 0.1),
          ...card(0, w("Read") - 0.1, w("compiler") - 0.1),
          ...card(1, w("compiler") - 0.1, tEnd), ...card(0, w("compiler") - 0.1, tEnd), ...card(2, w("compiler") - 0.1, tEnd),
        ]} />
      </Seg>
      <Seg from={tEnd}>
        <Title text="AI-written code hits it too" t0={tEnd + 0.1} y={110} size={84} />
        <Count value={wifi.crit} of={wifi.n} t0={w("12") - 0.8} t1={w("12") + 0.3} x={150} y={300} size={300} color={C.crit} label="answers that added Wi-Fi to a working sketch kept a pin that Wi-Fi breaks" w={900} />
        <Cells n={wifi.n} red={wifi.crit} cols={7} cell={64} gap={12} x={1180} y={290} t0={tEnd + 0.4} dur={1.2} tr={w("12") - 0.3} />
      </Seg>
    </>
  );
};

// ---------- 2 · check: LIVE chip switch, then the pipeline diagram ----------
const P2: React.FC = () => {
  const { data } = usePart();
  const w = useW();
  const tB = w("Paste") - 0.2;
  const names = data.chips;
  const nw = 290, gap = 70, x0 = 95, y = 300, h = 260;
  const X = (i: number) => x0 + i * (nw + gap);
  const tr = data.demo.findings[0].trace[0].replace(" = ", " → ");
  const host = new URL(data.demo.findings[0].sourceUrl!).host;
  const tN = [w("Paste"), w("follows"), w("down"), w("fourteen"), w("datasheets") + 0.3];
  const arrow = (i: number) => <Arrow x1={X(i) + nw + 6} y1={y + h / 2} x2={X(i + 1) - 6} y2={y + h / 2} t0={tN[i + 1] - 0.05} />;
  return (
    <>
      <Seg from={0} to={tB} fade={false}>
        <LiveStage clip="live-2.mp4" moves={[{ t: 0, rect: ["chip", "editor", "card0"], z: 1.3 }]} boxes={[
          { rect: "chip", t0: w("ESP32") - 0.1, t1: tB },
          { rect: "chip-s3", t0: w("S3"), t1: w("C3") - 0.1, label: names.esp32s3 },
          { rect: "chip-c3", t0: w("C3") - 0.1, t1: tB, label: names.esp32c3 },
        ]} />
      </Seg>
      <Seg from={tB}>
        <Node x={X(0)} y={y} w={nw} h={h} title="Sketch" sub="Arduino, PlatformIO, ESP-IDF" t0={tN[0]} />
        {arrow(0)}
        <Node x={X(1)} y={y} w={nw} h={h} title="Constants" sub="followed to values" t0={tN[1]} />
        {arrow(1)}
        <Node x={X(2)} y={y} w={nw} h={h} title="Pin uses" sub="resolved to GPIO" t0={tN[2]} />
        {arrow(2)}
        <Node x={X(3)} y={y} w={nw} h={h} big={String(data.rules.count)} title="rules" sub="from datasheets" t0={tN[3]} accent={C.crit} />
        {arrow(3)}
        <Node x={X(4)} y={y} w={nw} h={h} title="Findings" sub="trace + source" t0={tN[4]} />
        {[["#define", "define"], ["const", "const"], ["enum", "enum"], ["-D flag", "flag"]].map(([text, word], i) => (
          <Chip key={word} x={X(1) - 30 + (i % 2) * 190} y={y + h + 30 + Math.floor(i / 2) * 64} text={text} t0={w(word)} font={mono} size={32} />
        ))}
        <Chip x={X(2) - 40} y={y + h + 30} text={tr} t0={w("number")} font={mono} size={32} color={C.crit} />
        <Chip x={X(3) - 10} y={y + h + 30} text={host} t0={w("Espressif's")} font={mono} size={32} />
      </Seg>
    </>
  );
};

// ---------- 3 · findings: LIVE, one zoom on a whole card, line links clicked as named ----------
const P3: React.FC = () => {
  const { part, data } = usePart();
  const w = useW();
  const f = data.demo.findings;
  const m = part.live!.marks;
  const lines = (i: number, t0: number, t1: number): Box[] => f[i].lines.filter((n) => m[`line${n}`]).map((n) => ({ rect: `line${n}`, t0, t1, color: sevColor(f[i].severity) }));
  const card = (i: number, t0: number, t1: number): Box[] => [{ rect: `card${i}`, t0, t1, color: sevColor(f[i].severity), label: pinLabel(f[i].pin), labelIn: true }, ...lines(i, t0, t1)];
  const tOut = w("Here") - 0.1;
  return (
    <LiveStage clip="live-3.mp4" moves={[
      { t: 0, rect: "card0", z: 1.8, yMin: 200 },
      { t: tOut, rect: ["line20", "card0"], z: 1.45, yMin: 200 },
      { t: w("relay") - 0.1, rect: ["line13", "line22", "card1"], z: 1.45, yMin: 200 },
      { t: w("boot") - 0.2, rect: ["line14", "card2"], z: 1.45, yMin: 200 },
    ]} boxes={[
      { rect: "trace0", t0: w("trace") - 0.1, t1: w("cites") - 0.1, label: "trace" },
      { rect: "src0", t0: w("cites") - 0.1, t1: tOut, label: "source" },
      ...card(0, w("ADC2") - 0.1, w("relay") - 0.1),
      ...card(1, w("relay") - 0.1, w("boot") - 0.2),
      ...card(2, w("boot") - 0.1, 99),
    ]} />
  );
};

// ---------- 4 · auto-fix: LIVE fix, diff, Apply, clean re-check ----------
const P4: React.FC = () => {
  const { part, data } = usePart();
  const w = useW();
  const mv = data.fix.moves;
  const click = (n: string) => part.live!.clicks.find((c) => c.name === n)!.t;
  const lbl = (i: number) => `${pinLabel(mv[i].from)} → ${pinLabel(mv[i].to)}`;
  const all = mv.flatMap((_, i) => [`del${i}`, `add${i}`]);
  return (
    <LiveStage clip="live-4.mp4" moves={[
      { t: 0, rect: ["fixbtn", "editor0", "card0"], z: 1.3 },
      { t: part.live!.marks.fixcard.t - 0.2, rect: "fixcard" },
      { t: part.live!.marks.verdict.t - 0.2, rect: ["editor", "verdict"], z: 1.38, yMin: 200 },
    ]} boxes={[
      { rect: "fixbtn", t0: 0.05, t1: part.live!.marks.fixcard.t - 0.2 },
      { rect: ["del1", "add1"], t0: w("ADC1") - 0.1, t1: w("output-capable") - 0.1, label: lbl(1) },
      { rect: ["del2", "add2"], t0: w("output-capable") - 0.1, t1: w("It") - 0.1, label: lbl(2) },
      { rect: all, t0: w("rewrites") - 0.1, t1: w("then") - 0.1, label: "rewritten" },
      { rect: "fixnote", t0: w("runs") - 0.1, t1: click("apply") - 0.1, label: "re-check" },
      { rect: "verdict", t0: part.live!.marks.verdict.t - 0.1, t1: 99, color: C.good, label: "clean", labelIn: true },
    ]} />
  );
};

const Foot2: React.FC<{ t0: number }> = ({ t0 }) => <Foot t0={t0} text="Sonnet quota ran out: missing answers are not counted." />;

// ---------- 5 · LLM benchmark: counters + the write / lint / repair loop ----------
const P5: React.FC = () => {
  const { data } = usePart();
  const w = useW();
  const b = data.bench;
  const t1 = w("Writing") - 0.1, t2 = w("But") - 0.1, t3 = w("That") - 0.1;
  const tl = w("SiliconLint's");
  const nw = 360, gap = 90, x0 = 105, y = 170, h = 230;
  const X = (i: number) => x0 + i * (nw + gap);
  const tN = [t3, tl - 0.1, w("findings") - 0.1, w("fixed") - 0.3];
  const arrow = (i: number) => <Arrow x1={X(i) + nw + 6} y1={y + h / 2} x2={X(i + 1) - 6} y2={y + h / 2} t0={tN[i + 1] - 0.05} />;
  const tBack = tN[3] + 0.4;
  return (
    <>
      <Seg from={0} to={t1}>
        <Title text="Does this matter when an AI writes the code?" t0={0.1} y={200} size={84} x={160} w={1600} />
        {b.models.map((m, i) => <Chip key={m} x={150 + i * 560} y={640} text={m.replace(" (medium)", "")} t0={w("models") - 0.2 + i * 0.15} size={36} />)}
      </Seg>
      <Seg from={t1} to={t2}>
        <Title text="Write from scratch" t0={t1 + 0.1} y={110} size={80} />
        <Count value={b.scratch.crit} of={b.scratch.n} t0={w("0") - 0.7} t1={w("0") + 0.2} x={150} y={280} size={300} color={C.good} label="sketches with a critical pin bug" w={900} />
        <Cells n={b.scratch.n} red={b.scratch.crit} cols={16} cell={30} gap={8} x={1180} y={330} t0={t1 + 0.4} dur={1.6} tr={99} />
        <Foot2 t0={t1 + 0.6} />
      </Seg>
      <Seg from={t2} to={t3}>
        <Title text="Add Wi-Fi to a working sketch" t0={t2 + 0.1} y={110} size={80} />
        <Count value={b.wifi.crit} of={b.wifi.n} t0={w("12") - 0.8} t1={w("12") + 0.3} x={150} y={280} size={300} color={C.crit} label="answers kept a pin that Wi-Fi breaks" w={900} />
        <Chip x={150} y={660} text="works on an ADC2 pin, until Wi-Fi" t0={w("already")} font={mono} size={32} color={C.crit} />
        <Cells n={b.wifi.n} red={b.wifi.crit} cols={7} cell={64} gap={12} x={1180} y={290} t0={t2 + 0.4} dur={1.2} tr={w("12") - 0.3} />
        <Foot2 t0={t2 + 0.6} />
      </Seg>
      <Seg from={t3}>
        <Node x={X(0)} y={y} w={nw} h={h} title="LLM writes" sub="compiles fine" t0={tN[0]} />
        <Chip x={X(0) + 20} y={y + h + 24} text="analog read fails" t0={w("fails") - 0.2} color={C.crit} size={32} />
        {arrow(0)}
        <Node x={X(1)} y={y} w={nw} h={h} title="SiliconLint" sub="checks it" t0={tN[1]} accent={C.crit} />
        {arrow(1)}
        <Node x={X(2)} y={y} w={nw} h={h} title="Findings" sub="pin + datasheet source" t0={tN[2]} />
        {arrow(2)}
        <Node x={X(3)} y={y} w={nw} h={h} title="LLM repairs" sub="one round" t0={tN[3]} />
        {/* loop back: repaired code is checked again */}
        <LoopBack x1={X(3) + nw / 2} x2={X(1) + nw / 2} y1={y + h} y2={y + h + 70} t0={tBack} />
        <Count value={b.wifi.fixed} of={b.wifi.tries} t0={w("11") - 0.8} t1={w("11") + 0.3} x={560} y={540} size={210} color={C.good} label="repaired clean after one round" w={900} />
      </Seg>
    </>
  );
};

const LoopBack: React.FC<{ x1: number; x2: number; y1: number; y2: number; t0: number }> = ({ x1, x2, y1, y2, t0 }) => {
  const { t } = usePart();
  const p = prog(t, t0, 0.6);
  const len = (y2 - y1) * 2 + (x1 - x2);
  return (
    <svg width={1920} height={1080} style={{ position: "absolute", left: 0, top: 0, opacity: p > 0 ? 1 : 0 }}>
      <path d={`M${x1},${y1 + 6} V${y2} H${x2} V${y1 + 14}`} fill="none" stroke={C.good} strokeWidth={6} strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - p)} />
      {p > 0.95 && <polygon points={`${x2},${y1 + 4} ${x2 - 13},${y1 + 26} ${x2 + 13},${y1 + 26}`} fill={C.good} />}
    </svg>
  );
};

// ---------- 6 · GitHub audit ----------
const P6: React.FC = () => {
  const { data } = usePart();
  const w = useW();
  const a = data.audit, ho = a.heldout;
  const tB = w("We", 1) - 0.1, tC = w("10") - 0.1;
  const nw = 380, gap = 90, x0 = 105, y = 280, h = 250;
  const X = (i: number) => x0 + i * (nw + gap);
  const tN = [w("tuned") - 0.2, w("froze") - 0.2, w("held-out") - 0.2, w("verified") - 0.2];
  const arrow = (i: number) => <Arrow x1={X(i) + nw + 6} y1={y + h / 2} x2={X(i + 1) - 6} y2={y + h / 2} t0={tN[i + 1] - 0.05} />;
  const chips: [string, string, string][] = [["flash", "Flash pins driven as LEDs", "FLASH_PIN"], ["I2C", "I2C on a GPIO the S3 lacks", "NO_SUCH_GPIO"], ["outputs", "Outputs on input-only pins", "INPUT_ONLY_DRIVEN"]];
  chips.forEach(([, , r]) => { if (!(r in ho.byRule)) throw new Error(`rule ${r} not in held-out data`); });
  return (
    <>
      <Seg from={0} to={tB}>
        <Title text="GitHub audit" t0={0} y={110} size={80} />
        <Count value={a.audited} t0={w("771") - 0.3} t1={w("771") + 0.3} x={260} y={250} size={360} label="public ESP32 projects from GitHub, audited" w={1500} />
      </Seg>
      <Seg from={tB} to={tC}>
        <Node x={X(0)} y={y} w={nw} h={h} title="Sample A" sub="tune the rules" t0={tN[0]} />
        {arrow(0)}
        <Node x={X(1)} y={y} w={nw} h={h} title="Freeze" sub="rules locked" t0={tN[1]} accent={C.crit} />
        {arrow(1)}
        <Node x={X(2)} y={y} w={nw} h={h} title="Sample B" sub="held-out, never seen" t0={tN[2]} />
        {arrow(2)}
        <Node x={X(3)} y={y} w={nw} h={h} title="Check by hand" sub="every critical finding" t0={tN[3]} accent={C.good} />
      </Seg>
      <Seg from={tC}>
        <Count value={ho.realRepos} of={ho.flagged} t0={w("10") - 0.6} t1={w("10") + 0.4} x={130} y={150} size={300} color={C.good} label="flagged projects had a real bug" w={820} />
        <Dots n={ho.flagged} on={ho.realRepos} x={130} y={700} t0={w("10")} size={52} />
        {chips.map(([word, text, rule], i) => <Node key={rule} x={1010} y={190 + i * 190} w={800} h={150} title={text} sub={rule} t0={w(word) - 0.3} />)}
      </Seg>
    </>
  );
};

// ---------- 7 · method: precision bar, real CLI run ----------
const P7: React.FC = () => {
  const { t, data } = usePart();
  const w = useW();
  const ho = data.audit.heldout;
  const tB = w("same") - 0.1;
  const fp = ho.checked - ho.tp;
  const bar = prog(t, 0.5, 0.9);
  const real = (ho.tp / ho.checked) * 1600;
  return (
    <>
      <Seg from={0} to={tB}>
        <Title text="False alarms are listed too" t0={0.1} y={100} size={80} />
        <div style={{ position: "absolute", left: 160, top: 280, width: 1600, height: 90, borderRadius: 14, border: `4px solid ${C.ink}`, overflow: "hidden", display: "flex" }}>
          <div style={{ width: real * bar, background: C.good }} />
          <div style={{ width: (1600 - real) * bar, background: C.crit }} />
        </div>
        <div style={{ position: "absolute", left: 160, top: 400, opacity: prog(t, 1.0, 0.4) }}>
          <div style={{ fontFamily: serif, fontWeight: 800, fontSize: 150, lineHeight: 1, color: C.good }}>{ho.tp}</div>
          <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 38 }}>real bugs, checked by hand</div>
        </div>
        <div style={{ position: "absolute", left: 1010, top: 400, opacity: prog(t, 1.2, 0.4) }}>
          <div style={{ fontFamily: serif, fontWeight: 800, fontSize: 150, lineHeight: 1, color: C.crit }}>{fp}</div>
          <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 38 }}>false alarms, with causes</div>
        </div>
        <Chip x={1010} y={700} text="rules built for another board" t0={w("causes") - 0.1} color={C.crit} size={32} />
        <Chip x={1010} y={780} text="stale copies of main.cpp" t0={w("causes") + 0.5} color={C.crit} size={32} />
        <Chip x={160} y={700} text="every rule cites its source" t0={w("source") - 0.1} color={C.good} size={32} />
        <Chip x={160} y={780} text="known limits listed" t0={w("limits") - 0.1} size={32} />
      </Seg>
      <Seg from={tB}>
        <Terminal cmd={data.cli.cmd} lines={data.cli.lines} t0={tB + 0.2} tLines={w("tool")} x={160} y={150} w={1600} />
        <Title text={`exit code ${data.cli.exit}`} t0={w("fails") - 0.1} y={640} size={110} x={160} align="left" w={1000} />
        <Title text="the CI build fails" t0={w("CI") - 0.1} y={780} size={56} x={160} align="left" w={1400} />
      </Seg>
    </>
  );
};

// ---------- 8 · close ----------
const P8: React.FC = () => {
  const w = useW();
  return (
    <>
      <Title text="SiliconLint" t0={0.1} y={230} size={170} />
      <Title text="Code that compiles is not code that boots." t0={w("Code") - 0.1} y={460} size={72} />
      <Title text="Check yours before you flash it." t0={w("Check") - 0.1} y={620} size={56} />
    </>
  );
};

const Outro: React.FC = () => {
  const f = useCurrentFrame();
  const o = Math.min(1, f / 6);
  return (
    <AbsoluteFill style={{ background: C.paper, alignItems: "center", justifyContent: "center", opacity: o, fontFamily: sans }}>
      <div style={{ fontFamily: serif, fontWeight: 800, fontSize: 150, color: C.ink }}>Silicon<span style={{ color: C.crit }}>Lint</span></div>
      <div style={{ fontFamily: serif, fontWeight: 700, fontSize: 52, marginTop: 10 }}>Code that compiles is not code that boots.</div>
      <div style={{ fontWeight: 600, fontSize: 42, marginTop: 70, lineHeight: 1.6, textAlign: "center", fontFamily: mono }}>
        namduong-dev1809.github.io/siliconlint<br />github.com/namduong-dev1809/siliconlint
      </div>
      <div style={{ fontSize: 32, marginTop: 56, color: C.mute, fontWeight: 600 }}>FRONTIER//26 · Voice: Microsoft Edge TTS (AndrewNeural)</div>
    </AbsoluteFill>
  );
};

const CHAPTER: Record<number, string> = { 1: "Problem", 2: "How", 3: "Demo", 4: "Demo", 5: "Results", 6: "Results", 7: "Results" };
const BODY: Record<number, React.FC> = { 1: P1, 2: P2, 3: P3, 4: P4, 5: P5, 6: P6, 7: P7, 8: P8 };

const PartView: React.FC<{ part: PartData; data: VData }> = ({ part, data }) => {
  const f = useCurrentFrame();
  const Body = BODY[part.n];
  return (
    <PartCtx.Provider value={{ t: f / FPS, part, data }}>
      <AbsoluteFill style={{ background: C.paper }}>
        <Body />
        {CHAPTER[part.n] && <Pill label={CHAPTER[part.n]} />}
        <Caption />
        <Sequence from={Math.round(part.lag * FPS)}>
          <Audio src={staticFile(`voice-${part.n}.mp3`)} />
        </Sequence>
      </AbsoluteFill>
    </PartCtx.Provider>
  );
};

export const Demo: React.FC<DemoProps> = ({ parts, data }) => {
  if (!data) return null;
  let at = 0;
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      {parts.map((p) => {
        const from = at;
        at += p.frames;
        return (
          <Sequence key={p.n} from={from} durationInFrames={p.frames}>
            <PartView part={p} data={data} />
          </Sequence>
        );
      })}
      <Sequence from={at}>
        <Outro />
      </Sequence>
    </AbsoluteFill>
  );
};
