// The simulation behind the video: one clock, real orbits, real aircraft.
// Everything is in an Earth-fixed frame, in Earth radii, in three.js axes
// (y = north pole, x = 0°E on the equator, -z = 90°E).
import { eciToEcf, eciToGeodetic, gstime, propagate, twoline2satrec, type SatRec } from "satellite.js";
import META from "./data/meta.json";
import SATS from "./data/sats.json";
import FLIGHTS from "./data/flights.json";

export const RE = 6371; // km
export const T0 = new Date(META.t0); // OpenSky snapshot time
export const TOTAL = 1440; // 48 s at 30 fps

// Scene windows (frames). Neighbours overlap by 15 frames to crossfade.
export const SC = {
  hook: [0, 150],
  brand: [135, 270],
  ingest: [255, 480],
  track: [465, 780],
  recon: [765, 1035],
  event: [1020, 1215],
  sensors: [1200, 1320],
  cta: [1305, 1440],
} as const;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Sim speed: x60 throughout, easing down to x20 while we ride with the ISS.
export const speedAt = (f: number) => 60 - 40 * smooth(470, 505, f) * (1 - smooth(760, 795, f));
const CUM = (() => {
  const a = new Float64Array(TOTAL + 2);
  for (let f = 1; f < a.length; f++) a[f] = a[f - 1] + speedAt(f - 1) / 30;
  return a;
})();
export const simSeconds = (f: number) => {
  const i = Math.max(0, Math.min(TOTAL, Math.floor(f)));
  return CUM[i] + (CUM[i + 1] - CUM[i]) * (f - i);
};
export const simDate = (f: number) => new Date(T0.getTime() + simSeconds(f) * 1000);

/* ---------------------------------- math ---------------------------------- */

export type V3 = [number, number, number];
const D2R = Math.PI / 180;
export const llToV = (lat: number, lon: number, r = 1): V3 => {
  const p = lat * D2R,
    l = lon * D2R;
  return [r * Math.cos(p) * Math.cos(l), r * Math.sin(p), -r * Math.cos(p) * Math.sin(l)];
};
export const vToLL = (v: V3) => {
  const r = Math.hypot(v[0], v[1], v[2]);
  return { lat: Math.asin(v[1] / r) / D2R, lon: Math.atan2(-v[2], v[0]) / D2R, r };
};
const ecfToV = (p: { x: number; y: number; z: number }): V3 => [p.x / RE, p.z / RE, -p.y / RE];

// Sun direction (Earth-fixed) from a low-precision solar ephemeris.
export const sunDir = (date: Date): V3 => {
  const n = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * D2R;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R;
  const eps = (23.439 - 0.0000004 * n) * D2R;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
  const lon = (ra - gstime(date)) / D2R;
  return llToV(dec / D2R, ((lon + 540) % 360) - 180);
};

/* ------------------------------- satellites ------------------------------- */

// categories: 0 other, 1 starlink, 2 gnss, 3 geo, 4 station, 5 imaging
type SatRow = [number, string, string];
let recs: { cat: number; rec: SatRec; id: number }[] | null = null;
export const satRecs = () => {
  if (!recs) {
    recs = (SATS as SatRow[]).map(([cat, l1, l2]) => ({ cat, rec: twoline2satrec(l1, l2), id: parseInt(l1.slice(2, 7), 10) }));
  }
  return recs;
};
export const satCount = (SATS as SatRow[]).length;
export const satCats = new Uint8Array((SATS as SatRow[]).map((s) => s[0]));

let lastSatF = -1;
let lastSat: Float32Array | null = null;
export const satPositions = (f: number) => {
  if (f === lastSatF && lastSat) return lastSat;
  const rs = satRecs();
  const out = lastSat && lastSat.length === rs.length * 3 ? lastSat : new Float32Array(rs.length * 3);
  const d = simDate(f);
  const gm = gstime(d);
  for (let i = 0; i < rs.length; i++) {
    const pv = propagate(rs[i].rec, d);
    const p = pv && pv.position;
    if (!p || typeof p === "boolean") {
      out[i * 3] = out[i * 3 + 1] = out[i * 3 + 2] = 0;
      continue;
    }
    const e = eciToEcf(p, gm);
    out[i * 3] = e.x / RE;
    out[i * 3 + 1] = e.z / RE;
    out[i * 3 + 2] = -e.y / RE;
  }
  lastSatF = f;
  lastSat = out;
  return out;
};

const satAtDate = (rec: SatRec, d: Date) => {
  const pv = propagate(rec, d);
  if (!pv || !pv.position || typeof pv.position === "boolean") return null;
  const gm = gstime(d);
  const g = eciToGeodetic(pv.position, gm);
  const v = pv.velocity as { x: number; y: number; z: number };
  return {
    v: ecfToV(eciToEcf(pv.position, gm)),
    lat: g.latitude / D2R,
    lon: g.longitude / D2R,
    altKm: g.height,
    velKms: Math.hypot(v.x, v.y, v.z),
  };
};

const ISS = twoline2satrec(META.iss.line1, META.iss.line2);
export const issAt = (f: number) => satAtDate(ISS, simDate(f))!;
// One full orbit around "now": behind (past) and ahead (future).
export const issTrack = (f: number, minutesBack = 46, minutesAhead = 46, step = 0.5) => {
  const t = simDate(f).getTime();
  const pts: V3[] = [];
  for (let m = -minutesBack; m <= minutesAhead; m += step) pts.push(satAtDate(ISS, new Date(t + m * 60000))!.v);
  return pts;
};

export const recFor = (l1: string, l2: string) => twoline2satrec(l1, l2);
export const subPoint = (rec: SatRec, d: Date) => satAtDate(rec, d);

/* --------------------------------- flights -------------------------------- */

// [lon, lat, alt_m, track_deg, speed_mps, callsign, country]
type FlightRow = [number, number, number, number, number, string, string];
export const flights = FLIGHTS as FlightRow[];
const ALT_EXAG = 9; // aircraft drawn 9x their true altitude so they lift off the dots

const dest = (lat: number, lon: number, brg: number, km: number) => {
  const d = km / RE,
    p1 = lat * D2R,
    l1 = lon * D2R,
    b = brg * D2R;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [p2 / D2R, l2 / D2R] as const;
};

// Head and tail of every aircraft's streak at frame f (dead reckoning from the snapshot).
export const TRAIL_S = 540;
let lastFlF = -1;
let lastFl: { head: Float32Array; tail: Float32Array } | null = null;
export const flightPositions = (f: number) => {
  if (f === lastFlF && lastFl) return lastFl;
  const s = simSeconds(f);
  const n = flights.length;
  const head = lastFl?.head ?? new Float32Array(n * 3);
  const tail = lastFl?.tail ?? new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const [lon, lat, alt, trk, spd] = flights[i];
    const r = 1 + ((Math.max(alt, 300) / 1000) * ALT_EXAG) / RE;
    const [la, lo] = dest(lat, lon, trk, (spd * s) / 1000);
    const [ta, to] = dest(lat, lon, trk, (spd * (s - TRAIL_S)) / 1000);
    head.set(llToV(la, lo, r), i * 3);
    tail.set(llToV(ta, to, r), i * 3);
  }
  lastFlF = f;
  lastFl = { head, tail };
  return lastFl;
};

/* --------------------------------- format --------------------------------- */

export const zulu = (d: Date) => d.toISOString().slice(11, 19) + "Z";
export const fmtLat = (v: number) => `${Math.abs(v).toFixed(2).padStart(5, "0")}°${v >= 0 ? "N" : "S"}`;
export const fmtLon = (v: number) => `${Math.abs(v).toFixed(2).padStart(6, "0")}°${v >= 0 ? "E" : "W"}`;
export const META_DATA = META;
