import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame } from "remotion";
import { Search } from "lucide-react";
import { AOI, GEO_LABEL, pick, project, QUAKE } from "./sceneMath";
import { EVENT_REPLAY, eventClock, LOCK_F, RECON, RECON_PASSES, SEQ, SEQ_SPAN_MS } from "./Globe";
import { Logo } from "./Logo";
import { fmtLat, fmtLon, issAt, META_DATA, SC, flights, llToV, type V3 } from "./sim";
import QUAKES from "./data/quakes.json";
import { ACCENT_TEXT, C, clamp, GLASS, MONO, PAD, SANS } from "./theme";
import { Accent, Brackets, Caret, H1, H2, LABEL, LiveDot, Pointer, RevealLine, Ripple, SUB, Tag, useAppear, useFade } from "./ui";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const ease = Easing.inOut(Easing.cubic);

/* ----------------------------------- Hook ---------------------------------- */

type Q = [number, number, number, number, number, string, string, number];
const TICKER: { k: string; t: string }[] = (() => {
  const fl = flights.filter((r) => r[5] && r[2] > 9000).slice(40, 400);
  const pick = (i: number) => fl[(i * 37) % fl.length];
  const qs = (QUAKES.quakes as unknown as Q[]).filter((q) => q[3] >= 4.5).slice(0, 12);
  const out: { k: string; t: string }[] = [];
  const p = RECON_PASSES;
  for (let i = 0; i < 14; i++) {
    const a = pick(i);
    out.push({
      k: "ADS-B",
      t: `${a[5].padEnd(8)} FL${String(Math.round(a[2] / 30.48 / 100)).padStart(3, "0")}  ${String(Math.round(a[4] * 1.944)).padStart(3)} KT  ${String(a[3]).padStart(3, "0")}°`,
    });
    if (i % 2 === 0) {
      const s = p[(i / 2) % p.length];
      out.push({ k: "TLE", t: `${s.name.slice(0, 20).padEnd(20)} ${s.norad}` });
    }
    if (i % 3 === 1) {
      const q = qs[i % qs.length];
      out.push({ k: "USGS", t: `M${q[3].toFixed(1)}  ${q[5].replace(/^.* of /, "").slice(0, 22)}` });
    }
  }
  return out;
})();

const Ticker: React.FC<{ top: number }> = ({ top }) => {
  const frame = useCurrentFrame();
  const fade = useFade();
  const rowH = 38;
  const off = frame * 1.25;
  const first = Math.floor(off / rowH);
  const o = interpolate(frame, [30, 55], [0, 1], clamp) * fade;
  return (
    <div
      style={{
        position: "absolute",
        top,
        left: PAD,
        right: PAD,
        height: rowH * 7,
        overflow: "hidden",
        opacity: o,
        maskImage: "linear-gradient(180deg, transparent, #000 30%, #000 70%, transparent)",
        WebkitMaskImage: "linear-gradient(180deg, transparent, #000 30%, #000 70%, transparent)",
      }}
    >
      {Array.from({ length: 9 }, (_, i) => {
        const idx = first + i;
        const r = TICKER[idx % TICKER.length];
        return (
          <div
            key={idx}
            style={{
              position: "absolute",
              top: idx * rowH - off,
              left: 0,
              right: 0,
              display: "flex",
              gap: 26,
              fontFamily: MONO,
              fontWeight: 300,
              fontSize: 21,
              letterSpacing: 1,
              whiteSpace: "pre",
            }}
          >
            <span style={{ width: 86, color: C.rose }}>{r.k}</span>
            <span style={{ color: C.muted }}>{r.t}</span>
          </div>
        );
      })}
    </div>
  );
};

export const Hook: React.FC = () => (
  <AbsoluteFill style={{ fontFamily: SANS }}>
    <div style={{ position: "absolute", top: 236, left: PAD, right: PAD }}>
      <Accent delay={4} />
      <div style={{ height: 34 }} />
      <RevealLine delay={8} style={H1}>
        The planet is
      </RevealLine>
      <RevealLine delay={15} style={{ ...H1, ...ACCENT_TEXT }}>
        broadcasting.
      </RevealLine>
      <div style={{ height: 30 }} />
      <RevealLine delay={28} style={SUB}>
        Transponders. Orbits. Seismographs.
      </RevealLine>
      <RevealLine delay={34} style={SUB}>
        All of it public.
      </RevealLine>
    </div>
    <Ticker top={1530} />
  </AbsoluteFill>
);

/* ----------------------------------- Brand --------------------------------- */

export const Brand: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useFade();
  const wipe = interpolate(frame, [6, 44], [100, 0], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ fontFamily: SANS, padding: `250px ${PAD}px 0` }}>
      <div style={{ clipPath: `inset(-10% ${wipe}% -10% 0)`, opacity: fade }}>
        <Logo width={760} />
      </div>
      <div style={{ height: 50 }} />
      <Accent delay={30} />
      <div style={{ height: 32 }} />
      <RevealLine delay={34} style={{ fontSize: 54, fontWeight: 300, lineHeight: 1.18, color: C.white, letterSpacing: -0.5 }}>
        A live 3D intelligence
      </RevealLine>
      <RevealLine delay={40} style={{ fontSize: 54, fontWeight: 300, lineHeight: 1.18, color: C.white, letterSpacing: -0.5 }}>
        console for planet Earth.
      </RevealLine>
      <div style={{ height: 26 }} />
      <RevealLine delay={56} style={{ fontFamily: MONO, fontWeight: 300, fontSize: 24, letterSpacing: 4, color: C.rose }}>
        OSINT · REAL TIME · 3D
      </RevealLine>
    </AbsoluteFill>
  );
};

/* ---------------------------------- Ingest --------------------------------- */

const FEEDS = [
  { src: "CelesTrak", req: "GET celestrak.org/NORAD/elements/gp.php?GROUP=active", n: META_DATA.satCount, unit: "objects", kb: 2597 },
  { src: "OpenSky Network", req: "GET opensky-network.org/api/states/all", n: META_DATA.flights, unit: "aircraft", kb: 1457 },
  { src: "USGS", req: "GET earthquake.usgs.gov/…/summary/2.5_week.geojson", n: META_DATA.quakes, unit: "events · 7 d", kb: 349 },
  { src: "UCS Satellite Database", req: "operators · owners · purposes", n: META_DATA.ucsRecords, unit: "records", kb: 84 },
  { src: "Natural Earth", req: "admin-0 boundaries · populated places", n: META_DATA.countries, unit: "boundaries", kb: 924 },
];

const FeedRow: React.FC<{ feed: (typeof FEEDS)[number]; start: number; last: boolean }> = ({ feed, start, last }) => {
  const frame = useCurrentFrame();
  const fade = useFade();
  const a = useAppear(start - 6, 22, 120);
  const prog = interpolate(frame, [start, start + 26], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
  const done = prog >= 1;
  const spin = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"[Math.floor(frame / 2) % 10];
  return (
    <div
      style={{
        opacity: a.o,
        transform: `translateX(${(1 - a.s) * 40}px)`,
        padding: "16px 0",
        borderBottom: last ? undefined : "1px solid rgba(255,255,255,0.08)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <span style={{ width: 22, fontFamily: MONO, fontSize: 22, color: done ? C.accent : C.faint }}>
          {done ? <LiveDot size={10} /> : spin}
        </span>
        <span style={{ fontSize: 31, fontWeight: 300, color: C.white }}>{feed.src}</span>
        <span style={{ marginLeft: "auto", fontFamily: MONO, fontSize: 31, fontWeight: 400, color: done ? C.white : C.muted }}>
          {fmt(feed.n * prog)}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 8, paddingLeft: 38 }}>
        <span style={{ fontFamily: MONO, fontSize: 16.5, fontWeight: 300, color: C.faint, whiteSpace: "nowrap", overflow: "hidden", maxWidth: 560 }}>
          {feed.req}
        </span>
        <span style={{ marginLeft: "auto", fontFamily: MONO, fontSize: 16.5, fontWeight: 300, color: done ? C.rose : C.faint, whiteSpace: "nowrap" }}>
          {done ? `200 · ${fmt(feed.kb)} KB · ${feed.unit}` : `${fmt(feed.kb * prog)} KB`}
        </span>
      </div>
      <div style={{ marginTop: 10, marginLeft: 38, height: 2, background: "rgba(255,255,255,0.08)", opacity: fade }}>
        <div style={{ width: `${prog * 100}%`, height: 2, background: done ? "rgba(230,57,80,0.55)" : C.white }} />
      </div>
    </div>
  );
};

export const Ingest: React.FC<{ start: number }> = ({ start }) => {
  const frame = useCurrentFrame();
  const g = frame + start;
  const h = useAppear(2);
  const panel = useAppear(8, 22, 90);
  const online = FEEDS.filter((_, i) => frame >= 24 + i * 24 + 26).length;
  // labels on the wide shot
  const lbl = interpolate(frame, [110, 135, 200, 215], [0, 1, 1, 0], clamp) * useFade();
  const geoP = project(g, GEO_LABEL(g));
  const leo = project(g, llToV(-8, 0, 1.15));
  return (
    <AbsoluteFill style={{ fontFamily: SANS }}>
      <div style={{ position: "absolute", top: 236, left: PAD, right: PAD, opacity: h.o, transform: `translateY(${(1 - h.s) * 30}px)` }}>
        <div style={H2}>
          Every public <span style={ACCENT_TEXT}>signal.</span>
        </div>
        <div style={{ ...SUB, marginTop: 16 }}>Fused into one live globe.</div>
      </div>

      <Tag x={geoP.x} y={geoP.y} o={geoP.hidden ? 0 : lbl} label="GEO BELT" sub="35,786 KM · 547 OBJECTS" dx={-60} dy={-62} />
      <Tag x={leo.x} y={leo.y} o={leo.hidden ? 0 : lbl} label="LOW EARTH ORBIT" sub={`${fmt(META_DATA.satCounts[1])} STARLINK`} dx={90} dy={70} color="#ffffff" />

      <div
        style={{
          ...GLASS,
          position: "absolute",
          left: 56,
          right: 56,
          top: 1262,
          borderRadius: 34,
          padding: "26px 36px 18px",
          opacity: panel.o,
          transform: `translateY(${(1 - panel.s) * 80}px)`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", marginBottom: 4 }}>
          <span style={LABEL}>Signal ingest</span>
          <span style={{ ...LABEL, marginLeft: "auto", color: online === FEEDS.length ? C.rose : C.faint }}>
            {online} / {FEEDS.length} online
          </span>
        </div>
        {FEEDS.map((fd, i) => (
          <FeedRow key={fd.src} feed={fd} start={24 + i * 24} last={i === FEEDS.length - 1} />
        ))}
      </div>
    </AbsoluteFill>
  );
};

/* ----------------------------------- Track --------------------------------- */

const GRAB_F = 540;
const RELEASE_F = 585;
const GRAB_XY = { x: 780, y: 1180 };
let grabbed: V3 | null = null;
const grabPoint = () => (grabbed ??= pick(GRAB_F, GRAB_XY.x, GRAB_XY.y));

export const Track: React.FC<{ start: number }> = ({ start }) => {
  const frame = useCurrentFrame();
  const fade = useFade();
  const g = frame + start;
  const h = useAppear(2);
  const iss = issAt(g);
  const ip = project(g, iss.v);

  // pointer: in, grab, drag (follows the grabbed ground point), over to the ISS, click
  let px = GRAB_XY.x + 140,
    py = GRAB_XY.y + 260;
  if (g < GRAB_F) {
    const t = interpolate(g, [520, GRAB_F], [0, 1], { ...clamp, easing: ease });
    px = interpolate(t, [0, 1], [GRAB_XY.x + 140, GRAB_XY.x]);
    py = interpolate(t, [0, 1], [GRAB_XY.y + 260, GRAB_XY.y]);
  } else if (g <= RELEASE_F) {
    const gp = project(g, grabPoint()!);
    px = gp.x;
    py = gp.y;
  } else {
    const rel = project(RELEASE_F, grabPoint()!);
    const t = interpolate(g, [RELEASE_F + 2, 604], [0, 1], { ...clamp, easing: ease });
    px = interpolate(t, [0, 1], [rel.x, ip.x]);
    py = interpolate(t, [0, 1], [rel.y, ip.y]);
    if (g > 604) {
      px = ip.x;
      py = ip.y;
    }
  }
  const pointerO = interpolate(g, [518, 528, 630, 642], [0, 1, 1, 0], clamp) * fade;
  const down = interpolate(g, [GRAB_F - 3, GRAB_F, RELEASE_F, RELEASE_F + 3, LOCK_F - 3, LOCK_F, LOCK_F + 2, LOCK_F + 5], [0, 1, 1, 0, 0, 1, 1, 0], clamp);
  const hover = interpolate(g, [598, 604, LOCK_F, LOCK_F + 6], [0, 1, 1, 0], clamp) * fade;

  // lock
  const lockS = spring({ frame: g - LOCK_F, fps: 30, config: { damping: 16, stiffness: 140 } });
  const grow = interpolate(g, [640, 690], [0, 1], { ...clamp, easing: ease });
  const bSize = interpolate(lockS, [0, 1], [300, 120]) + grow * 260;
  const lockO = (g >= LOCK_F ? 1 : 0) * interpolate(g, [LOCK_F, LOCK_F + 4], [0, 1], clamp) * fade;
  const tagO = interpolate(g, [LOCK_F + 14, LOCK_F + 26], [0, 1], clamp) * fade;

  // ISS marker before the lock (white dot is drawn by the satellite layer)
  const pulse = (g % 30) / 30;
  const markO = interpolate(g, [500, 520, LOCK_F, LOCK_F + 8], [0, 1, 1, 0], clamp) * fade * (ip.hidden ? 0 : 1);

  const card = useAppear(LOCK_F - start + 34, 22, 90);
  const line2 = useAppear(LOCK_F - start + 8, 22, 90);

  const stats: [string, string][] = [
    ["ALTITUDE", `${iss.altKm.toFixed(1)} km`],
    ["VELOCITY", `${iss.velKms.toFixed(2)} km/s`],
    ["INCLINATION", `${META_DATA.iss.incDeg.toFixed(2)}°`],
    ["PERIOD", `${META_DATA.iss.periodMin} min`],
    ["SUB-POINT", `${fmtLat(iss.lat)} ${fmtLon(iss.lon)}`],
    ["NORAD / INTL", `25544 · ${META_DATA.iss.intl}`],
  ];

  return (
    <AbsoluteFill style={{ fontFamily: SANS }}>
      <div style={{ position: "absolute", top: 236, left: PAD, right: PAD, opacity: h.o, transform: `translateY(${(1 - h.s) * 30}px)` }}>
        <div style={H2}>Click anything.</div>
        <div style={{ ...H2, ...ACCENT_TEXT, opacity: line2.o, transform: `translateY(${(1 - line2.s) * 20}px)` }}>Track it.</div>
        <div style={{ ...SUB, marginTop: 18 }}>Every dot is a real object, in its real place.</div>
      </div>

      {/* ISS marker + hover */}
      {markO > 0 ? (
        <div
          style={{
            position: "absolute",
            left: ip.x - 14 - pulse * 16,
            top: ip.y - 14 - pulse * 16,
            width: 28 + pulse * 32,
            height: 28 + pulse * 32,
            borderRadius: 999,
            border: `1.5px solid ${C.white}`,
            opacity: markO * (1 - pulse),
          }}
        />
      ) : null}
      <Tag x={ip.x} y={ip.y} o={hover} label="ISS (ZARYA)" sub="NORAD 25544 · CLICK TO TRACK" dx={-80} dy={-90} color="#ffffff" />

      <Brackets x={ip.x} y={ip.y} size={bSize} o={lockO} rot={(1 - lockS) * 45} />
      {tagO > 0 ? (
        <div
          style={{
            position: "absolute",
            left: ip.x - bSize / 2,
            top: ip.y - bSize / 2 - 40,
            fontFamily: MONO,
            fontSize: 19,
            letterSpacing: 3,
            color: C.rose,
            opacity: tagO,
            whiteSpace: "nowrap",
          }}
        >
          TGT-01 · LOCKED · SGP4
        </div>
      ) : null}

      <Ripple x={ip.x} y={ip.y} t={interpolate(g, [LOCK_F, LOCK_F + 22], [0, 1], clamp)} />
      <Pointer x={px} y={py} o={pointerO} down={down} />

      {/* target card */}
      <div
        style={{
          ...GLASS,
          position: "absolute",
          left: 56,
          right: 56,
          top: 1318,
          borderRadius: 34,
          padding: "28px 36px 30px",
          opacity: card.o,
          transform: `translateY(${(1 - card.s) * 80}px)`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <LiveDot size={10} />
          <span style={{ ...LABEL, color: C.rose }}>Tracking · TGT-01</span>
          <span style={{ ...LABEL, marginLeft: "auto" }}>Live · SGP4</span>
        </div>
        <div style={{ fontSize: 58, fontWeight: 300, color: C.white, marginTop: 14, letterSpacing: -0.5 }}>ISS (ZARYA)</div>
        <div style={{ fontSize: 24, fontWeight: 300, color: C.faint, marginTop: 4 }}>NASA / Multinational · Space Science · UCS registry</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 30, rowGap: 20, marginTop: 26 }}>
          {stats.map(([k, v]) => (
            <div key={k}>
              <div style={{ ...LABEL, fontSize: 15 }}>{k}</div>
              <div style={{ fontFamily: MONO, fontWeight: 400, fontSize: 27, color: C.white, marginTop: 6, whiteSpace: "nowrap" }}>{v}</div>
            </div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ----------------------------------- Recon --------------------------------- */

const QUERY = "Which satellites can image the Strait of Hormuz in the next 12 hours?";

export const Recon: React.FC<{ start: number }> = ({ start }) => {
  const frame = useCurrentFrame();
  const fade = useFade();
  const g = frame + start;
  const h = useAppear(2);
  const bar = useAppear(14, 22, 100);
  const typed = QUERY.slice(0, Math.floor(interpolate(frame, [26, 84], [0, QUERY.length], clamp)));
  const sent = interpolate(frame, [88, 92], [0, 1], clamp);
  const panel = useAppear(94, 22, 90);
  const aoi = project(g, llToV(AOI.lat, AOI.lon, 1.002));
  const aoiO = interpolate(frame, [84, 100], [0, 1], clamp) * fade;
  const local = g - RECON.start;
  const active = Math.floor(local / RECON.slot);

  return (
    <AbsoluteFill style={{ fontFamily: SANS }}>
      <div style={{ position: "absolute", top: 236, left: PAD, right: PAD, opacity: h.o, transform: `translateY(${(1 - h.s) * 30}px)` }}>
        <div style={H2}>
          Know what's <span style={ACCENT_TEXT}>overhead.</span>
        </div>
        <div style={{ ...SUB, marginTop: 16 }}>Every imaging pass over a point, before it happens.</div>
      </div>

      {/* ask bar */}
      <div
        style={{
          ...GLASS,
          position: "absolute",
          left: 56,
          right: 56,
          top: 470,
          borderRadius: 30,
          padding: "22px 30px",
          display: "flex",
          alignItems: "flex-start",
          gap: 20,
          opacity: bar.o,
          transform: `translateY(${(1 - bar.s) * 30}px)`,
          border: `1px solid ${sent > 0 ? "rgba(230,57,80,0.55)" : "rgba(255,255,255,0.17)"}`,
        }}
      >
        <Search size={34} color={C.white} strokeWidth={1.4} style={{ marginTop: 4, opacity: 0.8, flexShrink: 0 }} />
        <div style={{ fontSize: 33, fontWeight: 300, color: C.white, lineHeight: 1.3, minHeight: 86 }}>
          {typed}
          {sent < 1 ? <Caret size={33} /> : null}
        </div>
      </div>

      <Tag x={aoi.x} y={aoi.y} o={aoi.hidden ? 0 : aoiO} label="AOI · STRAIT OF HORMUZ" sub={`${fmtLat(AOI.lat)} ${fmtLon(AOI.lon)}`} dx={-70} dy={-60} />

      {/* access windows */}
      <div
        style={{
          ...GLASS,
          position: "absolute",
          left: 56,
          right: 56,
          top: 1236,
          borderRadius: 34,
          padding: "26px 32px 22px",
          opacity: panel.o,
          transform: `translateY(${(1 - panel.s) * 80}px)`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center" }}>
          <span style={{ ...LABEL, color: C.rose }}>Access windows</span>
          <span style={{ ...LABEL, marginLeft: "auto" }}>Next 12 h · {RECON_PASSES.length} passes</span>
        </div>
        <div style={{ marginTop: 14 }}>
          {RECON_PASSES.map((p, i) => {
            const rowA = interpolate(frame, [98 + i * 4, 108 + i * 4], [0, 1], clamp) * fade;
            const on = i === active ? interpolate(local - i * RECON.slot, [0, 5], [0, 1], clamp) : i < active ? 0 : 0;
            const lit = !p.sar && p.sunElev > 5;
            const cond = p.sar ? "ALL-WEATHER" : lit ? "DAYLIGHT" : "DARK";
            const short = p.name.replace(/ \(.*\)$/, "");
            return (
              <div
                key={p.norad}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 18,
                  fontFamily: MONO,
                  fontSize: 23,
                  fontWeight: 300,
                  padding: "11px 14px",
                  margin: "0 -14px",
                  borderRadius: 12,
                  opacity: rowA,
                  background: `rgba(230,57,80,${0.2 * on})`,
                  color: C.white,
                  whiteSpace: "nowrap",
                }}
              >
                <span style={{ width: 96, color: on > 0.5 ? C.white : C.rose }}>{p.time.slice(11, 16)}Z</span>
                <span style={{ width: 268, overflow: "hidden" }}>{short}</span>
                <span style={{ width: 196, color: C.muted }}>
                  {p.sar ? "SAR" : "EO"} · {p.gsdM < 1 ? `${Math.round(p.gsdM * 100)} cm` : `${p.gsdM} m`}
                </span>
                <span style={{ marginLeft: "auto", fontSize: 17, letterSpacing: 2, color: cond === "DARK" ? C.faint : C.rose }}>{cond}</span>
              </div>
            );
          })}
        </div>
        <div style={{ ...LABEL, fontSize: 14, letterSpacing: 2, marginTop: 14, color: C.ghost }}>
          SGP4 on public element sets · off-nadir ≤ 30° · sun at target
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ----------------------------------- Event --------------------------------- */

const MAIN = QUAKES.main as unknown as Q;
const SEQ_EVENTS = SEQ.filter((q) => q[6] !== MAIN[6]);

export const Event: React.FC<{ start: number }> = ({ start }) => {
  const frame = useCurrentFrame();
  const fade = useFade();
  const g = frame + start;
  const h = useAppear(2);
  const card = useAppear(40, 22, 90);
  const ep = project(g, llToV(QUAKE.lat, QUAKE.lon, 1.002));
  const epO = interpolate(g, [EVENT_REPLAY[0] - 10, EVENT_REPLAY[0] + 5], [0, 1], clamp) * fade;
  const clock = eventClock(g);
  const tMs = clock * SEQ_SPAN_MS;
  const shown = SEQ_EVENTS.filter((q) => q[4] - MAIN[4] <= tMs).length;
  const hh = Math.floor(tMs / 3600000);
  const mm = Math.floor((tMs % 3600000) / 60000);
  const when = new Date(MAIN[4]);
  const date = `${String(when.getUTCDate()).padStart(2, "0")} ${when.toLocaleString("en-US", { month: "short", timeZone: "UTC" }).toUpperCase()} ${when.getUTCFullYear()} · ${when.toISOString().slice(11, 19)}Z`;

  return (
    <AbsoluteFill style={{ fontFamily: SANS }}>
      <div style={{ position: "absolute", top: 236, left: PAD, right: PAD, opacity: h.o, transform: `translateY(${(1 - h.s) * 30}px)` }}>
        <div style={H2}>Events,</div>
        <div style={{ ...H2, ...ACCENT_TEXT }}>as they happen.</div>
      </div>

      <Tag x={ep.x} y={ep.y} o={ep.hidden ? 0 : epO} label="EPICENTER" sub={`${fmtLat(QUAKE.lat)} ${fmtLon(QUAKE.lon)}`} dx={-80} dy={-110} color="#ffffff" />

      <div
        style={{
          ...GLASS,
          position: "absolute",
          left: 56,
          right: 56,
          top: 1290,
          borderRadius: 34,
          padding: "28px 36px 30px",
          opacity: card.o,
          transform: `translateY(${(1 - card.s) * 80}px)`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <span
            style={{
              fontFamily: MONO,
              fontSize: 17,
              letterSpacing: 3,
              color: C.white,
              background: "rgba(230,57,80,0.3)",
              border: "1px solid rgba(230,57,80,0.7)",
              borderRadius: 999,
              padding: "6px 16px",
            }}
          >
            SEISMIC
          </span>
          <span style={{ ...LABEL, color: C.rose }}>USGS · {MAIN[6]}</span>
          <span
            style={{
              marginLeft: "auto",
              fontFamily: MONO,
              fontSize: 15,
              letterSpacing: 2.5,
              color: C.rose,
              border: "1px solid rgba(255,139,153,0.45)",
              borderRadius: 999,
              padding: "6px 14px",
            }}
          >
            TSUNAMI FLAG
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 22, marginTop: 18 }}>
          <span style={{ fontSize: 92, fontWeight: 300, color: C.white, letterSpacing: -2, lineHeight: 1 }}>M{MAIN[3].toFixed(1)}</span>
          <span style={{ fontSize: 30, fontWeight: 300, color: C.muted, lineHeight: 1.25 }}>{MAIN[5]}</span>
        </div>
        <div style={{ fontFamily: MONO, fontSize: 19, fontWeight: 300, letterSpacing: 1.5, color: C.faint, marginTop: 16 }}>
          {date} · DEPTH {MAIN[2]} KM
        </div>

        {/* sequence replay */}
        <div style={{ display: "flex", alignItems: "baseline", marginTop: 26 }}>
          <span style={LABEL}>Sequence replay</span>
          <span style={{ marginLeft: "auto", fontFamily: MONO, fontSize: 22, color: C.white }}>
            T+{String(hh).padStart(2, "0")}:{String(mm).padStart(2, "0")}
          </span>
        </div>
        <div style={{ position: "relative", height: 58, marginTop: 12, borderBottom: "1px solid rgba(255,255,255,0.16)", opacity: fade }}>
          {SEQ_EVENTS.map((q) => {
            const x = (q[4] - MAIN[4]) / SEQ_SPAN_MS;
            const on = x <= clock;
            return (
              <div
                key={q[6]}
                style={{
                  position: "absolute",
                  left: `${x * 100}%`,
                  bottom: 0,
                  width: 2,
                  height: 8 + (q[3] - 2.5) * 13,
                  background: on ? C.accent : "rgba(255,255,255,0.12)",
                }}
              />
            );
          })}
          <div style={{ position: "absolute", left: `${clock * 100}%`, top: -6, bottom: -6, width: 2, background: C.white, boxShadow: "0 0 12px #fff" }} />
        </div>
        <div style={{ display: "flex", marginTop: 14, fontFamily: MONO, fontSize: 19, fontWeight: 300, color: C.muted }}>
          <span>
            AFTERSHOCKS M2.5+ <span style={{ color: C.white }}>{shown}</span>
          </span>
          <span style={{ marginLeft: "auto" }}>WITHIN 400 KM</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ---------------------------------- Sensors -------------------------------- */

const MODES = [
  { id: "STANDARD", filter: "none" },
  { id: "NVG", filter: "grayscale(1) brightness(2.1) sepia(1) hue-rotate(62deg) saturate(4.5) contrast(1.2)" },
  { id: "FLIR", filter: "grayscale(1) brightness(1.7) contrast(1.8)" },
  { id: "CRT", filter: "saturate(1.4) contrast(1.25) brightness(1.2) blur(0.6px)" },
];
const MODE_AT = [0, 30, 54, 78]; // local frames where each mode's sweep starts
const SWEEP = 10;

export const Sensors: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useFade();
  const h = useAppear(2);
  const chips = useAppear(6, 22, 100);
  const prog = MODE_AT.map((s) => interpolate(frame, [s, s + SWEEP], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) }));
  let current = 0;
  MODE_AT.forEach((s, i) => {
    if (frame >= s + SWEEP / 2) current = i;
  });
  const top = 150,
    bottom = 1920;
  const span = bottom - top;
  return (
    <AbsoluteFill style={{ fontFamily: SANS }}>
      {/* sensor looks: each mode is revealed top-down by a sweep */}
      {MODES.map((m, i) => {
        if (i === 0) return null;
        const a = prog[i];
        const b = i + 1 < MODES.length ? prog[i + 1] : 0;
        if (a <= 0 || b >= 1) return null;
        // this look covers the band between the next sweep (above) and its own
        // sweep (below). The clip sits on the filtered element itself: a
        // clip-path on a parent would cut backdrop-filter off from the globe.
        const clip = `inset(${top + b * span}px 0 ${(1 - a) * span + (1920 - bottom)}px 0)`;
        return (
          <React.Fragment key={m.id}>
            <div
              style={{
                position: "absolute",
                inset: 0,
                clipPath: clip,
                backdropFilter: m.filter,
                WebkitBackdropFilter: m.filter,
                opacity: fade,
              }}
            />
            {/* scanlines / vignette per look */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                clipPath: clip,
                opacity: fade,
                background:
                  m.id === "CRT"
                    ? "repeating-linear-gradient(0deg, rgba(0,0,0,0.38) 0px, rgba(0,0,0,0.38) 2px, transparent 2px, transparent 5px), radial-gradient(ellipse at 50% 55%, transparent 50%, rgba(0,0,0,0.6) 100%)"
                    : m.id === "NVG"
                      ? "repeating-linear-gradient(0deg, rgba(0,0,0,0.22) 0px, rgba(0,0,0,0.22) 1px, transparent 1px, transparent 3px), radial-gradient(ellipse at 50% 55%, transparent 42%, rgba(0,0,0,0.8) 100%)"
                      : "radial-gradient(ellipse at 50% 55%, transparent 55%, rgba(0,0,0,0.55) 100%)",
              }}
            />
          </React.Fragment>
        );
      })}
      {/* sweep lines */}
      {MODES.map((m, i) =>
        i > 0 && prog[i] > 0 && prog[i] < 1 ? (
          <div
            key={`s${m.id}`}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: top + prog[i] * span - 1,
              height: 2,
              background: C.white,
              boxShadow: `0 0 24px 6px ${C.accent}`,
              opacity: fade,
            }}
          />
        ) : null,
      )}

      {/* FLIR reticle */}
      {current === 2 ? (
        <div style={{ position: "absolute", left: 540, top: 1000, opacity: fade }}>
          {[
            [-130, 0, 90, 1.5],
            [40, 0, 90, 1.5],
            [0, -130, 1.5, 90],
            [0, 40, 1.5, 90],
          ].map(([x, y, w, hh], k) => (
            <div key={k} style={{ position: "absolute", left: x, top: y, width: w, height: hh, background: "rgba(255,255,255,0.85)" }} />
          ))}
          <div style={{ position: "absolute", left: 160, top: -150, fontFamily: MONO, fontSize: 18, letterSpacing: 2, color: "#fff", whiteSpace: "nowrap" }}>
            WHT HOT · FOV 34°
          </div>
        </div>
      ) : null}

      <div style={{ position: "absolute", top: 236, left: PAD, right: PAD, opacity: h.o, transform: `translateY(${(1 - h.s) * 30}px)` }}>
        <div style={H2}>See it like</div>
        <div style={{ ...H2, ...ACCENT_TEXT }}>an analyst.</div>
        <div style={{ ...SUB, marginTop: 16 }}>Sensor looks over the live globe.</div>
      </div>

      <div style={{ position: "absolute", left: 56, right: 56, top: 1640, opacity: chips.o, transform: `translateY(${(1 - chips.s) * 30}px)` }}>
        <div style={{ ...LABEL, marginBottom: 16, marginLeft: 8 }}>
          Sensor · <span style={{ color: C.rose }}>{MODES[current].id}</span>
        </div>
        <div style={{ display: "flex", gap: 14 }}>
          {MODES.map((m, i) => (
            <div
              key={m.id}
              style={{
                ...GLASS,
                flex: 1,
                textAlign: "center",
                borderRadius: 999,
                padding: "16px 0",
                fontFamily: MONO,
                fontSize: 21,
                letterSpacing: 3,
                color: i === current ? C.white : C.muted,
                background: i === current ? "rgba(230,57,80,0.28)" : GLASS.background,
                border: i === current ? "1px solid rgba(230,57,80,0.8)" : GLASS.border,
              }}
            >
              {m.id}
            </div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ------------------------------------ CTA ---------------------------------- */

export const Cta: React.FC = () => {
  const frame = useCurrentFrame();
  const fade = useFade();
  const wipe = interpolate(frame, [8, 46], [100, 0], { ...clamp, easing: Easing.out(Easing.cubic) });
  const pill = useAppear(44);
  const foot = useAppear(64);
  return (
    <AbsoluteFill style={{ fontFamily: SANS }}>
      <div style={{ position: "absolute", top: 290, left: PAD, right: PAD }}>
        <div style={{ clipPath: `inset(-10% ${wipe}% -10% 0)`, opacity: fade }}>
          <Logo width={740} />
        </div>
        <div style={{ height: 50 }} />
        <Accent delay={28} />
        <div style={{ height: 32 }} />
        <RevealLine delay={32} style={{ fontSize: 56, fontWeight: 300, lineHeight: 1.16, color: C.white, letterSpacing: -0.5 }}>
          Open-source intelligence
        </RevealLine>
        <RevealLine delay={38} style={{ fontSize: 56, fontWeight: 300, lineHeight: 1.16, color: C.white, letterSpacing: -0.5 }}>
          for planet Earth.
        </RevealLine>
        <div style={{ height: 40 }} />
        <div
          style={{
            ...GLASS,
            display: "inline-flex",
            alignItems: "center",
            gap: 16,
            borderRadius: 999,
            padding: "18px 30px",
            fontFamily: MONO,
            fontSize: 24,
            letterSpacing: 2,
            color: C.white,
            opacity: pill.o,
            transform: `translateY(${(1 - pill.s) * 24}px)`,
          }}
        >
          <LiveDot size={10} />
          LIVE · LOCAL · IN YOUR BROWSER
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: PAD,
          right: PAD,
          bottom: 112,
          opacity: foot.o,
          fontFamily: MONO,
          fontWeight: 300,
          fontSize: 16,
          letterSpacing: 1.5,
          lineHeight: 1.7,
          color: C.faint,
        }}
      >
        <div>Public sources only. Every layer cites its own.</div>
        <div style={{ color: C.ghost }}>CelesTrak · OpenSky Network · USGS · UCS · Natural Earth · Yale BSC</div>
      </div>
    </AbsoluteFill>
  );
};

export { SC };
