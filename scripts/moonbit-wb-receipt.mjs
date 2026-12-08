#!/usr/bin/env node
/**
 * Writes docs/moonbit-wb-receipt.json + docs/moonbit-wb-receipt.md for the MoonBit W&B / DA spike,
 * in the spirit of Selune's hash-bound receipts: sha256 of every source and shipped artifact, plus
 * exactly what is machine-proven, what is only tested, and what is not covered.
 * Run via scripts/build-moonbit-wb.sh (needs the moon prove JSON reports). SAMPLE - not for flight planning.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

export const RECEIPT_SOURCES = [
  'moonbit/wbda/moon.mod',
  'moonbit/wbda/kernel/moon.pkg',
  'moonbit/wbda/kernel/kernel_spec.mbtp',
  'moonbit/wbda/kernel/wb.mbt',
  'moonbit/wbda/kernel/da.mbt',
  'moonbit/wbda/kernel/kernel_wbtest.mbt',
  'moonbit/wbda/jsapi/moon.pkg',
  'moonbit/wbda/jsapi/api.mbt',
  'moonbit/wbda/jsapi/api_wbtest.mbt',
  'public/js/wb/wbda.js',
  'public/js/wb/sample-aircraft.js',
  'public/js/wb/wb-page.js',
  'public/js/wb/wb.css',
  'pilotlog-cli/src/lib/wb/wbPage.mjs',
  'test/moonbit-wb.test.mjs',
  'scripts/build-moonbit-wb.sh',
];
export const RECEIPT_ARTIFACTS = ['public/js/wb/wbda-kernel.mbt.js'];

const FUNCS = {
  fuel_weight: 'fuel weight (0.1 lb) == 6 * fuel (0.1 gal), i.e. 6.0 lb/gal exactly, and stays within weight bounds',
  total_weight: 'total weight == empty + front + rear + baggage A + baggage B + fuel (exact sum of all six stations), and 0 <= total <= 120,000 lb',
  station_moment: 'station moment == weight * arm',
  total_moment: 'total moment == sum over the six stations of weight_i * arm_i',
  first_violation: 'returns -1 or a valid edge index; -1 => the loaded point (CG = M/W, W) is on the inner side of EVERY envelope edge (closing edge included); k >= 0 => edge k really fails and every earlier edge passes (k is the first violated edge)',
  envelope_pass: 'for W > 0 (a precondition; the JS glue returns FAIL when W <= 0): PASS <=> the loaded point is on the inner side of every edge of the counter-clockwise envelope (i.e. inside-or-on for a convex envelope); FAIL => some edge is violated',
  pressure_altitude_ft: 'PA == field elevation + 10 * (2992 - altimeter in 0.01 inHg) == elevation + (29.92 - altimeter) * 1000 ft',
  isa_deviation_x500: 'ISA deviation (1/500 C) == 50 * OAT(0.1 C) - 7500 + PA, i.e. 500 * (OAT - (15 - 2 * PA / 1000))',
  density_altitude_x100: 'DA (0.01 ft) computed as 100 * PA + 24 * deviation equals the closed form 124 * PA + 1200 * OAT(0.1 C) - 180000, i.e. DA = PA + 120 * (OAT - ISA)',
  lemma_da_monotone_in_temp: 'at fixed pressure altitude, DA strictly increases with OAT, by exactly 12 ft per 0.1 C',
  lemma_da_monotone_in_pa: 'at fixed OAT, DA strictly increases with pressure altitude',
  lemma_pa_antitone_in_altimeter: 'at fixed field elevation, PA strictly decreases as the altimeter setting rises',
  lemma_standard_day: 'standard day (29.92 inHg, OAT = ISA) gives DA == field elevation (elevations that are multiples of 50 ft)',
};

export const TESTED = [
  'JS glue (moonbit/wbda/jsapi): range checks that guard every kernel precondition, Int -> Int64 conversion, packing results (MoonBit tests on js, wasm-gc, native + Node tests)',
  'Compiled JS artifact vs. an independent floating-point JS reference: totals, moments, CG and PASS/FAIL on 5,000 seeded random loads (points within 1e-6 of an edge skipped)',
  'Envelope PASS/FAIL against a generic ray-casting point-in-polygon reference, and each SAMPLE edge reason (aft, forward, sloped forward, max gross, minimum weight)',
  'SAMPLE envelope data is a convex, counter-clockwise polygon (the condition under which the proven edge test equals geometric containment)',
  'Density altitude: textbook rule-of-thumb values, standard day, altimeter correction, 3,000 seeded random cross-checks vs. a float JS reference, and approximation error vs. the NWS exact density-altitude formula over a typical GA range',
  'Adapter (public/js/wb/wbda.js): rounding user input onto the kernel grid, invalid/non-numeric input, station-limit warnings (seats, baggage, fuel capacity), CG division and display',
  'Route: /cockpit/wb 404s without ?demo=1, strict CSP headers identical in policy to other strict pages, no inline script/style, assets served, page labeled SAMPLE / not FAA-approved / not a POH-AFM replacement, not linked from the cockpit nav',
  'Receipt integrity: this receipt\'s sha256 values match the committed files (test/moonbit-wb.test.mjs fails on drift)',
];

export const NOT_COVERED = [
  'Machine-integer (Int64 overflow) proofs of the multiplications in station_moment and first_violation: Z3 4.13.4 times out on these nonlinear bound obligations; they are math-integer proven and range-tested only (inputs are capped far below Int64 limits by the glue)',
  'The JS glue and adapter are not machine-proven; moonc\'s JS code generation (Int64 as BigInt) and Why3/Z3 themselves are trusted',
  'Real aircraft data, POH/AFM charts, utility/aerobatic categories, moment envelopes, lateral CG, fuel-burn CG travel (landing CG), unusable fuel and oil',
  'Humidity and non-standard lapse rates in density altitude; the 120 ft/C rule of thumb loses accuracy at high altitude and extreme temperatures (error vs. the NWS formula is measured in tests, not proven)',
  'Browser end-to-end execution in CI and in Safari/iOS (Node runs the identical compiled module in CI; a one-off local headless-Chrome run of /cockpit/wb?demo=1 under the strict CSP showed PASS/FAIL, DA and the chart with zero console errors, but it is not automated)',
  'Wasm targets: built for size comparison only, not shipped (would need CSP wasm-unsafe-eval)',
  'Any regulatory meaning: this is a SAMPLE prototype, not FAA-approved and not a replacement for the POH/AFM or required training',
];

function proofStatus(file) {
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const failed = {};
  for (const f of d.failures || []) {
    const fn = String(f.goal).replace(/'vc$/, '');
    (failed[fn] ||= []).push(`${f.explanation}: ${String(f.result).split('\n')[0]}`);
  }
  return { result: d.result, summary: d.summary, failed };
}

function toolVersions() {
  const run = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8' }).trim(); } catch { return 'unavailable'; } };
  const z3 = process.env.Z3PATH || 'z3';
  return { moon: run('moon', ['version', '--all']).split('\n').map((l) => l.replace(/\s+~?\/.*$/, '').trim()), z3: run(z3, ['--version']), node: process.version };
}

export function fileEntry(rel) {
  const buf = fs.readFileSync(path.join(ROOT, rel));
  return { path: rel, sha256: sha(buf), bytes: buf.length };
}

function main() {
  const math = proofStatus(arg('--math'));
  const machine = proofStatus(arg('--machine'));
  const wasmGc = arg('--wasm-gc');
  const proofs = Object.entries(FUNCS).map(([fn, property]) => ({
    function: fn, property,
    math_int: math.failed[fn] ? 'not proven: ' + math.failed[fn].join('; ') : 'proved',
    machine_int: machine.failed[fn] ? `not proven (${machine.failed[fn].length} goals timed out)` : 'proved',
  }));
  const artifacts = RECEIPT_ARTIFACTS.map((rel) => ({ ...fileEntry(rel), gzip9_bytes: zlib.gzipSync(fs.readFileSync(path.join(ROOT, rel)), { level: 9 }).length, shipped: true }));
  const measured = [];
  if (wasmGc && fs.existsSync(wasmGc)) {
    const b = fs.readFileSync(wasmGc);
    measured.push({ target: 'wasm-gc', sha256: sha(b), bytes: b.length, gzip9_bytes: zlib.gzipSync(b, { level: 9 }).length, shipped: false, note: 'size comparison only; would need CSP wasm-unsafe-eval and JS array glue' });
  }
  const receipt = {
    schema: 'pilotlog-moonbit-receipt/1',
    subject: 'MoonBit weight & balance + density altitude spike',
    label: 'SAMPLE - not for flight planning. Prototype; not FAA-approved; does not replace the POH/AFM.',
    recorded_at_utc: new Date().toISOString(),
    toolchain: toolVersions(),
    commands: ['scripts/build-moonbit-wb.sh', 'moon test --target js|wasm-gc|native --deny-warn', 'moon prove (math-int prelude)', 'MOON_PROVE_PRELUDE_OVERRIDE=~/.moon/lib/prelude_proof_machine_int moon prove', 'moon build --target js --release', 'npm test'],
    verdict: {
      math_int_prelude: { result: math.result, ...math.summary },
      machine_int_prelude: { result: machine.result, ...machine.summary },
    },
    proven: proofs,
    tested: TESTED,
    not_covered: NOT_COVERED,
    sources: RECEIPT_SOURCES.map(fileEntry),
    artifacts,
    measured_not_shipped: measured,
  };
  fs.writeFileSync(path.join(ROOT, 'docs/moonbit-wb-receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
  const md = [
    '# MoonBit W&B + density altitude receipt',
    '',
    '> **SAMPLE - not for flight planning.** Prototype spike with a generic made-up aircraft. Not FAA-approved; does not replace the POH/AFM.',
    '',
    `Generated by \`scripts/build-moonbit-wb.sh\` at ${receipt.recorded_at_utc}. Machine-readable twin: [moonbit-wb-receipt.json](moonbit-wb-receipt.json). \`test/moonbit-wb.test.mjs\` fails if any hash below drifts from the committed files.`,
    '',
    '## Toolchain',
    '',
    ...receipt.toolchain.moon.map((l) => `- \`${l}\``), `- \`${receipt.toolchain.z3}\``, `- Node \`${receipt.toolchain.node}\``,
    '',
    '## Verdict',
    '',
    `- Math-integer prelude (default \`moon prove\`): **${math.result}**, ${math.summary.valid} valid, ${math.summary.timeout} timeout, ${math.summary.unknown} unknown, ${math.summary.invalid} invalid.`,
    `- Machine-integer prelude (Int64 overflow modeled): **${machine.result}**, ${machine.summary.valid} valid, ${machine.summary.timeout} timeout, ${machine.summary.unknown} unknown, ${machine.summary.invalid} invalid.`,
    '',
    '## Machine-proven (moon prove → Why3 → Z3)',
    '',
    '| Function | Property | Math-int | Machine-int |',
    '|---|---|---|---|',
    ...proofs.map((p) => `| \`${p.function}\` | ${p.property} | ${p.math_int} | ${p.machine_int} |`),
    '',
    '## Tested, not proven',
    '',
    ...TESTED.map((t) => '- ' + t),
    '',
    '## Not covered',
    '',
    ...NOT_COVERED.map((t) => '- ' + t),
    '',
    '## Shipped artifact',
    '',
    '| File | sha256 | bytes | gzip -9 |',
    '|---|---|---|---|',
    ...artifacts.map((a) => `| \`${a.path}\` | \`${a.sha256}\` | ${a.bytes} | ${a.gzip9_bytes} |`),
    ...measured.map((a) => `| (${a.target}, not shipped) | \`${a.sha256}\` | ${a.bytes} | ${a.gzip9_bytes} |`),
    '',
    '## Sources',
    '',
    '| File | sha256 | bytes |',
    '|---|---|---|',
    ...receipt.sources.map((s) => `| \`${s.path}\` | \`${s.sha256}\` | ${s.bytes} |`),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(ROOT, 'docs/moonbit-wb-receipt.md'), md);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main();
