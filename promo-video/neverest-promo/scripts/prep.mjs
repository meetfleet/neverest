// Builds the video's data packs in src/data/ from real sources:
//  - Natural Earth countries (public domain), bundled with the app
//  - CelesTrak GP element sets, from the app's cache (.gev-cache)
//  - Yale Bright Star Catalogue (public domain), bundled with the app
//  - UCS Satellite Database + the app's imaging-sensor table
//  - OpenSky state vectors and the USGS 7-day M2.5+ feed, fetched into raw/
// Run: node scripts/prep.mjs
import fs from "node:fs";
import path from "node:path";
import * as sat from "satellite.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const APP = path.resolve(ROOT, "../..");
const LD = path.join(APP, "src/data/local_data");
const OUT = path.join(ROOT, "src/data");
fs.mkdirSync(OUT, { recursive: true });
const write = (name, obj) => {
  const s = JSON.stringify(obj);
  fs.writeFileSync(path.join(OUT, name), s);
  console.log(name, (s.length / 1024).toFixed(0) + " KB");
};
const r2 = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

// The moment the video depicts: the OpenSky snapshot time.
const sky = JSON.parse(fs.readFileSync(path.join(ROOT, "raw/opensky.json"), "utf8"));
const T0 = new Date(sky.time * 1000);
console.log("T0", T0.toISOString());

// ---------- Countries: decode rings ([lon,lat] in 1e-3 deg, then deltas) ----------
const countries = JSON.parse(fs.readFileSync(path.join(LD, "natural_earth/countries.json"), "utf8")).features;
const rings = [];
for (const c of countries) {
  for (const poly of c.polygons) {
    const outer = poly[0];
    const ring = [];
    let x = 0,
      y = 0;
    for (let i = 0; i < outer.length; i += 2) {
      x += outer[i];
      y += outer[i + 1];
      ring.push([x / 1000, y / 1000]);
    }
    rings.push(ring);
  }
}
console.log("rings", rings.length);

// ---------- Land mask: scanline fill into an equirect bitmap ----------
const MW = 8192,
  MH = 4096;
const mask = new Uint8Array(MW * MH);
const rows = Array.from({ length: MH }, () => []);
for (const ring of rings) {
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    if (Math.abs(x2 - x1) > 180) continue; // antimeridian jump
    const py1 = ((90 - y1) / 180) * MH,
      py2 = ((90 - y2) / 180) * MH;
    const lo = Math.ceil(Math.min(py1, py2) - 0.5),
      hi = Math.floor(Math.max(py1, py2) - 0.5);
    for (let r = lo; r <= hi; r++) {
      const yc = r + 0.5;
      if (yc < Math.min(py1, py2) || yc >= Math.max(py1, py2)) continue;
      const t = (yc - py1) / (py2 - py1);
      const lon = x1 + t * (x2 - x1);
      if (r >= 0 && r < MH) rows[r].push(((lon + 180) / 360) * MW);
    }
  }
}
for (let r = 0; r < MH; r++) {
  const xs = rows[r].sort((a, b) => a - b);
  for (let k = 0; k + 1 < xs.length; k += 2) {
    const a = Math.max(0, Math.round(xs[k])),
      b = Math.min(MW, Math.round(xs[k + 1]));
    mask.fill(1, r * MW + a, r * MW + b);
  }
}
const isLand = (lat, lon) => {
  const px = Math.min(MW - 1, Math.max(0, Math.floor(((lon + 180) / 360) * MW)));
  const py = Math.min(MH - 1, Math.max(0, Math.floor(((90 - lat) / 180) * MH)));
  return mask[py * MW + px] === 1;
};

// ---------- Land dots on a Fibonacci sphere ----------
const N = 520000;
const land = [];
const GA = Math.PI * (3 - Math.sqrt(5));
for (let i = 0; i < N; i++) {
  const yy = 1 - (2 * (i + 0.5)) / N;
  const lat = (Math.asin(yy) * 180) / Math.PI;
  let lon = (((i * GA * 180) / Math.PI) % 360) - 180;
  // Antarctica stays in: in December it is in full sun below the ISS
  if (isLand(lat, lon)) land.push(r2(lat), r2(lon));
}
console.log("land dots", land.length / 2);
write("land.json", land);

// ---------- Borders / coasts as polylines (light simplification) ----------
const lines = [];
for (const ring of rings) {
  const out = [];
  let last = null;
  for (const p of ring) {

    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.06) continue;
    out.push(r2(p[0]), r2(p[1]));
    last = p;
  }
  if (out.length >= 6) lines.push(out);
}
write("borders.json", lines);

// ---------- City lights ----------
const places = JSON.parse(fs.readFileSync(path.join(LD, "natural_earth/populated_places.json"), "utf8")).places;
const cities = places.map(([, lat, lon, , rank]) => [r2(lat), r2(lon), rank]).filter((c) => c[2] >= 5);
write("cities.json", cities.flat());

// ---------- Stars (vmag <= 6) ----------
const stars = JSON.parse(fs.readFileSync(path.join(LD, "sky/bright_stars.json"), "utf8")).stars;
const st = [];
for (let i = 0; i < stars.length; i += 4) if (stars[i + 2] <= 6) st.push(r2(stars[i]), r2(stars[i + 1]), stars[i + 2]);
write("stars.json", st);

// ---------- Satellites ----------
const tleOf = (file) => {
  const body = JSON.parse(fs.readFileSync(path.join(APP, ".gev-cache", file), "utf8")).body;
  const ls = body.split(/\r?\n/).filter((l) => l.trim());
  const out = [];
  for (let i = 0; i + 2 < ls.length + 1; i += 3) out.push([ls[i].trim(), ls[i + 1], ls[i + 2]]);
  return out;
};
const idOf = (l1) => parseInt(l1.slice(2, 7), 10);
const active = tleOf("celestrak-active.json");
const group = (f) => new Set(tleOf(f).map((t) => idOf(t[1])));
const gnss = new Set([...group("celestrak-gps-ops.json"), ...group("celestrak-glo-ops.json"), ...group("celestrak-galileo.json")]);
const geo = group("celestrak-geo.json");
const stations = group("celestrak-stations.json");
const sensors = JSON.parse(fs.readFileSync(path.join(LD, "imaging_sensors/imaging_sensors.json"), "utf8")).entries;
const imaging = new Map();
for (const e of sensors) for (const n of e.match?.norad || []) imaging.set(n, e);
// categories: 0 other, 1 starlink, 2 gnss, 3 geo, 4 station, 5 imaging
const sats = [];
const counts = [0, 0, 0, 0, 0, 0];
for (const [name, l1, l2] of active) {
  const id = idOf(l1);
  let cat = 0;
  if (imaging.has(id)) cat = 5;
  else if (stations.has(id)) cat = 4;
  else if (gnss.has(id)) cat = 2;
  else if (geo.has(id)) cat = 3;
  else if (/^STARLINK/.test(name)) cat = 1;
  counts[cat]++;
  sats.push([cat, l1, l2]);
}
console.log("sats", sats.length, counts);
write("sats.json", sats);

// UCS lookups for the cards
const ucs = JSON.parse(fs.readFileSync(path.join(LD, "ucs_satellites/ucs_satellites.json"), "utf8"));
const ucsBy = new Map(ucs.records.map((r) => [r[0], r]));
const ucsInfo = (id) => {
  const r = ucsBy.get(id);
  if (!r) return null;
  const s = (field, i) => ucs.strings[field]?.[i] ?? i;
  return { operator: s("operator", r[1]), country: s("operatorCountry", r[2]), purpose: s("purpose", r[3]) };
};

// ---------- ISS now ----------
const issTle = active.find((t) => idOf(t[1]) === 25544);
const iss = sat.twoline2satrec(issTle[1], issTle[2]);
const pv = sat.propagate(iss, T0);
const gm = sat.gstime(T0);
const geod = sat.eciToGeodetic(pv.position, gm);
const v = pv.velocity;
const issCard = {
  name: issTle[0],
  norad: 25544,
  intl: "1998-067A",
  line1: issTle[1],
  line2: issTle[2],
  altKm: r2(geod.height, 1),
  lat: r2(sat.degreesLat(geod.latitude)),
  lon: r2(sat.degreesLong(geod.longitude)),
  velKms: r2(Math.hypot(v.x, v.y, v.z), 2),
  incDeg: r2((iss.inclo * 180) / Math.PI, 2),
  periodMin: r2((2 * Math.PI) / iss.no, 1),
  epoch: issTle[1].slice(18, 32).trim(),
  ucs: ucsInfo(25544),
};
console.log("ISS", issCard);

// ---------- Access windows over the Strait of Hormuz ----------
const AOI = { name: "Strait of Hormuz", lat: 26.566, lon: 56.25 };
const toRad = (d) => (d * Math.PI) / 180;
const gcKm = (la1, lo1, la2, lo2) => {
  const a =
    Math.sin(toRad(la2 - la1) / 2) ** 2 + Math.cos(toRad(la1)) * Math.cos(toRad(la2)) * Math.sin(toRad(lo2 - lo1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
};
// NOAA-style solar position -> elevation at a point
const sunElev = (date, lat, lon) => {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = toRad((357.528 + 0.9856003 * n) % 360);
  const lam = toRad(L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g));
  const eps = toRad(23.439 - 0.0000004 * n);
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
  const gmst = sat.gstime(date);
  const ha = gmst + toRad(lon) - ra;
  return (Math.asin(Math.sin(toRad(lat)) * Math.sin(dec) + Math.cos(toRad(lat)) * Math.cos(dec) * Math.cos(ha)) * 180) / Math.PI;
};
const passes = [];
const H = 12;
for (const [, l1, l2] of sats.filter((s) => s[0] === 5)) {
  const id = idOf(l1);
  const e = imaging.get(id);
  const rec = sat.twoline2satrec(l1, l2);
  const nameT = active.find((t) => idOf(t[1]) === id)[0];
  let best = null;
  const flush = () => {
    if (best) passes.push(best);
    best = null;
  };
  for (let s = 0; s <= H * 3600; s += 15) {
    const d = new Date(T0.getTime() + s * 1000);
    const p = sat.propagate(rec, d);
    if (!p.position) continue;
    const g = sat.eciToGeodetic(p.position, sat.gstime(d));
    if (g.height > 2000) break; // geostationary imagers stare continuously; not passes
    const la = sat.degreesLat(g.latitude),
      lo = sat.degreesLong(g.longitude);
    const dist = gcKm(la, lo, AOI.lat, AOI.lon);
    const offNadir = (Math.atan(dist / g.height) * 180) / Math.PI;
    const sar = e.type === "sar" || /SAR/i.test(e.type);
    const limit = sar ? 35 : 30;
    if (offNadir <= limit) {
      if (!best || offNadir < best.offNadir)
        best = {
          name: nameT,
          label: e.label,
          norad: id,
          operator: e.operator,
          type: e.type,
          gsdM: Math.min(...e.modes.map((m) => m.gsdM).filter((x) => x > 0)),
          time: d.toISOString(),
          offNadir: r2(offNadir, 1),
          altKm: Math.round(g.height),
          sunElev: r2(sunElev(d, AOI.lat, AOI.lon), 1),
          sar,
        };
    } else if (best && s - (Date.parse(best.time) - T0.getTime()) / 1000 > 600) flush();
  }
  flush();
}
passes.sort((a, b) => a.time.localeCompare(b.time));
console.log("passes", passes.length);
for (const p of passes) console.log(p.time.slice(11, 19), p.name.padEnd(22), p.type.padEnd(28), p.gsdM, p.offNadir, p.sunElev);
write("passes.json", { aoi: AOI, hours: H, passes });

// ---------- Flights (OpenSky state vectors) ----------
// state: [icao24, callsign, country, time_position, last_contact, lon, lat, baro_alt, on_ground, velocity, track, vrate, sensors, geo_alt, squawk, spi, src]
const flights = sky.states
  .filter((s) => s[5] != null && s[6] != null && !s[8] && s[9] != null && s[10] != null)
  .map((s) => [r2(s[5], 3), r2(s[6], 3), Math.round(s[13] ?? s[7] ?? 10000), Math.round(s[10]), Math.round(s[9]), (s[1] || "").trim(), s[2]]);
console.log("flights", flights.length);
write("flights.json", flights);

// ---------- Quakes ----------
const qf = JSON.parse(fs.readFileSync(path.join(ROOT, "raw/quakes-week.geojson"), "utf8"));
const quakes = qf.features.map((f) => [
  r2(f.geometry.coordinates[0], 3),
  r2(f.geometry.coordinates[1], 3),
  r2(f.geometry.coordinates[2], 1),
  f.properties.mag,
  f.properties.time,
  f.properties.place,
  f.id,
  f.properties.tsunami,
]);
const main = quakes.reduce((a, b) => (b[3] > a[3] ? b : a));
const after = quakes.filter((q) => q[4] >= main[4] && gcKm(q[1], q[0], main[1], main[0]) < 400);
console.log("mainshock", main, "sequence events", after.length);
write("quakes.json", { generated: qf.metadata.generated, count: quakes.length, main, quakes });

write("meta.json", {
  t0: T0.toISOString(),
  satCount: sats.length,
  satCounts: counts,
  flights: flights.length,
  quakes: quakes.length,
  countries: countries.length,
  ucsRecords: ucs.records.length,
  tleFetched: new Date(JSON.parse(fs.readFileSync(path.join(APP, ".gev-cache/celestrak-active.json"), "utf8")).at).toISOString(),
  iss: issCard,
  sequence: after.length,
});
