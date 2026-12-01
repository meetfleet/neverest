import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { useThree } from "@react-three/fiber";
import { ThreeCanvas } from "@remotion/three";
import { cancelRender, continueRender, delayRender, interpolate, staticFile, useCurrentFrame } from "remotion";
import { gstime } from "satellite.js";
import LAND from "./data/land.json";
import BORDERS from "./data/borders.json";
import CITIES from "./data/cities.json";
import STARS from "./data/stars.json";
import QUAKES from "./data/quakes.json";
import PASSES from "./data/passes.json";
import SATS from "./data/sats.json";
import { applyPose, AOI, QUAKE } from "./camera";
import {
  flightPositions,
  flights,
  issAt,
  issTrack,
  llToV,
  recFor,
  RE,
  satCats,
  satCount,
  satPositions,
  SC,
  simDate,
  subPoint,
  sunDir,
  T0,
  type V3,
} from "./sim";
import { C, clamp, H, W } from "./theme";

/* --------------------------------- timing --------------------------------- */

const ramp = (f: number, pts: number[], vals: number[]) => interpolate(f, pts, vals, clamp);
// When each ingest row lands (frames); the layer switches on with it.
export const INGEST_AT = { sats: SC.ingest[0] + 52, flights: SC.ingest[0] + 76, quakes: SC.ingest[0] + 100 };
const layerSats = (f: number) =>
  ramp(f, [INGEST_AT.sats, INGEST_AT.sats + 30, 600, 640, 800, 840, 1215, 1245, 1330, 1380], [0, 1, 1, 0.5, 0.5, 0.18, 0.18, 0.35, 0.35, 0.75]);
const layerFlights = (f: number) => ramp(f, [INGEST_AT.flights, INGEST_AT.flights + 30, 1330, 1390], [0, 1, 1, 0.55]);
const layerQuakes = (f: number) => ramp(f, [INGEST_AT.quakes, INGEST_AT.quakes + 30, 1080, 1100, 1215, 1240], [0, 1, 1, 0, 0, 1]);
export const LOCK_F = 612; // ISS click
export const RECON = { start: SC.recon[0] + 95, slot: 22 };
export const EVENT_REPLAY: [number, number] = [SC.event[0] + 70, SC.event[0] + 170];

/* --------------------------------- shaders -------------------------------- */

const SCALE = H / (2 * Math.tan((34 / 2) * (Math.PI / 180)));

const pointVert = /* glsl */ `
  uniform float uScale; uniform float uSize; uniform float uMin; uniform float uMax; uniform vec3 uSun; uniform float uAtten;
  attribute float aSize; attribute vec3 aColor;
  varying vec3 vColor; varying float vLight; varying float vSize;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float s = uAtten > 0.5 ? uSize * aSize * uScale / max(0.0001, -mv.z) : uSize * aSize;
    vSize = clamp(s, uMin, uMax);
    gl_PointSize = vSize;
    vLight = dot(normalize(position), uSun);
    vColor = aColor;
  }`;

const landFrag = /* glsl */ `
  uniform vec3 uDay; uniform vec3 uNight; uniform float uOpacity;
  varying vec3 vColor; varying float vLight; varying float vSize;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float edge = 1.0 - smoothstep(1.0 - 2.0 / vSize, 1.0, r);
    float day = smoothstep(-0.08, 0.28, vLight);
    vec3 col = mix(uNight, uDay, day);
    gl_FragColor = vec4(col, edge * uOpacity);
  }`;

const cityFrag = /* glsl */ `
  uniform float uOpacity; uniform vec3 uColor;
  varying vec3 vColor; varying float vLight; varying float vSize;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float glow = pow(max(0.0, 1.0 - r), 2.2);
    float night = 1.0 - smoothstep(-0.12, 0.06, vLight);
    gl_FragColor = vec4(uColor * glow * night * uOpacity, 1.0);
  }`;

const satFrag = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor; varying float vLight; varying float vSize;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = pow(max(0.0, 1.0 - r), 1.6);
    gl_FragColor = vec4(vColor * a * uOpacity, 1.0);
  }`;

const starFrag = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor; varying float vLight; varying float vSize;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = pow(max(0.0, 1.0 - r), 2.0);
    gl_FragColor = vec4(vColor * a * uOpacity, 1.0);
  }`;

const lineVert = /* glsl */ `
  uniform vec3 uSun; attribute float aT; varying float vT; varying float vLight;
  void main() {
    vT = aT;
    vLight = dot(normalize(position), uSun);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const borderFrag = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity; varying float vT; varying float vLight;
  void main() {
    float day = smoothstep(-0.1, 0.3, vLight);
    gl_FragColor = vec4(uColor * mix(0.5, 1.0, day) * uOpacity, 1.0);
  }`;
const streakFrag = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity; varying float vT; varying float vLight;
  void main() { gl_FragColor = vec4(uColor * pow(vT, 1.6) * uOpacity, 1.0); }`;

const earthVert = /* glsl */ `
  varying vec3 vN; varying vec3 vView;
  void main() {
    vN = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vView = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
const earthFrag = /* glsl */ `
  uniform vec3 uSun; varying vec3 vN; varying vec3 vView;
  void main() {
    float l = dot(vN, uSun);
    float day = smoothstep(-0.1, 0.35, l);
    vec3 col = mix(vec3(0.014, 0.014, 0.018), vec3(0.052, 0.054, 0.064), day);
    float rim = pow(1.0 - max(0.0, dot(vN, vView)), 4.0);
    col += mix(vec3(0.30, 0.06, 0.09), vec3(0.40, 0.44, 0.52), day) * rim * 0.22;
    gl_FragColor = vec4(col, 1.0);
  }`;
// Thin limb glow: brightness from how close the view ray passes to the surface.
const ATMO_R = 1.028;
const atmoFrag = /* glsl */ `
  uniform vec3 uSun; uniform float uOpacity; varying vec3 vN; varying vec3 vView;
  varying vec3 vWorld;
  void main() {
    vec3 dir = normalize(vWorld - cameraPosition);
    float tca = dot(-cameraPosition, dir);
    vec3 closest = cameraPosition + dir * tca;
    float h = length(closest);
    float g = 1.0 - smoothstep(1.0, ${ATMO_R.toFixed(3)}, h);
    g = pow(g, 2.2);
    float day = smoothstep(-0.25, 0.35, dot(normalize(closest), uSun));
    vec3 col = mix(vec3(0.90, 0.22, 0.31), vec3(0.74, 0.80, 0.92), day);
    gl_FragColor = vec4(col * g * mix(0.42, 0.95, day) * uOpacity, 1.0);
  }`;
const atmoVert = /* glsl */ `
  varying vec3 vN; varying vec3 vView; varying vec3 vWorld;
  void main() {
    vN = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vView = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const mkPoints = (
  positions: Float32Array,
  frag: string,
  opts: { size: number; min: number; max: number; sizes?: Float32Array; colors?: Float32Array; additive?: boolean },
) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const n = positions.length / 3;
  g.setAttribute("aSize", new THREE.BufferAttribute(opts.sizes ?? new Float32Array(n).fill(1), 1));
  g.setAttribute("aColor", new THREE.BufferAttribute(opts.colors ?? new Float32Array(n * 3).fill(1), 3));
  const m = new THREE.ShaderMaterial({
    vertexShader: pointVert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uScale: { value: SCALE },
      uAtten: { value: 1 },
      uSize: { value: opts.size },
      uMin: { value: opts.min },
      uMax: { value: opts.max },
      uSun: { value: new THREE.Vector3(1, 0, 0) },
      uOpacity: { value: 1 },
      uDay: { value: new THREE.Color("#c4c4ce") },
      uNight: { value: new THREE.Color("#4a4a53") },
      uColor: { value: new THREE.Color("#ffc7a6") },
    },
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
};

const mkLines = (positions: Float32Array, ts: Float32Array, frag: string, color: string) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("aT", new THREE.BufferAttribute(ts, 1));
  const m = new THREE.ShaderMaterial({
    vertexShader: lineVert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 1 }, uSun: { value: new THREE.Vector3(1, 0, 0) } },
  });
  const l = new THREE.LineSegments(g, m);
  l.frustumCulled = false;
  return l;
};

/* ------------------------------ static layers ----------------------------- */

const buildStatic = () => {
  // land dots
  const land = LAND as number[];
  const lp = new Float32Array((land.length / 2) * 3);
  for (let i = 0; i < land.length / 2; i++) lp.set(llToV(land[i * 2], land[i * 2 + 1], 1.0008), i * 3);
  const landPts = mkPoints(lp, landFrag, { size: 0.0021, min: 1.15, max: 5.2 });

  // borders and coasts
  const segs: number[] = [];
  for (const line of BORDERS as number[][]) {
    for (let i = 0; i + 3 < line.length; i += 2) {
      segs.push(...llToV(line[i + 1], line[i], 1.0012), ...llToV(line[i + 3], line[i + 2], 1.0012));
    }
  }
  const bp = new Float32Array(segs);
  const borders = mkLines(bp, new Float32Array(bp.length / 3).fill(1), borderFrag, "#ffffff");

  // graticule every 15 degrees
  const gs: number[] = [];
  for (let lat = -75; lat <= 75; lat += 15)
    for (let lon = -180; lon < 180; lon += 2) gs.push(...llToV(lat, lon, 1.001), ...llToV(lat, lon + 2, 1.001));
  for (let lon = -180; lon < 180; lon += 15)
    for (let lat = -80; lat < 80; lat += 2) gs.push(...llToV(lat, lon, 1.001), ...llToV(lat + 2, lon, 1.001));
  const gp = new Float32Array(gs);
  const grat = mkLines(gp, new Float32Array(gp.length / 3).fill(1), borderFrag, "#ffffff");

  // city lights, sized by population class
  const cities = CITIES as number[];
  const n = cities.length / 3;
  const cp = new Float32Array(n * 3);
  const cs = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    cp.set(llToV(cities[i * 3], cities[i * 3 + 1], 1.0016), i * 3);
    cs[i] = 0.55 + Math.pow((cities[i * 3 + 2] - 4) / 10, 1.4) * 2.4;
  }
  const cityPts = mkPoints(cp, cityFrag, { size: 0.0062, min: 1.6, max: 26, sizes: cs, additive: true });

  // stars: J2000 RA/Dec turned into the Earth-fixed frame at T0
  const stars = STARS as number[];
  const sn = stars.length / 3;
  const sp = new Float32Array(sn * 3);
  const ss = new Float32Array(sn);
  const sc = new Float32Array(sn * 3);
  const g0 = gstime(T0);
  for (let i = 0; i < sn; i++) {
    const ra = (stars[i * 3] * Math.PI) / 180 - g0;
    const de = (stars[i * 3 + 1] * Math.PI) / 180;
    const R = 160;
    sp.set([R * Math.cos(de) * Math.cos(ra), R * Math.sin(de), -R * Math.cos(de) * Math.sin(ra)], i * 3);
    const mag = stars[i * 3 + 2];
    ss[i] = Math.max(0.35, (6.4 - mag) * 0.7);
    const b = Math.min(1, Math.max(0.16, (6.6 - mag) / 5.2));
    sc.set([b, b, b * 1.04], i * 3);
  }
  const starPts = mkPoints(sp, starFrag, { size: 1, min: 1.2, max: 5.5, sizes: ss, colors: sc, additive: true });
  (starPts.material as THREE.ShaderMaterial).uniforms.uAtten.value = 0; // fixed pixel sizes
  return { landPts, borders, grat, cityPts, starPts };
};

/* ---------------------------- satellites + air ---------------------------- */

// categories: 0 other, 1 starlink, 2 gnss, 3 geo, 4 station, 5 imaging
const CAT_COLOR: V3[] = [
  [0.78, 0.78, 0.84],
  [0.74, 0.74, 0.8],
  [0.96, 0.96, 1.0],
  [1.0, 0.3, 0.38],
  [1, 1, 1],
  [1, 0.42, 0.5],
];
const CAT_SIZE = [1.0, 0.8, 1.3, 2.3, 2.2, 1.7];

const buildDynamic = () => {
  const sp = new Float32Array(satCount * 3);
  const sc = new Float32Array(satCount * 3);
  const ss = new Float32Array(satCount);
  for (let i = 0; i < satCount; i++) {
    sc.set(CAT_COLOR[satCats[i]], i * 3);
    ss[i] = CAT_SIZE[satCats[i]];
  }
  const sats = mkPoints(sp, satFrag, { size: 2.3, min: 1, max: 6, sizes: ss, colors: sc, additive: true });
  (sats.material as THREE.ShaderMaterial).uniforms.uAtten.value = 0;

  const n = flights.length;
  const fp = new Float32Array(n * 6);
  const ft = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    ft[i * 2] = 0;
    ft[i * 2 + 1] = 1;
  }
  const streaks = mkLines(fp, ft, streakFrag, C.warm);
  const heads = mkPoints(new Float32Array(n * 3), satFrag, {
    size: 2.4,
    min: 1,
    max: 3.6,
    colors: new Float32Array(n * 3).map((_, k) => [1, 0.88, 0.78][k % 3]),
    additive: true,
  });
  (heads.material as THREE.ShaderMaterial).uniforms.uAtten.value = 0;
  return { sats, streaks, heads };
};

// The geostationary belt: 35,786 km up, in the equatorial plane.
export const GEO_R = 42164 / RE;
const buildBelt = () => {
  const pts: number[] = [];
  for (let i = 0; i <= 512; i++) {
    const a = (i / 512) * Math.PI * 2;
    pts.push(GEO_R * Math.cos(a), 0, GEO_R * Math.sin(a));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts), 3));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: C.accent, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  l.frustumCulled = false;
  return l;
};
export const beltVis = (f: number) => ramp(f, [INGEST_AT.sats + 10, INGEST_AT.sats + 50, 500, 530, 1380, 1420], [0, 1, 1, 0, 0, 0.6]);

/* ---------------------------------- quakes -------------------------------- */

type Quake = [number, number, number, number, number, string, string, number];
const Q = QUAKES as unknown as { main: Quake; quakes: Quake[] };
const tangentBasis = (lat: number, lon: number, r = 1.002) => {
  const U = new THREE.Vector3(...llToV(lat, lon)).normalize();
  const m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), U.clone().multiplyScalar(-1), new THREE.Vector3(0, 1, 0));
  const q = new THREE.Quaternion().setFromRotationMatrix(m);
  return { pos: U.multiplyScalar(r), q };
};

const ringMat = (color: string) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv; void main(){ gl_FragColor = vec4(uColor * uOpacity, 1.0); }`,
  });

const QuakeRing: React.FC<{ q: Quake; f: number; layer: number; phase: number }> = ({ q, f, layer, phase }) => {
  const { pos, q: rot } = useMemo(() => tangentBasis(q[1], q[0]), [q]);
  const mat = useMemo(() => ringMat(C.accent), []);
  const period = 70;
  const t = (((f + phase) % period) + period) % period / period;
  const rKm = (60 + (q[3] - 4) * 120) * (0.15 + t);
  mat.uniforms.uOpacity.value = (1 - t) * 0.9 * layer;
  const s = rKm / RE;
  return (
    <mesh position={pos} quaternion={rot} scale={[s, s, s]} material={mat} renderOrder={5}>
      <ringGeometry args={[0.92, 1, 64]} />
    </mesh>
  );
};

/* ----------------------------------- ISS ---------------------------------- */

let issPromise: Promise<THREE.Group> | null = null;
export const loadIss = () => {
  if (!issPromise) {
    const draco = new DRACOLoader();
    draco.setDecoderPath(staticFile("draco/"));
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    issPromise = loader.loadAsync(staticFile("models/iss.glb")).then((g) => g.scene);
  }
  return issPromise;
};
// Loads the station, then forces one more GL frame before the frame is
// captured (the canvas only repaints on frame changes).
export const useIssModel = () => {
  const [model, setModel] = useState<THREE.Group | null>(null);
  const [handle] = useState(() => delayRender("Loading ISS model"));
  const advance = useThree((st) => st.advance);
  useEffect(() => {
    loadIss()
      .then((m) => setModel(m))
      .catch((e) => cancelRender(e));
  }, []);
  useEffect(() => {
    if (!model) return;
    advance(performance.now());
    requestAnimationFrame(() => continueRender(handle));
  }, [model, advance, handle]);
  return model;
};

// Metal panels read black without an environment map; keep them satin.
export const satinize = (root: THREE.Object3D) => {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      const sm = m as THREE.MeshStandardMaterial;
      if (sm.isMeshStandardMaterial) {
        sm.metalness = Math.min(sm.metalness, 0.25);
        sm.roughness = Math.max(sm.roughness, 0.5);
      }
    });
  });
  return root;
};

const ISS_EXAG = 1800; // the station drawn 1300x life size so it reads from 2,000 km

const IssObject: React.FC<{ f: number; sun: THREE.Vector3; vis: number; trackVis: number }> = ({ f, sun, vis, trackVis }) => {
  const model = useIssModel();
  const clone = useMemo(() => (model ? satinize(model.clone(true)) : null), [model]);
  const s = issAt(f);
  const n = issAt(f + 1);
  const p = new THREE.Vector3(...s.v);
  const up = p.clone().normalize();
  const fwd = new THREE.Vector3(...n.v).sub(p).normalize();
  fwd.sub(up.clone().multiplyScalar(fwd.dot(up))).normalize();
  const port = up.clone().cross(fwd).normalize();
  const basis = new THREE.Matrix4().makeBasis(port, up, fwd);
  const quat = new THREE.Quaternion().setFromRotationMatrix(basis);
  const scale = (ISS_EXAG / (RE * 1000)) * Math.max(0.001, vis);

  const track = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(C.accent) }, uOpacity: { value: 1 } },
      vertexShader: `attribute float aT; varying float vT; void main(){ vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying float vT;
        void main(){ float a = vT < 0.5 ? mix(0.05, 0.6, vT * 2.0) : mix(1.0, 0.0, (vT - 0.5) * 2.0); gl_FragColor = vec4(uColor * a * uOpacity, 1.0); }`,
    });
    const l = new THREE.Line(g, m);
    l.frustumCulled = false;
    return l;
  }, []);
  const pts = issTrack(f);
  const arr = new Float32Array(pts.length * 3);
  const ts = new Float32Array(pts.length);
  pts.forEach((v, i) => {
    arr.set(v, i * 3);
    ts[i] = i / (pts.length - 1);
  });
  // draw the line in from "now" outward when the lock lands
  const grow = interpolate(f, [LOCK_F, LOCK_F + 40], [0, 1], clamp);
  const mid = Math.floor(pts.length / 2);
  const half = Math.floor(mid * grow);
  track.geometry.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  track.geometry.setAttribute("aT", new THREE.BufferAttribute(ts, 1));
  track.geometry.setDrawRange(mid - half, half * 2 + 1);
  (track.material as THREE.ShaderMaterial).uniforms.uOpacity.value = trackVis;

  return (
    <>
      <primitive object={track} />
      {clone && vis > 0.001 ? (
        <group position={p} quaternion={quat} scale={[scale, scale, scale]}>
          <primitive object={clone} />
        </group>
      ) : null}
      <directionalLight position={sun.clone().multiplyScalar(10)} intensity={3.4 * vis} color="#fff6ee" />
      <hemisphereLight args={["#e2e6f0", "#3a1c22", 1.25 * vis]} />
    </>
  );
};

/* ---------------------------------- recon --------------------------------- */

type Pass = (typeof PASSES.passes)[number];
export const RECON_PASSES: Pass[] = (() => {
  const want = ["ALOS-4", "COSMO-SKYMED 2", "SENTINEL-1C", "LEGION 6", "PLEIADES 1A", "WORLDVIEW-3", "PLEIADES NEO 3"];
  return want.map((w) => PASSES.passes.find((p) => p.name.startsWith(w))!).filter(Boolean);
})();
const TLE_BY_ID = new Map((SATS as [number, string, string][]).map((s) => [parseInt(s[1].slice(2, 7), 10), s]));

const circleOnSphere = (lat: number, lon: number, km: number, steps = 128, r = 1.0025) => {
  const c = new THREE.Vector3(...llToV(lat, lon)).normalize();
  const N = new THREE.Vector3(0, 1, 0).sub(c.clone().multiplyScalar(c.y)).normalize();
  const E = N.clone().cross(c).normalize();
  const a = km / RE;
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const th = (i / steps) * Math.PI * 2;
    const dir = N.clone().multiplyScalar(Math.cos(th)).add(E.clone().multiplyScalar(Math.sin(th)));
    const v = c.clone().multiplyScalar(Math.cos(a)).add(dir.multiplyScalar(Math.sin(a))).multiplyScalar(r);
    out.push(v.x, v.y, v.z);
  }
  return new Float32Array(out);
};

const lineMat = (color: string) =>
  new THREE.LineBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });

const Recon: React.FC<{ f: number; vis: number }> = ({ f, vis }) => {
  const built = useMemo(() => {
    const rings = [150, 300, 500].map((km) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(circleOnSphere(AOI.lat, AOI.lon, km), 3));
      return new THREE.Line(g, lineMat(C.accent));
    });
    const passes = RECON_PASSES.map((p) => {
      const [, l1, l2] = TLE_BY_ID.get(p.norad)!;
      const rec = recFor(l1, l2);
      const tca = Date.parse(p.time);
      const pts: THREE.Vector3[] = [];
      for (let s = -330; s <= 330; s += 6) {
        const sp = subPoint(rec, new Date(tca + s * 1000))!;
        pts.push(new THREE.Vector3(...llToV(sp.lat, sp.lon, 1.003)));
      }
      // field of regard corridor: +-(alt * tan 30deg) either side of the track
      const half = (p.altKm * Math.tan((30 * Math.PI) / 180)) / RE;
      const strip: number[] = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i].clone().normalize();
        const b = pts[i + 1].clone().normalize();
        const side = a.clone().cross(b.clone().sub(a)).normalize();
        const bSide = b.clone().cross(b.clone().sub(a)).normalize();
        const l0 = a.clone().add(side.clone().multiplyScalar(half)).normalize().multiplyScalar(1.0022);
        const r0 = a.clone().add(side.clone().multiplyScalar(-half)).normalize().multiplyScalar(1.0022);
        const l1v = b.clone().add(bSide.clone().multiplyScalar(half)).normalize().multiplyScalar(1.0022);
        const r1 = b.clone().add(bSide.clone().multiplyScalar(-half)).normalize().multiplyScalar(1.0022);
        strip.push(...l0.toArray(), ...r0.toArray(), ...l1v.toArray(), ...r0.toArray(), ...r1.toArray(), ...l1v.toArray());
      }
      const lg = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(lg, lineMat(p.sar ? "#ff8b99" : C.accent));
      const cg = new THREE.BufferGeometry();
      cg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(strip), 3));
      const corridor = new THREE.Mesh(
        cg,
        new THREE.MeshBasicMaterial({
          color: C.accent,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        }),
      );
      [line, corridor].forEach((o) => (o.frustumCulled = false));
      return { line, corridor, pts };
    });
    return { rings, passes };
  }, []);

  built.rings.forEach((r, i) => {
    const m = r.material as THREE.LineBasicMaterial;
    m.opacity = vis * [0.85, 0.5, 0.3][i];
  });
  const local = f - RECON.start;
  return (
    <>
      {built.rings.map((r, i) => (
        <primitive key={`r${i}`} object={r} />
      ))}
      {built.passes.map((p, i) => {
        const t0 = i * RECON.slot;
        const prog = interpolate(local, [t0, t0 + RECON.slot * 1.6], [0, 1], clamp);
        const active = interpolate(local, [t0, t0 + 6, t0 + RECON.slot * 1.6, t0 + RECON.slot * 2.4], [0, 1, 1, 0.3], clamp);
        const cnt = Math.max(2, Math.floor(p.pts.length * prog));
        p.line.geometry.setDrawRange(0, cnt);
        (p.line.material as THREE.LineBasicMaterial).opacity = vis * active;
        p.corridor.geometry.setDrawRange(0, Math.max(0, (cnt - 1) * 6));
        (p.corridor.material as THREE.MeshBasicMaterial).opacity = vis * active * 0.035;
        const head = p.pts[Math.min(p.pts.length - 1, cnt - 1)];
        const headOn = prog > 0 && prog < 1 ? vis : 0;
        return (
          <React.Fragment key={`p${i}`}>
            <primitive object={p.corridor} />
            <primitive object={p.line} />
            <mesh position={head.clone().multiplyScalar(1.001)} visible={headOn > 0.01}>
              <sphereGeometry args={[0.0011, 12, 12]} />
              <meshBasicMaterial color="#ffffff" transparent opacity={headOn} depthWrite={false} />
            </mesh>
            <mesh position={head.clone().multiplyScalar(1.001)} visible={headOn > 0.01}>
              <sphereGeometry args={[0.0034, 16, 16]} />
              <meshBasicMaterial color={C.accent} transparent opacity={headOn * 0.35} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
          </React.Fragment>
        );
      })}
    </>
  );
};

/* ---------------------------------- event --------------------------------- */

export const SEQ = Q.quakes.filter(
  (q) =>
    q[4] >= Q.main[4] &&
    new THREE.Vector3(...llToV(q[1], q[0])).angleTo(new THREE.Vector3(...llToV(Q.main[1], Q.main[0]))) * RE < 400,
);
export const SEQ_SPAN_MS = Math.max(...SEQ.map((q) => q[4])) - Q.main[4];
export const eventClock = (f: number) => interpolate(f, EVENT_REPLAY, [0, 1], clamp);

const EventLayer: React.FC<{ f: number; vis: number }> = ({ f, vis }) => {
  const { pos, q } = useMemo(() => tangentBasis(QUAKE.lat, QUAKE.lon, 1.0026), []);
  const mats = useMemo(() => [0, 1, 2, 3].map(() => ringMat(C.accent)), []);
  const dotMat = useMemo(() => ringMat("#ffffff"), []);
  const local = f - EVENT_REPLAY[0];
  const clock = eventClock(f) * SEQ_SPAN_MS;
  return (
    <>
      {mats.map((m, i) => {
        const t = (((local - i * 18) % 72) + 72) % 72 / 72;
        const on = local >= i * 18 ? 1 : 0;
        const s = ((80 + t * 900) / RE) * 1;
        m.uniforms.uOpacity.value = (1 - t) * vis * on * 0.95;
        return (
          <mesh key={i} position={pos} quaternion={q} scale={[s, s, s]} material={m} renderOrder={6}>
            <ringGeometry args={[0.965, 1, 96]} />
          </mesh>
        );
      })}
      <mesh position={pos} quaternion={q} scale={[30 / RE, 30 / RE, 30 / RE]} material={dotMat}>
        <circleGeometry args={[1, 32]} />
      </mesh>
      {SEQ.map((e) => {
        const dt = e[4] - Q.main[4];
        if (dt > clock || dt === 0) return null;
        const age = (clock - dt) / (SEQ_SPAN_MS * 0.05);
        return <SeqDot key={e[6]} e={e} age={age} vis={vis} />;
      })}
    </>
  );
};

const SeqDot: React.FC<{ e: Quake; age: number; vis: number }> = ({ e, age, vis }) => {
  const { pos, q } = useMemo(() => tangentBasis(e[1], e[0], 1.0024), [e]);
  const mat = useMemo(() => ringMat(C.accent), []);
  const flash = useMemo(() => ringMat("#ffffff"), []);
  const r = (6 + (e[3] - 2.5) * 9) / RE;
  mat.uniforms.uOpacity.value = vis * 0.85;
  const ft = Math.min(1, age);
  flash.uniforms.uOpacity.value = vis * (1 - ft) * 0.9;
  const fr = r * (1 + ft * 5);
  return (
    <>
      <mesh position={pos} quaternion={q} scale={[r, r, r]} material={mat}>
        <circleGeometry args={[1, 20]} />
      </mesh>
      <mesh position={pos} quaternion={q} scale={[fr, fr, fr]} material={flash}>
        <ringGeometry args={[0.85, 1, 32]} />
      </mesh>
    </>
  );
};

/* ---------------------------------- scene --------------------------------- */

const CameraRig: React.FC<{ f: number }> = ({ f }) => {
  const { camera } = useThree();
  applyPose(camera as THREE.PerspectiveCamera, f);
  return null;
};

const RECENT_QUAKES = Q.quakes.filter((q) => q[3] >= 4.6 && q[6] !== Q.main[6]);

const World: React.FC = () => {
  const f = useCurrentFrame();
  const st = useMemo(buildStatic, []);
  const dyn = useMemo(buildDynamic, []);
  const belt = useMemo(buildBelt, []);
  const bv = beltVis(f);
  (belt.material as THREE.LineBasicMaterial).opacity = bv * 0.55;
  belt.visible = bv > 0.001;
  const sun = new THREE.Vector3(...sunDir(simDate(f)));

  const earthMat = useMemo(
    () =>
      new THREE.ShaderMaterial({ vertexShader: earthVert, fragmentShader: earthFrag, uniforms: { uSun: { value: sun.clone() } } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const atmoMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: atmoVert,
        fragmentShader: atmoFrag,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uSun: { value: sun.clone() }, uOpacity: { value: 1 } },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  earthMat.uniforms.uSun.value.copy(sun);
  atmoMat.uniforms.uSun.value.copy(sun);
  for (const o of [st.landPts, st.cityPts, st.borders, st.grat]) (o.material as THREE.ShaderMaterial).uniforms.uSun.value.copy(sun);

  // reveal of the planet in the opening
  const reveal = interpolate(f, [0, 50], [0, 1], { ...clamp, easing: (t) => t * t * (3 - 2 * t) });
  (st.landPts.material as THREE.ShaderMaterial).uniforms.uOpacity.value = reveal;
  (st.cityPts.material as THREE.ShaderMaterial).uniforms.uOpacity.value = interpolate(f, [20, 80], [0, 1], clamp);
  (st.borders.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.16 * reveal;
  (st.grat.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.045 * reveal;
  (st.starPts.material as THREE.ShaderMaterial).uniforms.uOpacity.value = interpolate(f, [0, 40], [0, 0.9], clamp);
  atmoMat.uniforms.uOpacity.value = reveal;

  // satellites
  const satVis = layerSats(f);
  if (satVis > 0.001) {
    const sp = satPositions(f);
    const attr = dyn.sats.geometry.getAttribute("position") as THREE.BufferAttribute;
    (attr.array as Float32Array).set(sp);
    attr.needsUpdate = true;
  }
  (dyn.sats.material as THREE.ShaderMaterial).uniforms.uOpacity.value = satVis;
  dyn.sats.visible = satVis > 0.001;

  // aircraft
  const flVis = layerFlights(f);
  if (flVis > 0.001) {
    const { head, tail } = flightPositions(f);
    const pa = dyn.streaks.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = pa.array as Float32Array;
    for (let i = 0; i < flights.length; i++) {
      arr[i * 6] = tail[i * 3];
      arr[i * 6 + 1] = tail[i * 3 + 1];
      arr[i * 6 + 2] = tail[i * 3 + 2];
      arr[i * 6 + 3] = head[i * 3];
      arr[i * 6 + 4] = head[i * 3 + 1];
      arr[i * 6 + 5] = head[i * 3 + 2];
    }
    pa.needsUpdate = true;
    const ha = dyn.heads.geometry.getAttribute("position") as THREE.BufferAttribute;
    (ha.array as Float32Array).set(head);
    ha.needsUpdate = true;
  }
  (dyn.streaks.material as THREE.ShaderMaterial).uniforms.uOpacity.value = flVis * 0.85;
  (dyn.heads.material as THREE.ShaderMaterial).uniforms.uOpacity.value = flVis;
  dyn.streaks.visible = dyn.heads.visible = flVis > 0.001;

  const qVis = layerQuakes(f);
  const issVis = interpolate(f, [LOCK_F + 10, LOCK_F + 50, 800, 830], [0, 1, 1, 0], clamp);
  const trackVis = interpolate(f, [LOCK_F, LOCK_F + 10, 800, 830], [0, 1, 1, 0], clamp);
  const reconVis = interpolate(f, [SC.recon[0] + 70, SC.recon[0] + 95, SC.recon[1] - 25, SC.recon[1]], [0, 1, 1, 0], clamp);
  const eventVis = interpolate(f, [SC.event[0] + 60, SC.event[0] + 75, SC.event[1] - 15, SC.event[1] + 5], [0, 1, 1, 0], clamp);

  return (
    <>
      <color attach="background" args={[C.bg]} />
      <CameraRig f={f} />
      <primitive object={st.starPts} />
      <mesh material={earthMat} renderOrder={0}>
        <sphereGeometry args={[0.998, 160, 160]} />
      </mesh>
      <mesh material={atmoMat} scale={[ATMO_R, ATMO_R, ATMO_R]} renderOrder={1}>
        <sphereGeometry args={[1, 96, 96]} />
      </mesh>
      <primitive object={st.grat} />
      <primitive object={st.landPts} />
      <primitive object={st.borders} />
      <primitive object={st.cityPts} />
      <primitive object={dyn.streaks} />
      <primitive object={dyn.heads} />
      <primitive object={belt} />
      <primitive object={dyn.sats} />
      {qVis > 0.001 && RECENT_QUAKES.map((q, i) => <QuakeRing key={q[6]} q={q} f={f} layer={qVis} phase={i * 13} />)}
      {(trackVis > 0.001 || issVis > 0.001) && <IssObject f={f} sun={sun} vis={issVis} trackVis={trackVis} />}
      {reconVis > 0.001 && <Recon f={f} vis={reconVis} />}
      {eventVis > 0.001 && <EventLayer f={f} vis={eventVis} />}
    </>
  );
};

export const Globe: React.FC = () => (
  <ThreeCanvas width={W} height={H} gl={{ antialias: true, powerPreference: "high-performance" }} camera={{ fov: 34, near: 0.01, far: 400 }}>
    <World />
  </ThreeCanvas>
);
