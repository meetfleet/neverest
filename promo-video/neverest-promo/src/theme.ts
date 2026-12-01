import type React from "react";
import { cancelRender, continueRender, delayRender, staticFile } from "remotion";

// Fonts load from public/fonts (no network at render time):
//  - Alliance No.2 Light 300 + Regular 400 only: no bold anywhere (licensed, git-ignored)
//  - JetBrains Mono variable (OFL) for readouts
const ALLIANCE = "Alliance No2 Promo";
const MONO_FAMILY = "JetBrains Mono Promo";

if (typeof document !== "undefined") {
  const handle = delayRender("Loading fonts");
  const faces = [
    new FontFace(ALLIANCE, `url('${staticFile("fonts/AllianceNo2-Light.otf")}') format('opentype')`, { weight: "300" }),
    new FontFace(ALLIANCE, `url('${staticFile("fonts/AllianceNo2-Regular.otf")}') format('opentype')`, { weight: "400" }),
    new FontFace(MONO_FAMILY, `url('${staticFile("fonts/JetBrainsMono.woff2")}') format('woff2')`, { weight: "100 800" }),
  ];
  Promise.all(faces.map((f) => f.load()))
    .then((loaded) => {
      loaded.forEach((f) => document.fonts.add(f));
      continueRender(handle);
    })
    .catch((err) => cancelRender(err));
}

export const SANS = `"${ALLIANCE}", sans-serif`;
export const MONO = `"${MONO_FAMILY}", monospace`;

// neverest: cold red on graphite (the app's own palette)
export const C = {
  bg: "#060608",
  white: "#f4f4f6",
  muted: "rgba(244,244,246,0.66)",
  faint: "rgba(244,244,246,0.42)",
  ghost: "rgba(244,244,246,0.22)",
  accent: "#e63950", // cold red, the app's "on" colour
  peak: "#a42222", // the logo mark
  rose: "#ff8b99", // light red for mono readouts
  warm: "#ffd9b8", // aircraft
};

export const ACCENT_TEXT: React.CSSProperties = {
  background: `linear-gradient(90deg, ${C.accent}, #ff7686)`,
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  color: "transparent",
};

// Frosted glass, like the app's panels.
export const GLASS: React.CSSProperties = {
  background: "linear-gradient(135deg, rgba(255,255,255,0.11), rgba(255,255,255,0.035))",
  backdropFilter: "blur(28px) saturate(120%)",
  WebkitBackdropFilter: "blur(28px) saturate(120%)",
  border: "1px solid rgba(255,255,255,0.17)",
  boxShadow: "0 40px 90px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.12)",
};

export const PAD = 88;
export const W = 1080;
export const H = 1920;
export const FPS = 30;

export const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;
