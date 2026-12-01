import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { cameraReadout } from "./camera";
import { Logo } from "./Logo";
import { fmtLat, fmtLon, SC, speedAt, zulu } from "./sim";
import { C, clamp, MONO, PAD } from "./theme";
import { LiveDot } from "./ui";

const SCENE_STARTS = [SC.hook, SC.brand, SC.ingest, SC.track, SC.recon, SC.event, SC.sensors, SC.cta].map((s) => s[0] + 8);

// Persistent console chrome: classification strip, header, frame brackets,
// camera telemetry. Sits above the globe and below the scene content.
export const Hud: React.FC = () => {
  const f = useCurrentFrame();
  const on = interpolate(f, [6, 30], [0, 1], clamp);
  // the small logo hides while the big one is on screen
  const bug = interpolate(f, [10, 30, SC.brand[0], SC.brand[0] + 12, SC.brand[1] - 12, SC.brand[1], SC.cta[0], SC.cta[0] + 12], [0, 1, 1, 0, 0, 1, 1, 0], clamp);
  let scene = 1;
  SCENE_STARTS.forEach((s, i) => {
    if (f >= s) scene = i + 1;
  });
  const cam = cameraReadout(f);
  const corner = (l: boolean, t: boolean): React.CSSProperties => ({
    position: "absolute",
    width: 34,
    height: 34,
    left: l ? 40 : undefined,
    right: l ? undefined : 40,
    top: t ? 84 : undefined,
    bottom: t ? undefined : 40,
    borderLeft: l ? "1.5px solid rgba(255,255,255,0.28)" : undefined,
    borderRight: l ? undefined : "1.5px solid rgba(255,255,255,0.28)",
    borderTop: t ? "1.5px solid rgba(255,255,255,0.28)" : undefined,
    borderBottom: t ? undefined : "1.5px solid rgba(255,255,255,0.28)",
  });
  const mono: React.CSSProperties = { fontFamily: MONO, fontWeight: 300, fontSize: 18, letterSpacing: 2, color: C.faint };

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {/* scrims keep the type legible over the globe */}
      <AbsoluteFill
        style={{
          background: [
            "linear-gradient(180deg, rgba(6,6,8,0.92) 0%, rgba(6,6,8,0.55) 16%, rgba(6,6,8,0) 34%)",
            "linear-gradient(0deg, rgba(6,6,8,0.85) 0%, rgba(6,6,8,0.3) 14%, rgba(6,6,8,0) 30%)",
          ].join(", "),
        }}
      />
      <div style={{ opacity: on }}>
        {/* classification strip */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            height: 52,
            background: "rgba(230,57,80,0.13)",
            borderBottom: "1px solid rgba(230,57,80,0.38)",
            display: "flex",
            alignItems: "center",
            padding: `0 ${PAD}px`,
            fontFamily: MONO,
            fontSize: 17,
            letterSpacing: 4,
            fontWeight: 400,
          }}
        >
          <span style={{ color: C.rose }}>UNCLASSIFIED // OSINT</span>
          <span style={{ marginLeft: "auto", color: "rgba(255,139,153,0.6)" }}>PUBLIC SOURCES ONLY</span>
        </div>

        {/* header */}
        <div style={{ position: "absolute", top: 104, left: PAD, opacity: bug }}>
          <Logo width={196} />
        </div>
        <div style={{ position: "absolute", top: 104, right: PAD, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, ...mono, fontSize: 22, color: C.white, fontWeight: 400 }}>
            <LiveDot size={9} />
            {zulu(cam.date)}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14, ...mono }}>
            <span>SIM ×{Math.round(speedAt(f))}</span>
            <span style={{ width: 30, height: 1, background: C.accent }} />
            <span>{`0${scene} / 08`}</span>
          </div>
        </div>

        {/* frame brackets */}
        <div style={corner(true, true)} />
        <div style={corner(false, true)} />
        <div style={corner(true, false)} />
        <div style={corner(false, false)} />

        {/* camera telemetry */}
        <div style={{ position: "absolute", left: PAD, right: PAD, bottom: 58, display: "flex", ...mono, fontSize: 17 }}>
          <span>
            CAM {fmtLat(cam.lat)} {fmtLon(cam.lon)}
          </span>
          <span style={{ marginLeft: "auto" }}>ALT {Math.round(cam.altKm).toLocaleString("en-US")} KM</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
