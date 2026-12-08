/**
 * MoonBit W&B + density altitude spike (SAMPLE - not for flight planning).
 * Exercises the committed MoonBit -> JS artifact (public/js/wb/wbda-kernel.mbt.js) through the adapter,
 * cross-checks it against independent floating-point JS references and textbook values, checks the
 * /cockpit/wb?demo=1 route (strict CSP, demo-only, not in nav) and that the receipt hashes match.
 * No MoonBit toolchain needed here: CI runs only the compiled output.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import * as K from '../public/js/wb/wbda-kernel.mbt.js';
import { evaluateWB, densityAltitude, KERNEL_VERSION, SAMPLE_LABEL } from '../public/js/wb/wbda.js';
import { SAMPLE_AIRCRAFT } from '../public/js/wb/sample-aircraft.js';
import { renderWbPage, WB_CSP, WB_HEADERS } from '../pilotlog-cli/src/lib/wb/wbPage.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { COCKPIT_NAV } from '../pilotlog-cli/src/lib/cockpit/chrome.mjs';
import { RECEIPT_SOURCES, RECEIPT_ARTIFACTS, fileEntry } from '../scripts/moonbit-wb-receipt.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} ±${tol}`);
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; }
const A = SAMPLE_AIRCRAFT;
const load = (o = {}) => ({ weightsLb: { front: 320, rear: 0, bagA: 20, bagB: 0, ...o }, fuelGal: o.fuelGal ?? 40 });

// ---------- independent JS references (floating point, written without the kernel)
function refWB(aircraft, l) {
  const st = aircraft.stations.map((s) => ({ w: s.fixed ? s.defaultLb : Number(l.weightsLb[s.id]), a: s.armIn }));
  st.push({ w: l.fuelGal * aircraft.fuelLbPerGal, a: aircraft.fuel.armIn });
  const W = st.reduce((t, s) => t + s.w, 0); const M = st.reduce((t, s) => t + s.w * s.a, 0);
  return { W, M, cg: M / W };
}
function rayInside(poly, x, y) { // classic even-odd ray casting
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distToEdges(poly, x, y) { // in normalized units (arm in, weight / 100)
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    const ax = x2 - x1, ay = (y2 - y1) / 100, px = x - x1, py = (y - y1) / 100;
    const t = Math.max(0, Math.min(1, (px * ax + py * ay) / (ax * ax + ay * ay)));
    d = Math.min(d, Math.hypot(px - t * ax, py - t * ay));
  }
  return d;
}
const refPA = (e, alt) => e + (29.92 - alt) * 1000;
const refDA = (e, alt, oat) => { const pa = refPA(e, alt); return pa + 120 * (oat - (15 - (2 * pa) / 1000)); };
const nwsDA = (e, alt, oatC) => { // NWS density-altitude formula (station pressure from altimeter), dry air
  const P = alt * Math.pow((288 - 0.0065 * e * 0.3048) / 288, 5.2561); const T = (oatC * 9) / 5 + 32;
  return 145442.16 * (1 - Math.pow((17.326 * P) / (459.67 + T), 0.235));
};

// ---------------------------------------------------------------- kernel + W&B
test('compiled MoonBit kernel loads as plain ESM JS with the expected exports', () => {
  assert.equal(typeof K.wb_evaluate, 'function'); assert.equal(typeof K.da_compute, 'function');
  assert.equal(KERNEL_VERSION, 'pilotlog-wbda-kernel/0.1.0');
  const src = fs.readFileSync('public/js/wb/wbda-kernel.mbt.js', 'utf8');
  assert.ok(!/\beval\s*\(|new Function|WebAssembly/.test(src), 'no eval / Function / Wasm in the shipped kernel');
});

test('SAMPLE default load: hand-checked totals, moment, CG and PASS', () => {
  const r = evaluateWB(A, load());
  assert.equal(r.label, SAMPLE_LABEL); assert.equal(SAMPLE_LABEL, 'SAMPLE - not for flight planning');
  assert.equal(r.totalWeightLb, 2180); assert.equal(r.fuelWeightLb, 240);
  assert.equal(r.totalMomentLbIn, 88460); near(r.cgIn, 88460 / 2180, 1e-12, 'cg');
  assert.equal(r.envelope, 'PASS'); assert.equal(r.status, 'PASS'); assert.equal(r.violationEdge, -1);
  assert.equal(r.stations.reduce((t, s) => t + s.weightLb, 0), r.totalWeightLb, 'total = sum of stations');
  near(r.stations.reduce((t, s) => t + s.momentLbIn, 0), r.totalMomentLbIn, 1e-9, 'moment = sum of station moments');
  assert.match(r.reason, /inside the SAMPLE envelope/);
});

test('each SAMPLE envelope edge produces its own FAIL reason', () => {
  const cases = [
    [load({ rear: 340, bagA: 120, fuelGal: 53 }), 2, /maximum gross/],      // 2,598 lb
    [load({ front: 170, rear: 300, bagA: 120, bagB: 50, fuelGal: 10 }), 1, /aft limit/],
    [load({ front: 600, bagA: 0, fuelGal: 20 }), 3, /sloped forward/],
  ];
  const noseHeavy = { ...A, stations: A.stations.map((s) => (s.fixed ? { ...s, armIn: 34.0 } : s)) };
  cases.push([{ weightsLb: { front: 0, rear: 0, bagA: 0, bagB: 0 }, fuelGal: 0 }, 4, /forward limit \(35/, noseHeavy]);
  for (const [l, edge, re, ac = A] of cases) {
    const r = evaluateWB(ac, l); const ref = refWB(ac, l);
    assert.equal(r.envelope, 'FAIL', JSON.stringify(l)); assert.equal(r.status, 'FAIL'); assert.equal(r.violationEdge, edge, JSON.stringify(l)); assert.match(r.reason, re);
    near(r.totalWeightLb, ref.W, 1e-9, 'W'); near(r.cgIn, ref.cg, 1e-9, 'cg');
  }
  const light = evaluateWB({ ...A, stations: A.stations.map((s) => (s.fixed ? { ...s, defaultLb: 1200 } : s)) }, { weightsLb: { front: 100, rear: 0, bagA: 0, bagB: 0 }, fuelGal: 10 });
  assert.equal(light.violationEdge, 0); assert.match(light.reason, /lowest weight/);
  const zero = evaluateWB({ ...A, stations: A.stations.map((s) => (s.fixed ? { ...s, defaultLb: 0 } : s)) }, { weightsLb: { front: 0, rear: 0, bagA: 0, bagB: 0 }, fuelGal: 0 });
  assert.equal(zero.envelope, 'FAIL'); assert.match(zero.reason, /greater than zero/); assert.equal(zero.cgIn, null);
});

test('envelope corners and edges count as inside (closed envelope)', () => {
  for (const v of A.envelope) {
    const r = K.wb_evaluate([Math.round(v.weightLb * 10), 0, 0, 0, 0], [Math.round(v.armIn * 100), 0, 0, 0, 0, 0], 0, A.envelope.map((p) => Math.round(p.armIn * 100)), A.envelope.map((p) => Math.round(p.weightLb * 10)));
    assert.equal(r[0], 1, `corner ${v.armIn},${v.weightLb}`);
  }
});

test('SAMPLE envelope is convex and counter-clockwise (needed for edge-test == containment)', () => {
  const P = A.envelope.map((v) => [v.armIn, v.weightLb]);
  for (let i = 0; i < P.length; i++) {
    const [a, b, c] = [P[i], P[(i + 1) % P.length], P[(i + 2) % P.length]];
    assert.ok((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0, `left turn at vertex ${(i + 1) % P.length}`);
  }
  assert.equal(A.edgeReasons.length, A.envelope.length);
});

test('5,000 seeded random loads: kernel matches the float reference and ray casting', () => {
  const rand = rng(20261207); const poly = A.envelope.map((v) => [v.armIn, v.weightLb]);
  let pass = 0, fail = 0, skipped = 0;
  for (let i = 0; i < 5000; i++) {
    const l = { weightsLb: { front: Math.round(rand() * 6000) / 10, rear: Math.round(rand() * 4500) / 10, bagA: Math.round(rand() * 1300) / 10, bagB: Math.round(rand() * 600) / 10 }, fuelGal: Math.round(rand() * 560) / 10 };
    const r = evaluateWB(A, l); const ref = refWB(A, l);
    near(r.totalWeightLb, ref.W, 1e-6, 'W'); near(r.totalMomentLbIn, ref.M, 1e-4, 'M'); near(r.cgIn, ref.cg, 1e-9, 'cg');
    if (distToEdges(poly, ref.cg, ref.W) < 1e-6) { skipped++; continue; }
    const inside = rayInside(poly, ref.cg, ref.W);
    assert.equal(r.envelope, inside ? 'PASS' : 'FAIL', JSON.stringify(l));
    inside ? pass++ : fail++;
  }
  assert.ok(pass > 300 && fail > 300, `both outcomes exercised (pass ${pass}, fail ${fail}, skipped ${skipped})`);
});

test('a second generic convex envelope (hexagon) agrees with ray casting', () => {
  const env = [[30, 1000], [40, 900], [52, 1200], [52, 2000], [44, 2300], [32, 1800]];
  const ex = env.map((p) => p[0] * 100), ey = env.map((p) => p[1] * 10); const rand = rng(7);
  for (let i = 0; i < 2000; i++) {
    const W = 800 + Math.round(rand() * 17000) / 10, cg = 28 + Math.round(rand() * 2600) / 100;
    if (distToEdges(env, cg, W) < 1e-6) continue;
    const r = K.wb_evaluate([Math.round(W * 10), 0, 0, 0, 0], [Math.round(cg * 100), 0, 0, 0, 0, 0], 0, ex, ey);
    assert.equal(r[0] === 1, rayInside(env, cg, W), `${cg},${W}`);
  }
});

test('invalid input never reaches the kernel; station limits warn', () => {
  assert.equal(evaluateWB(A, load({ front: 'abc' })).status, 'INVALID');
  assert.equal(evaluateWB(A, load({ front: -1 })).status, 'INVALID');
  assert.equal(evaluateWB(A, load({ front: 1e9 })).status, 'INVALID');
  assert.equal(K.wb_evaluate([1, 2], [1], 0, [0, 1, 2], [0, 1, 2])[0], -1, 'wrong station count');
  assert.equal(K.wb_evaluate([0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], 0, [0, 1], [0, 1])[0], -1, 'degenerate envelope');
  const r = evaluateWB(A, load({ bagB: 60, fuelGal: 60 }));
  assert.equal(r.status, 'FAIL'); assert.ok(r.stationWarnings.some((w) => /Baggage area B/.test(w))); assert.ok(r.stationWarnings.some((w) => /fuel/i.test(w)));
});

// ---------------------------------------------------------------- density altitude
test('density altitude: textbook rule-of-thumb values', () => {
  const cases = [
    [0, 29.92, 15, 0, 0], // sea level standard day
    [5000, 29.92, 30, 5000, 8000], // ISA 5 C, +25 C -> +3,000 ft
    [3000, 30.42, 25, 2500, 4300], // high pressure lowers PA 500 ft; ISA 10 C, +15 C
    [0, 29.92, -5, 0, -2400], // cold day: DA below field elevation
    [5000, 29.92, 5, 5000, 5000], // standard day at 5,000 ft
  ];
  for (const [e, alt, oat, pa, da] of cases) {
    const r = densityAltitude({ fieldElevationFt: e, altimeterInHg: alt, oatC: oat });
    assert.ok(r.ok); assert.equal(r.pressureAltitudeFt, pa, `PA ${e}/${alt}`); assert.equal(r.densityAltitudeFt, da, `DA ${e}/${alt}/${oat}`);
    assert.equal(r.label, SAMPLE_LABEL);
  }
  const r = densityAltitude({ fieldElevationFt: 5000, altimeterInHg: 29.92, oatC: 30 });
  assert.equal(r.isaTempC, 5); assert.equal(r.isaDeviationC, 25);
});

test('density altitude: 3,000 seeded random cross-checks vs the float reference + monotonic in OAT', () => {
  const rand = rng(42);
  for (let i = 0; i < 3000; i++) {
    const e = Math.round(rand() * 14000) - 1000, alt = (2800 + Math.round(rand() * 300)) / 100, oat = (Math.round(rand() * 1000) - 400) / 10;
    const r = densityAltitude({ fieldElevationFt: e, altimeterInHg: alt, oatC: oat });
    near(r.pressureAltitudeFt, refPA(e, alt), 1e-6, 'PA'); near(r.densityAltitudeExactFt, refDA(e, alt, oat), 1e-6, 'DA');
    const warmer = densityAltitude({ fieldElevationFt: e, altimeterInHg: alt, oatC: oat + 0.1 });
    near(warmer.densityAltitudeExactFt - r.densityAltitudeExactFt, 12, 1e-9, '12 ft per 0.1 C');
  }
});

test('density altitude approximation stays within 600 ft of the NWS formula over a typical GA range', () => {
  let max = 0;
  for (let e = 0; e <= 8000; e += 250) for (let a = 2942; a <= 3042; a += 10) for (let t = -10; t <= 40; t++) {
    const r = densityAltitude({ fieldElevationFt: e, altimeterInHg: a / 100, oatC: t });
    max = Math.max(max, Math.abs(r.densityAltitudeExactFt - nwsDA(e, a / 100, t)));
  }
  assert.ok(max < 600, `max |approx - NWS| = ${max.toFixed(1)} ft`);
  near(densityAltitude({ fieldElevationFt: 5000, altimeterInHg: 29.92, oatC: 30 }).densityAltitudeFt, nwsDA(5000, 29.92, 30), 200, '5,000 ft / 30 C');
});

test('density altitude rejects out-of-range or non-numeric input', () => {
  assert.equal(densityAltitude({ fieldElevationFt: 5000, altimeterInHg: 20, oatC: 15 }).ok, false);
  assert.equal(densityAltitude({ fieldElevationFt: 'x', altimeterInHg: 29.92, oatC: 15 }).ok, false);
  assert.equal(densityAltitude({ fieldElevationFt: 30000, altimeterInHg: 29.92, oatC: 15 }).ok, false);
});

// ---------------------------------------------------------------- route + CSP + labeling
async function serve(dataDir) {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => srv.close(r)) };
}

test('GET /cockpit/wb: 404 without ?demo=1; demo page has strict CSP, SAMPLE labels, no inline code', async () => {
  const s = await serve(fs.mkdtempSync(path.join(os.tmpdir(), 'pl-wb-')));
  try {
    let r = await fetch(s.base + '/cockpit/wb'); assert.equal(r.status, 404); await r.text();
    r = await fetch(s.base + '/cockpit/wb?demo=0'); assert.equal(r.status, 404); await r.text();
    r = await fetch(s.base + '/cockpit/wb?demo=1'); assert.equal(r.status, 200);
    for (const [k, v] of Object.entries(WB_HEADERS)) assert.equal(r.headers.get(k), v, k);
    assert.match(WB_CSP, /script-src 'self'(;|$)/); assert.match(WB_CSP, /style-src 'self'(;|$)/);
    assert.ok(!/unsafe-inline|unsafe-eval|wasm-unsafe-eval/.test(WB_CSP), 'no CSP loosening');
    assert.match(WB_CSP, /frame-ancestors 'none'/); assert.match(WB_CSP, /object-src 'none'/);
    const html = await r.text();
    assert.ok(!/\sstyle=/.test(html), 'no inline style'); assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/.test(html), 'no inline script');
    assert.match(html, /SAMPLE - not for flight planning/); assert.match(html, /Not FAA-approved/); assert.match(html, /POH\/AFM/);
    assert.ok(!/FAA[- ]approved(?!.*Not)/i.test(html.replace(/Not FAA-approved/g, '')), 'never claims FAA approval');
    assert.match(html, /src="\/js\/wb\/wb-page\.js"/);
    for (const f of ['wb-page.js', 'wbda.js', 'wbda-kernel.mbt.js', 'sample-aircraft.js']) { r = await fetch(`${s.base}/js/wb/${f}`); assert.equal(r.status, 200, f); assert.match(r.headers.get('content-type'), /javascript/); await r.text(); }
    r = await fetch(s.base + '/js/wb/wb.css'); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/css/); await r.text();
  } finally { await s.close(); }
  assert.ok(!COCKPIT_NAV.some((n) => /\/wb\b/.test(n.href)), 'not in the cockpit nav');
  assert.equal(renderWbPage(), renderWbPage(), 'page reads no user data');
});

test('public-repo hygiene: generic SAMPLE data only, no tail numbers or org names', () => {
  for (const f of ['public/js/wb/sample-aircraft.js', 'public/js/wb/wbda.js', 'public/js/wb/wb-page.js', 'pilotlog-cli/src/lib/wb/wbPage.mjs', 'docs/moonbit-wb.md', 'docs/moonbit-wb-receipt.md']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/\bN\d{1,5}[A-Z]{0,2}\b/.test(src), `${f}: no N-number`);
    assert.ok(!/\b(Cessna|Piper|Cirrus|Beechcraft|Diamond)\b/i.test(src), `${f}: no manufacturer data`);
    assert.ok(!/@[a-z0-9.-]+\.[a-z]{2,}/i.test(src.replace(/users\.noreply\.github\.com/g, '')), `${f}: no email addresses`);
  }
  assert.match(fs.readFileSync('public/js/wb/sample-aircraft.js', 'utf8'), /SAMPLE - not for flight planning/);
});

// ---------------------------------------------------------------- receipt
test('receipt is hash-bound to the committed sources and artifact', () => {
  const rec = JSON.parse(fs.readFileSync('docs/moonbit-wb-receipt.json', 'utf8'));
  assert.equal(rec.schema, 'pilotlog-moonbit-receipt/1');
  assert.deepEqual(rec.sources.map((s) => s.path), RECEIPT_SOURCES);
  for (const s of rec.sources) assert.deepEqual(s, fileEntry(s.path), `${s.path} changed: rerun scripts/build-moonbit-wb.sh`);
  assert.deepEqual(rec.artifacts.map((a) => a.path), RECEIPT_ARTIFACTS);
  for (const a of rec.artifacts) { const f = fileEntry(a.path); assert.equal(a.sha256, f.sha256, a.path); assert.equal(a.bytes, f.bytes); }
  assert.equal(rec.verdict.math_int_prelude.result, 'success');
  assert.ok(rec.proven.every((p) => p.math_int === 'proved'), 'every listed property proved under the math-int prelude');
  assert.ok(rec.tested.length > 0 && rec.not_covered.length > 0);
  const md = fs.readFileSync('docs/moonbit-wb-receipt.md', 'utf8');
  for (const a of rec.artifacts) assert.ok(md.includes(a.sha256), 'md lists the artifact hash');
});
