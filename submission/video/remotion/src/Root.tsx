import { Composition, staticFile } from "remotion";
import { Demo, DemoProps, FPS, OUTRO, SCENES, SceneData } from "./Demo";

const load = async (n: number): Promise<SceneData> => {
  const [rec, words] = await Promise.all([
    fetch(staticFile(`events-${n}.json`)).then((r) => r.json() as Promise<Omit<SceneData, "n" | "words" | "frames">>),
    fetch(staticFile(`words-${n}.json`)).then((r) => r.json() as Promise<SceneData["words"]>),
  ]);
  return { n, ...rec, words, frames: Math.ceil(rec.length * FPS) };
};

export const Root: React.FC = () => (
  <Composition
    id="Demo"
    component={Demo}
    fps={FPS}
    width={1920}
    height={1080}
    durationInFrames={1}
    defaultProps={{ scenes: [] } as DemoProps}
    calculateMetadata={async () => {
      const scenes = await Promise.all(SCENES.map(load));
      return { props: { scenes }, durationInFrames: scenes.reduce((a, s) => a + s.frames, 0) + OUTRO * FPS };
    }}
  />
);
