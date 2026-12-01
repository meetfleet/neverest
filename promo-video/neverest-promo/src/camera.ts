// One continuous camera move for the whole film, shared by the 3D canvas and
// the HTML overlay (which projects real positions to place locks and labels).
import * as THREE from "three";
import { issAt, llToV, RE, simDate, vToLL, type V3 } from "./sim";
import { H, W } from "./theme";

export type Cam = {
  lat: number;
  lon: number;
  tr: number; // radius of the point looked at (0 = Earth's centre, 1 = surface)
  d: number; // distance from that point, Earth radii
  tilt: number; // degrees away from looking straight down
  hdg: number; // heading of the view, degrees from north
  dy: number; // px: where the target sits below the frame centre
};
type Key = { f: number; c: Cam | ((f: number) => Cam) };

export const FOV = 34;
export const AOI = { lat: 26.566, lon: 56.25 }; // Strait of Hormuz
export const QUAKE = { lat: 51.769, lon: 177.149 }; // M7.4, 30 Nov 2026

const issBearing = (f: number) => {
  const a = issAt(f);
  const b = issAt(f + 2);
  const p1 = (a.lat * Math.PI) / 180,
    p2 = (b.lat * Math.PI) / 180,
    dl = ((b.lon - a.lon) * Math.PI) / 180;
  return (Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) * 180) / Math.PI;
};

const follow =
  (d: number, tilt: number, dh: number, dy: number) =>
  (f: number): Cam => {
    const s = issAt(f);
    return { lat: s.lat, lon: s.lon, tr: 1 + s.altKm / RE, d, tilt, hdg: issBearing(f) + dh, dy };
  };

const KEYS: Key[] = [
  // Hook + Brand: night over Europe, Africa and the Gulf; day on the Atlantic rim
  { f: 0, c: { lat: 26, lon: 40, tr: 0, d: 14, tilt: 0, hdg: 0, dy: 150 } },
  { f: 160, c: { lat: 22, lon: 20, tr: 0, d: 7.4, tilt: 0, hdg: 0, dy: 170 } },
  { f: 285, c: { lat: 18, lon: 6, tr: 0, d: 7.6, tilt: 0, hdg: 0, dy: 330 } },
  // Ingest: pull back until the GEO belt fits
  { f: 420, c: { lat: 34, lon: 28, tr: 0, d: 16.5, tilt: 0, hdg: 0, dy: 60 } },
  { f: 470, c: { lat: 26, lon: 36, tr: 0, d: 15, tilt: 0, hdg: 0, dy: 60 } },
  // Track: come back in over the southern Indian Ocean, drag east, click the ISS
  { f: 525, c: { lat: -34, lon: 42, tr: 0, d: 4.3, tilt: 0, hdg: 0, dy: 40 } },
  { f: 540, c: { lat: -34, lon: 42, tr: 0, d: 4.3, tilt: 0, hdg: 0, dy: 40 } },
  { f: 585, c: { lat: -40, lon: 78, tr: 0, d: 4.1, tilt: 0, hdg: 0, dy: 40 } },
  { f: 612, c: { lat: -40, lon: 79, tr: 0, d: 4.05, tilt: 0, hdg: 0, dy: 40 } },
  { f: 668, c: follow(0.27, 70, 112, 150) },
  { f: 790, c: follow(0.23, 73, 128, 150) },
  // Recon: up and over to the Strait of Hormuz
  { f: 825, c: { lat: -2, lon: 78, tr: 0.3, d: 2.6, tilt: 8, hdg: 0, dy: 80 } },
  { f: 865, c: { lat: AOI.lat - 1.2, lon: AOI.lon, tr: 1, d: 0.62, tilt: 26, hdg: 0, dy: 40 } },
  { f: 1040, c: { lat: AOI.lat - 1.2, lon: AOI.lon + 0.6, tr: 1, d: 0.52, tilt: 34, hdg: 10, dy: 40 } },
  // Event: hop across Asia to the Aleutians
  { f: 1075, c: { lat: 46, lon: 120, tr: 0.4, d: 2.8, tilt: 6, hdg: 0, dy: 60 } },
  { f: 1110, c: { lat: QUAKE.lat - 1.5, lon: QUAKE.lon, tr: 1, d: 0.95, tilt: 36, hdg: -12, dy: 30 } },
  { f: 1203, c: { lat: QUAKE.lat - 1.2, lon: QUAKE.lon + 0.6, tr: 1, d: 0.84, tilt: 40, hdg: -2, dy: 30 } },
  // Sensors: across the Pacific to busy North American airspace
  { f: 1224, c: { lat: 50, lon: -150, tr: 0.4, d: 2.4, tilt: 6, hdg: 0, dy: 60 } },
  { f: 1246, c: { lat: 37, lon: -95, tr: 1, d: 1.15, tilt: 34, hdg: 0, dy: 40 } },
  { f: 1325, c: { lat: 38, lon: -91, tr: 1, d: 1.05, tilt: 36, hdg: 4, dy: 40 } },
  // CTA: the whole planet again
  { f: 1385, c: { lat: 22, lon: -52, tr: 0, d: 8.4, tilt: 0, hdg: 0, dy: 330 } },
  { f: 1440, c: { lat: 22, lon: -64, tr: 0, d: 8.2, tilt: 0, hdg: 0, dy: 330 } },
];

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const angLerp = (a: number, b: number, t: number) => {
  let d = ((b - a + 540) % 360) - 180;
  return a + d * t;
};
const slerpLL = (a: Cam, b: Cam, t: number) => {
  const va = new THREE.Vector3(...llToV(a.lat, a.lon));
  const vb = new THREE.Vector3(...llToV(b.lat, b.lon));
  const ang = va.angleTo(vb);
  if (ang < 1e-6) return { lat: a.lat, lon: a.lon };
  const s = Math.sin(ang);
  const v = va.multiplyScalar(Math.sin((1 - t) * ang) / s).add(vb.multiplyScalar(Math.sin(t * ang) / s));
  const ll = vToLL([v.x, v.y, v.z]);
  return { lat: ll.lat, lon: ll.lon };
};

export const camAt = (f: number): Cam => {
  const at = (k: Key) => (typeof k.c === "function" ? k.c(f) : k.c);
  if (f <= KEYS[0].f) return at(KEYS[0]);
  for (let i = 0; i < KEYS.length - 1; i++) {
    const a = KEYS[i],
      b = KEYS[i + 1];
    if (f <= b.f) {
      const t = ease((f - a.f) / (b.f - a.f));
      const ca = at(a),
        cb = at(b);
      return {
        ...slerpLL(ca, cb, t),
        tr: lerp(ca.tr, cb.tr, t),
        d: Math.exp(lerp(Math.log(ca.d), Math.log(cb.d), t)),
        tilt: lerp(ca.tilt, cb.tilt, t),
        hdg: angLerp(ca.hdg, cb.hdg, t),
        dy: lerp(ca.dy, cb.dy, t),
      };
    }
  }
  return at(KEYS[KEYS.length - 1]);
};

export type Pose = { pos: THREE.Vector3; target: THREE.Vector3; up: THREE.Vector3; dy: number };
export const poseAt = (f: number): Pose => {
  const c = camAt(f);
  const p = (c.lat * Math.PI) / 180,
    l = (c.lon * Math.PI) / 180,
    h = (c.hdg * Math.PI) / 180,
    t = (c.tilt * Math.PI) / 180;
  const U = new THREE.Vector3(...llToV(c.lat, c.lon));
  const N = new THREE.Vector3(-Math.sin(p) * Math.cos(l), Math.cos(p), Math.sin(p) * Math.sin(l));
  const E = new THREE.Vector3(-Math.sin(l), 0, -Math.cos(l));
  const F = N.clone().multiplyScalar(Math.cos(h)).add(E.multiplyScalar(Math.sin(h)));
  const target = U.clone().multiplyScalar(c.tr);
  const pos = target
    .clone()
    .add(U.clone().multiplyScalar(c.d * Math.cos(t)))
    .add(F.clone().multiplyScalar(-c.d * Math.sin(t)));
  const up = U.clone().multiplyScalar(Math.sin(t)).add(F.clone().multiplyScalar(Math.cos(t))).normalize();
  return { pos, target, up, dy: c.dy };
};

export const applyPose = (cam: THREE.PerspectiveCamera, f: number) => {
  const { pos, target, up, dy } = poseAt(f);
  cam.fov = FOV;
  cam.aspect = W / H;
  cam.near = 0.01;
  cam.far = 400;
  cam.position.copy(pos);
  cam.up.copy(up);
  cam.lookAt(target);
  cam.setViewOffset(W, H, 0, -dy, W, H);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
};

let projCam: THREE.PerspectiveCamera | null = null;
let projF = -1;
export const cameraFor = (f: number) => {
  if (!projCam) projCam = new THREE.PerspectiveCamera(FOV, W / H, 0.01, 400);
  if (projF !== f) {
    applyPose(projCam, f);
    projF = f;
  }
  return projCam;
};

// Screen position of a world point, and whether Earth hides it.
export const project = (f: number, v: V3) => {
  const cam = cameraFor(f);
  const p = new THREE.Vector3(...v);
  const ndc = p.clone().project(cam);
  const x = ((ndc.x + 1) / 2) * W;
  const y = ((1 - ndc.y) / 2) * H;
  // occlusion: does the segment camera->point cross the unit sphere first?
  const o = cam.position;
  const dir = p.clone().sub(o);
  const len = dir.length();
  dir.divideScalar(len);
  const b = o.dot(dir);
  const c = o.lengthSq() - 0.998 * 0.998;
  const disc = b * b - c;
  let hidden = false;
  if (disc > 0) {
    const t1 = -b - Math.sqrt(disc);
    if (t1 > 0 && t1 < len - 1e-4) hidden = true;
  }
  return { x, y, hidden, behind: ndc.z > 1 };
};

export const cameraReadout = (f: number) => {
  const cam = cameraFor(f);
  const ll = vToLL([cam.position.x, cam.position.y, cam.position.z]);
  return { lat: ll.lat, lon: ll.lon, altKm: (ll.r - 1) * RE, date: simDate(f) };
};

// Surface point under a screen pixel (null if the ray misses Earth).
export const pick = (f: number, x: number, y: number): V3 | null => {
  const cam = cameraFor(f);
  const ndc = new THREE.Vector3((x / W) * 2 - 1, 1 - (y / H) * 2, 0.5);
  const p = ndc.unproject(cam);
  const o = cam.position.clone();
  const dir = p.sub(o).normalize();
  const b = o.dot(dir);
  const c = o.lengthSq() - 1;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  const hit = o.add(dir.multiplyScalar(t));
  return [hit.x, hit.y, hit.z];
};
