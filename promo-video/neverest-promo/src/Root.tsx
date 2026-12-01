import React from "react";
import { Composition } from "remotion";
import { NeverestPromo } from "./NeverestPromo";
import { TOTAL } from "./sim";
import { FPS, H, W } from "./theme";

export const RemotionRoot: React.FC = () => (
  <Composition id="NeverestPromo" component={NeverestPromo} durationInFrames={TOTAL} fps={FPS} width={W} height={H} />
);
