import { Composition, staticFile } from "remotion";
import { Demo, DemoProps, FPS, OUTRO, PARTS } from "./Demo";
import { LiveData, PartData, VData, Word } from "./kit";

const TAIL = 0.6;
const LIVE = [1, 2, 3, 4];
const load = async (n: number): Promise<PartData> => {
  const words = (await fetch(staticFile(`words-${n}.json`)).then((r) => r.json())) as Word[];
  const live = LIVE.includes(n) ? (await fetch(staticFile(`live-${n}.json`)).then((r) => r.json())) as LiveData : undefined;
  const lag = live?.lag ?? 0;
  const end = words[words.length - 1].t + words[words.length - 1].d;
  const shifted = words.map((w) => ({ ...w, t: w.t + lag }));
  return { n, lag, words: shifted, live, frames: Math.ceil((end + lag + TAIL + (n === 5 ? 0.7 : 0)) * FPS) };
};

export const Root: React.FC = () => (
  <Composition
    id="Demo"
    component={Demo}
    fps={FPS}
    width={1920}
    height={1080}
    durationInFrames={1}
    defaultProps={{ parts: [], data: null } as DemoProps}
    calculateMetadata={async () => {
      const [parts, data] = await Promise.all([Promise.all(PARTS.map(load)), fetch(staticFile("vdata.json")).then((r) => r.json() as Promise<VData>)]);
      return { props: { parts, data }, durationInFrames: parts.reduce((a, p) => a + p.frames, 0) + Math.round(OUTRO * FPS) };
    }}
  />
);
