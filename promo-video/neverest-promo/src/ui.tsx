import React, { createContext, useContext } from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, clamp, MONO } from "./theme";

/* ------------------------------ transitions ------------------------------ */

// The scene's fade is handed down and applied per element, never on a
// wrapper: an ancestor with opacity < 1 stops backdrop-filter from blurring
// the globe behind the glass.
export const FadeCtx = createContext(1);
export const useFade = () => useContext(FadeCtx);

export const SceneFade: React.FC<{ duration: number; fadeIn?: number; fadeOut?: number; children: React.ReactNode }> = ({
  duration,
  fadeIn = 15,
  fadeOut = 15,
  children,
}) => {
  const frame = useCurrentFrame();
  // staggered: the outgoing scene is gone before the next one shows
  const inO = fadeIn > 0 ? interpolate(frame, [Math.ceil(fadeIn / 2), fadeIn], [0, 1], clamp) : 1;
  const outO = fadeOut > 0 ? interpolate(frame, [duration - fadeOut, duration - Math.ceil(fadeOut / 2)], [1, 0], clamp) : 1;
  const inY = fadeIn > 0 ? interpolate(frame, [0, fadeIn], [24, 0], clamp) : 0;
  const outY = fadeOut > 0 ? interpolate(frame, [duration - fadeOut, duration], [0, -24], clamp) : 0;
  return (
    <FadeCtx.Provider value={Math.min(inO, outO)}>
      <AbsoluteFill style={{ transform: `translateY(${inY + outY}px)` }}>{children}</AbsoluteFill>
    </FadeCtx.Provider>
  );
};

export const useAppear = (delay: number, damping = 20, stiffness = 100) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fade = useContext(FadeCtx);
  const s = spring({ frame: frame - delay, fps, config: { damping, stiffness } });
  return { s, o: s * fade };
};

export const RevealLine: React.FC<{ delay: number; style?: React.CSSProperties; children: React.ReactNode }> = ({
  delay,
  style,
  children,
}) => {
  const { s, o } = useAppear(delay, 22, 90);
  return (
    <div style={{ overflow: "hidden", paddingBottom: "0.14em", marginBottom: "-0.14em" }}>
      <div style={{ transform: `translateY(${(1 - s) * 110}%)`, opacity: o, ...style }}>{children}</div>
    </div>
  );
};

export const Accent: React.FC<{ delay: number; width?: number }> = ({ delay, width = 96 }) => {
  const { s, o } = useAppear(delay, 26, 80);
  return <div style={{ width: width * s, height: 2, background: C.accent, opacity: o, boxShadow: `0 0 18px ${C.accent}` }} />;
};

export const Caret: React.FC<{ size: number; color?: string }> = ({ size, color = C.white }) => {
  const frame = useCurrentFrame();
  return (
    <span
      style={{
        display: "inline-block",
        width: Math.max(3, size * 0.08),
        height: size * 1.05,
        marginLeft: 4,
        verticalAlign: "text-bottom",
        background: color,
        opacity: Math.floor(frame / 15) % 2 === 0 ? 0.9 : 0,
      }}
    />
  );
};

export const H1: React.CSSProperties = { fontSize: 96, fontWeight: 300, lineHeight: 1.1, letterSpacing: -1.5, color: C.white };
export const H2: React.CSSProperties = { fontSize: 80, fontWeight: 300, lineHeight: 1.1, letterSpacing: -1, color: C.white };
export const SUB: React.CSSProperties = { fontSize: 38, fontWeight: 300, lineHeight: 1.35, color: C.muted };
export const LABEL: React.CSSProperties = {
  fontFamily: MONO,
  fontWeight: 400,
  fontSize: 17,
  letterSpacing: 3,
  color: C.faint,
  textTransform: "uppercase",
};

export const LiveDot: React.FC<{ size?: number; color?: string }> = ({ size = 10, color = C.accent }) => {
  const frame = useCurrentFrame();
  const p = 0.55 + 0.45 * Math.sin(frame * 0.25);
  return (
    <span
      style={{
        display: "inline-block",
        width: size,
        height: size,
        borderRadius: size,
        background: color,
        boxShadow: `0 0 ${8 + 8 * p}px ${color}`,
        opacity: 0.6 + 0.4 * p,
        flexShrink: 0,
      }}
    />
  );
};

/* ---------------------------- on-globe markers ---------------------------- */

// A label tied to a projected point: dot, leader line, mono tag.
export const Tag: React.FC<{
  x: number;
  y: number;
  o: number;
  label: string;
  sub?: string;
  dx?: number;
  dy?: number;
  color?: string;
}> = ({ x, y, o, label, sub, dx = 70, dy = -70, color = C.accent }) => {
  if (o <= 0.001) return null;
  const len = Math.hypot(dx, dy);
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  const left = dx < 0;
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: o, pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: -5,
          top: -5,
          width: 10,
          height: 10,
          borderRadius: 5,
          border: `1.5px solid ${color}`,
          boxShadow: `0 0 10px ${color}`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: len * Math.min(1, o * 1.4),
          height: 1,
          background: `linear-gradient(90deg, ${color}, rgba(255,255,255,0.5))`,
          transformOrigin: "0 0",
          transform: `rotate(${ang}deg)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: dx + (left ? -12 : 12),
          top: dy - 16,
          transform: left ? "translateX(-100%)" : undefined,
          whiteSpace: "nowrap",
          fontFamily: MONO,
          textAlign: left ? "right" : "left",
        }}
      >
        <div style={{ fontSize: 21, fontWeight: 400, letterSpacing: 2, color: C.white }}>{label}</div>
        {sub ? <div style={{ fontSize: 16, fontWeight: 300, letterSpacing: 1.5, color: C.rose, marginTop: 4 }}>{sub}</div> : null}
      </div>
    </div>
  );
};

// Four corner brackets around a point (target lock).
export const Brackets: React.FC<{ x: number; y: number; size: number; o: number; rot?: number; color?: string; thick?: number }> = ({
  x,
  y,
  size,
  o,
  rot = 0,
  color = C.accent,
  thick = 2,
}) => {
  if (o <= 0.001) return null;
  const arm = size * 0.28;
  const corner = (sx: number, sy: number) => ({
    position: "absolute" as const,
    left: sx < 0 ? -size / 2 : size / 2 - arm,
    top: sy < 0 ? -size / 2 : size / 2 - arm,
    width: arm,
    height: arm,
    borderLeft: sx < 0 ? `${thick}px solid ${color}` : undefined,
    borderRight: sx > 0 ? `${thick}px solid ${color}` : undefined,
    borderTop: sy < 0 ? `${thick}px solid ${color}` : undefined,
    borderBottom: sy > 0 ? `${thick}px solid ${color}` : undefined,
    filter: `drop-shadow(0 0 6px ${color})`,
  });
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: o, transform: `rotate(${rot}deg)` }}>
      <div style={corner(-1, -1)} />
      <div style={corner(1, -1)} />
      <div style={corner(-1, 1)} />
      <div style={corner(1, 1)} />
    </div>
  );
};

// Mouse pointer with a press state.
export const Pointer: React.FC<{ x: number; y: number; o: number; down?: number }> = ({ x, y, o, down = 0 }) => {
  if (o <= 0.001) return null;
  const s = 1 - 0.12 * down;
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: o, transform: `scale(${s})`, transformOrigin: "0 0" }}>
      <svg width={46} height={58} viewBox="0 0 23 29" style={{ filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.6))" }}>
        <path d="M1.5 1.5 L1.5 22.5 L7 17.5 L10.8 26.5 L14.6 24.9 L10.9 16.2 L18.2 16.2 Z" fill="#fff" stroke="#111" strokeWidth={1.3} strokeLinejoin="round" />
      </svg>
    </div>
  );
};

export const Ripple: React.FC<{ x: number; y: number; t: number }> = ({ x, y, t }) => {
  if (t <= 0 || t >= 1) return null;
  const r = 14 + t * 90;
  return (
    <div
      style={{
        position: "absolute",
        left: x - r,
        top: y - r,
        width: r * 2,
        height: r * 2,
        borderRadius: r,
        border: `2px solid ${C.accent}`,
        opacity: (1 - t) * 0.9,
        boxShadow: `0 0 20px ${C.accent}`,
      }}
    />
  );
};
