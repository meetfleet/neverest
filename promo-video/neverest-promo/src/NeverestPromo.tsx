import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { Globe } from "./Globe";
import { Hud } from "./Hud";
import { Brand, Cta, Event, Hook, Ingest, Recon, Sensors, Track } from "./scenes";
import { SC } from "./sim";
import { C } from "./theme";
import { SceneFade } from "./ui";

type SceneDef = { key: keyof typeof SC; fadeIn: number; fadeOut: number; render: (start: number) => React.ReactNode };
const SCENES: SceneDef[] = [
  { key: "hook", fadeIn: 0, fadeOut: 15, render: () => <Hook /> },
  { key: "brand", fadeIn: 15, fadeOut: 15, render: () => <Brand /> },
  { key: "ingest", fadeIn: 15, fadeOut: 15, render: (s) => <Ingest start={s} /> },
  { key: "track", fadeIn: 15, fadeOut: 15, render: (s) => <Track start={s} /> },
  { key: "recon", fadeIn: 15, fadeOut: 15, render: (s) => <Recon start={s} /> },
  { key: "event", fadeIn: 15, fadeOut: 15, render: (s) => <Event start={s} /> },
  { key: "sensors", fadeIn: 15, fadeOut: 15, render: () => <Sensors /> },
  { key: "cta", fadeIn: 15, fadeOut: 0, render: () => <Cta /> },
];

export const NeverestPromo: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: C.bg }}>
    <Globe />
    <Hud />
    {SCENES.map(({ key, fadeIn, fadeOut, render }) => {
      const [from, to] = SC[key];
      return (
        <Sequence key={key} from={from} durationInFrames={to - from} premountFor={0}>
          <SceneFade duration={to - from} fadeIn={fadeIn} fadeOut={fadeOut}>
            {render(from)}
          </SceneFade>
        </Sequence>
      );
    })}
  </AbsoluteFill>
);
