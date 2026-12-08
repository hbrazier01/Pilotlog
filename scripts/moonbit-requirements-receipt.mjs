#!/usr/bin/env node
/**
 * Writes docs/moonbit-requirements-receipt.json + docs/moonbit-requirements-receipt.md for the MoonBit rules kernel
 * (slice 3: 61.109(a)-style solo / cross-country requirements). Same schema as the W&B spike receipt
 * (docs/moonbit-wb-receipt.json): sha256 of every source and shipped artifact, plus exactly what is
 * machine-proven, what is only tested, and what is not covered. Run via scripts/build-moonbit-requirements.sh.
 * Prototype computation, not an FAA determination.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

export const REQS_RECEIPT_SOURCES = [
  'moonbit/rules/moon.mod',
  'moonbit/rules/reqs/moon.pkg',
  'moonbit/rules/reqs/reqs_spec.mbtp',
  'moonbit/rules/reqs/reqs.mbt',
  'moonbit/rules/reqs/reqs_wbtest.mbt',
  'moonbit/rules/jsapi_reqs/moon.pkg',
  'moonbit/rules/jsapi_reqs/api.mbt',
  'moonbit/rules/jsapi_reqs/api_wbtest.mbt',
  'public/js/rules/requirements.js',
  'pilotlog-cli/src/lib/rules/mbRequirements.mjs',
  'test/moonbit-requirements.test.mjs',
  'scripts/build-moonbit-requirements.sh',
  'moonbit/rules/reqs/reqs.proof.mlw',
  'scripts/moonbit-mlw-audit.mjs',
];
export const REQS_RECEIPT_ARTIFACTS = ['public/js/rules/requirements-kernel.mbt.js'];

const FUNCS = {
  prefix64: 'running sums of a 64-entry column: res[0] = 0, res[i+1] = res[i] + a[i] (the inductive chunk sum), 0 <= res[i] <= 1,000,000 * i',
  prefix_dxc: 'running sums of the cross-country flight training amount per entry, exactly min(XC, dual) when the entry has both dual and XC time, else 0 (spec predicate is_dxc, as the JS oracle defines it)',
  prefix_sxc: 'running sums of the solo cross-country amount per entry: min(XC, solo) when the entry has solo and XC time, else the entry\'s own solo-XC field (is_sxc)',
  prefix_ndual: 'running sums of night flight training: min(night, dual) when the entry has both (is_ndual)',
  prefix_gate2: 'running sums of a count that only counts on entries with night AND dual time: night takeoffs, night full stops (is_gate2)',
  prefix_gate1: 'running sums of a count that only counts on entries with solo time: towered full stops (is_gate1)',
  prefix_instr: 'running sums of instrument time: actual + simulated, capped at the flight\'s total when it is > 0 (is_instr)',
  lemma_inc_le_col: 'if every per-entry increment of a running sum is <= the matching entry of a column, the sum is <= the column\'s sum',
  lemma_inc_le_col2: 'same, for an increment bounded by the sum of two columns',
  checked_chunk: 'end to end for a chunk: returns 19 sums (the 12 raw column sums and the qualifying sums: dual XC, solo XC, night dual, instrument, night takeoffs, night full stops, towered full stops) and proves each qualifying sum <= the amounts it is drawn from (dual XC <= dual and XC, night training <= night and dual, instrument <= actual + simulated, gated counts <= raw counts, ...)',
  first_night_xc: 'bounded first-qualifying-flight search, sound, complete and first-index: returns -1 => NO entry has night + dual + XC time with distance strictly over the minimum; k >= 0 => entry k does and no earlier entry does',
  first_long_solo_xc: 'bounded first-qualifying-flight search for the long solo cross-country: -1 => NO entry has solo + XC time, distance >= minimum, full-stop points >= minimum and a leg strictly longer than the minimum leg; k >= 0 => entry k does and no earlier entry does',
  req_met: 'met <=> actual >= required',
  req_deficit: 'deficit = 0 when met, else exactly required - actual',
  req_pct: 'percent complete is the nearest whole percent of actual / required (halves up), 100 once met, 0..100 (characterized with integer inequalities: 2 * required * pct <= 200 * actual + required < 2 * required * (pct + 1))',
  lemma_req_monotone: 'logging more never un-meets a requirement and never grows the deficit (a1 <= a2 => met stays met, deficit(a2) <= deficit(a1))',
};

export const TESTED = [
  'JS glue (moonbit/rules/jsapi_reqs): column split, range checks that guard every kernel precondition (15 x 64 values, 4 parameters, prep <= dual) and result packing (MoonBit tests on js, wasm-gc, native + Node tests)',
  'Differential vs. the production JS evaluate61109a (the oracle, kept as evaluate61109aJs): actual, met, deficit and percent of all 15 requirements, the flights behind the night XC and long solo XC, metCount and allMet, on 6,000 seeded random logbooks (0 to 220 entries, 1 to 4 chunks; aliases, string numbers, missing and invalid dates, future dates, custom minimums, testDate before / after as-of) and on 8,000 more logbooks tuned to land exactly on, one tenth (or one count) below and one above each requirement, plus an exhaustive single-entry sweep and the exact boundaries of every distance / points / leg threshold',
  'Which flights count and the checkride-prep window (the 2-calendar-month rule, as-of filter, missing / invalid dates) are decided in JS, compared against the oracle and its prepWindowStart on random dates, month overrides and window edges: tested, not proven',
  'Combining chunks in JS: logbooks of 0, 1, 63, 64, 65, 127, 128, 129, 192, 193 and 600 entries; chunk count; first qualifying flight across a chunk boundary; result independent of entry order (shuffled)',
  'Monotonicity through the adapter: adding a flight never lowers an actual, never un-meets a requirement, never grows a deficit, never lowers a percent (3,000 random cases). Percent monotonicity is only tested here: Z3 4.13.4 does not close that nonlinear step, so it is not in lemma_req_monotone',
  'Exact agreement with the oracle: since the tenths-sum fix, evaluate61109a rounds each logged value per entry and decides met, deficit and percent on integer ticks, so the differential tests compare kernel and oracle exactly, with no tolerated difference (the earlier float-sum and exact-half percent differences are gone)',
  'Off-grid values (e.g. 1.25 h) and refused input (negative, above range)',
  'Flag + shadow compare: PILOTLOG_ENABLE_MB_KERNEL is off unless exactly "true"; the evaluate61109a response is identical with it on or off (the wrapper only calls the shadow compare and returns the JS result); shadow mismatches are logged only when NODE_ENV !== production',
  'Receipt integrity: this receipt\'s sha256 values match the committed files (test/moonbit-requirements.test.mjs fails on drift)',
];

export const NOT_COVERED = [
  'Regulatory meaning: this is a prototype computation, not an FAA determination; "met" here means a logged amount reached a number in a table, nothing about eligibility, endorsements, aircraft category or what an examiner will accept',
  'Earlier FINDING in the JS oracle, now fixed: evaluate61109a decided met on a floating-point running sum of hours, so a logbook that adds up to exactly the minimum in tenths could display "actual 3.0 of 3.0, deficit 0" yet met=false (for example 1 + 0.2 + 1.4 + 0.4 sums to 2.9999999999999996). The tenths-sum fix makes evaluate61109a sum whole tenths like the kernel, so it says met=true; regression tests in test/requirements-tenths.test.mjs',
  'Percent: before the tenths-sum fix JS computed Math.round(actual / required * 100) in floating point; at an exact half (e.g. 19.9 of 20 h) the JS result could be one lower than the kernel\'s exact round-half-up. The JS oracle now uses the same integer round-half-up formula',
  'Rounding: each logged hour is rounded to a tenth in JS (tested, not proven); distances to a tenth of a nautical mile. Since the tenths-sum fix the oracle rounds per entry too, so off-grid entries no longer differ; the shadow compare compares off-grid logbooks exactly, with no slack',
  'Which flights count: the as-of filter, the checkride-prep window (2 calendar months before the test month), flight categories, and any entry the caller decides not to pass are JS decisions (tested, not proven)',
  'Negative values and values above range: the kernel refuses them (status invalid, nothing computed) while the oracle would add them',
  'Only the 61.109(a) private-pilot airplane single-engine table (PPL_ASEL_MINIMUMS) as the oracle encodes it; other certificates / ratings (61.129, 61.159, 61.65), the 61.109 aeronautical-experience exceptions, and the full-stop point semantics of a long cross-country beyond what the oracle checks (distance, points, one leg) are not covered',
  'Other consumers of evaluate61109a (handoff summary, replay mission map, checkride countdown): unchanged; the wrapper returns the JS result',
  'Machine-integer (Int32 overflow) proofs: MACHINE_INT_PLACEHOLDER',
  'The JS glue and adapter are not machine-proven; moonc\'s JS code generation and Why3/Z3 themselves are trusted',
  'Browser execution (the module is plain ES and runs in Node in CI; no page uses it yet)',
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
  const audit = JSON.parse(fs.readFileSync(arg('--audit'), 'utf8'));
  const auditFindings = audit.reduce((n, a) => n + a.findings.length, 0);
  const proofs = Object.entries(FUNCS).map(([fn, property]) => ({
    function: fn, property,
    math_int: math.failed[fn] ? 'not proven: ' + math.failed[fn].join('; ') : 'proved',
    machine_int: machine.failed[fn] ? `not proven (${machine.failed[fn].length} goal${machine.failed[fn].length === 1 ? '' : 's'} timed out)` : 'proved',
  }));
  const artifacts = REQS_RECEIPT_ARTIFACTS.map((rel) => ({ ...fileEntry(rel), gzip9_bytes: zlib.gzipSync(fs.readFileSync(path.join(ROOT, rel)), { level: 9 }).length, shipped: true }));
  const measured = [];
  if (wasmGc && fs.existsSync(wasmGc)) {
    const b = fs.readFileSync(wasmGc);
    measured.push({ target: 'wasm-gc', sha256: sha(b), bytes: b.length, gzip9_bytes: zlib.gzipSync(b, { level: 9 }).length, shipped: false, note: 'size comparison only; would need CSP wasm-unsafe-eval' });
  }
  const machineGaps = proofs.filter((p) => p.machine_int !== 'proved').map((p) => p.function);
  const notCovered = NOT_COVERED.map((x) => x.replace('MACHINE_INT_PLACEHOLDER', machineGaps.length
    ? `${machineGaps.join(', ')} do not prove under the machine-int prelude (Z3 4.13.4 times out); they are math-int proven, and every value the kernel handles is far below Int32 limits (<= 64,000,000; the percent step is 200 * actual + required <= 2,001,000,000 < 2^31 given the glue\'s input caps)`
    : 'none: every function also proved with Int32 overflow modeled'));
  const receipt = {
    schema: 'pilotlog-moonbit-receipt/1',
    subject: 'MoonBit rules kernel, slice 3: 61.109(a)-style solo / cross-country requirements',
    label: 'Prototype computation, not an FAA determination.',
    recorded_at_utc: new Date().toISOString(),
    toolchain: toolVersions(),
    commands: ['scripts/build-moonbit-requirements.sh', 'moon test --target js|wasm-gc|native --deny-warn', 'moon prove (math-int prelude)', 'node scripts/moonbit-mlw-audit.mjs moonbit/rules/reqs/reqs.proof.mlw', 'MOON_PROVE_PRELUDE_OVERRIDE=~/.moon/lib/prelude_proof_machine_int moon prove', 'moon build --target js --release', 'npm test'],
    verdict: {
      math_int_prelude: { result: math.result, ...math.summary },
      machine_int_prelude: { result: machine.result, ...machine.summary },
    },
    whyml_audit: { tool: 'scripts/moonbit-mlw-audit.mjs', snapshot: 'moonbit/rules/reqs/reqs.proof.mlw', findings: auditFindings, compiler_bug: 'moon 0.1.20261126 emits a parenthesized right operand of && without its parentheses (A && (B || C) becomes A /\\ B \\/ C, which Why3 reads as (A /\\ B) \\/ C; A && (B → C) becomes (A /\\ B) -> C)', note: 'Before this PR the emitted WhyML had 1 finding: is_pct (required > 0 bound only the first case). The disjunction is now its own predicate (pct_cases) and re-proved' },
    proven: proofs,
    tested: TESTED,
    not_covered: notCovered,
    sources: REQS_RECEIPT_SOURCES.map(fileEntry),
    artifacts,
    measured_not_shipped: measured,
  };
  fs.writeFileSync(path.join(ROOT, 'docs/moonbit-requirements-receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
  const md = [
    '# MoonBit rules kernel receipt: solo / cross-country requirements',
    '',
    '> **Prototype computation, not an FAA determination.** Arithmetic over what the pilot logged (tenths of an hour, tenths of a nautical mile, counts) in the style of 61.109(a); it does not say whether anyone is eligible for anything.',
    '',
    `Generated by \`scripts/build-moonbit-requirements.sh\` at ${receipt.recorded_at_utc}. Machine-readable twin: [moonbit-requirements-receipt.json](moonbit-requirements-receipt.json). \`test/moonbit-requirements.test.mjs\` fails if any hash below drifts from the committed files. Track overview: [moonbit-rules-kernel.md](moonbit-rules-kernel.md).`,
    '',
    '## Toolchain',
    '',
    ...receipt.toolchain.moon.map((l) => `- \`${l}\``), `- \`${receipt.toolchain.z3}\``, `- Node \`${receipt.toolchain.node}\``,
    '',
    '## Verdict',
    '',
    `- Math-integer prelude (default \`moon prove\`): **${math.result}**, ${math.summary.valid} valid, ${math.summary.timeout} timeout, ${math.summary.unknown} unknown, ${math.summary.invalid} invalid.`,
    `- Machine-integer prelude (Int32 overflow modeled): **${machine.result}**, ${machine.summary.valid} valid, ${machine.summary.timeout} timeout, ${machine.summary.unknown} unknown, ${machine.summary.invalid} invalid.`,
    '',
    '## WhyML precedence audit',
    '',
    `Compiler bug: ${receipt.whyml_audit.compiler_bug}. ${receipt.whyml_audit.note}. Findings in the emitted WhyML (committed as \`${receipt.whyml_audit.snapshot}\`, audited in CI): **${auditFindings}**.`,
    '',
    '## Machine-proven (moon prove → Why3 → Z3)',
    '',
    'Chunk: 64 logbook entries per column; any logbook is split into chunks and combined in JS (tested). Which flights count, and the 2-calendar-month prep window, are JS (tested, not proven).',
    '',
    '| Function | Property | Math-int | Machine-int |',
    '|---|---|---|---|',
    ...proofs.map((p) => `| \`${p.function}\` | ${p.property} | ${p.math_int} | ${p.machine_int} |`),
    '',
    '## Tested, not proven',
    '',
    ...TESTED.map((x) => '- ' + x),
    '',
    '## Not covered',
    '',
    ...notCovered.map((x) => '- ' + x),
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
  fs.writeFileSync(path.join(ROOT, 'docs/moonbit-requirements-receipt.md'), md);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main();
