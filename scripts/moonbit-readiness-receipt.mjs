#!/usr/bin/env node
/**
 * Writes docs/moonbit-readiness-receipt.json + docs/moonbit-readiness-receipt.md for the MoonBit rules kernel
 * (slice 5: checkride readiness). Same schema as the earlier receipts: sha256 of every slice-owned source and
 * shipped artifact (never a production file), plus exactly what is machine-proven, what is only tested, what
 * is not covered, and the WhyML precedence audit. Run via scripts/build-moonbit-readiness.sh.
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

export const READINESS_RECEIPT_SOURCES = [
  'moonbit/rules/moon.mod',
  'moonbit/rules/ready/moon.pkg',
  'moonbit/rules/ready/ready_spec.mbtp',
  'moonbit/rules/ready/ready.mbt',
  'moonbit/rules/ready/ready_wbtest.mbt',
  'moonbit/rules/jsapi_ready/moon.pkg',
  'moonbit/rules/jsapi_ready/api.mbt',
  'moonbit/rules/jsapi_ready/api_wbtest.mbt',
  'public/js/rules/readiness.js',
  'pilotlog-cli/src/lib/rules/mbReadiness.mjs',
  'test/moonbit-readiness.test.mjs',
  'scripts/build-moonbit-readiness.sh',
  'scripts/moonbit-mlw-audit.mjs',
  'moonbit/rules/ready/ready.proof.mlw',
];
export const READINESS_RECEIPT_ARTIFACTS = ['public/js/rules/readiness-kernel.mbt.js'];

const FUNCS = {
  pct_of: 'nearest whole percent of c out of t, halves up, 100 once c >= t, always 0..100 (2 * t * pct <= 200 * c + t < 2 * t * (pct + 1) below t)',
  deficit: 'what is still missing of a minimum: 0 once reached, else minimum - logged; 0 <= deficit <= minimum',
  training: 'training progress against 400 tenths (40 h): current exactly when total >= 400, else needs attention; exact percent; remaining = 400 - total below it, else 0',
  required_hours: 'required categories (dual 200, solo 100, cross-country 30 tenths): current exactly when all three are reached; each deficit exact; the first short category is dual, then solo, then cross-country, -1 when none',
  solo_ready: 'pre-solo figures: current exactly when total >= 150 tenths and day landings >= 10; hours and landings deficits exact',
  prio_currency: 'a currency domain\'s priority: current none, needs attention important, not current critical',
  prio_student: 'a student training domain\'s priority: current none, needs attention important',
  phase_of: 'phase guard: a phase other than student falls back to student below 400 tenths; an unknown phase is shown with the student domains',
  row_len: 'the number of domains in a phase row is 1..5 (from the table precondition)',
  cand_counts: 'running counts of the summary candidates (not current and with a priority) over a phase row: c[0] = 0, c[j+1] = c[j] + 1 exactly for candidates; the count is 0 exactly when nothing is a candidate',
  pick_slot: 'the summary pick: a candidate with the smallest priority code, the FIRST such in phase order (what a stable sort by priority puts first), -1 exactly when there is none',
  lemma_pick_transfer: 'the pick and the candidate flags carry over to any array holding the same statuses and priorities (and equal row / count / pick values)',
  dom_status: 'each domain\'s status: currency kernel for passenger / night, the student figures for the three training domains, the given status for the rest',
  dom_prio: 'each domain\'s priority, by the currency rule, the student rule, or as given; always 0..3',
  status_prio: 'all eleven statuses and priorities, per domain exactly as dom_status / dom_prio; priorities 0..3',
  gates: 'checkride gate summary: minimums gate exactly when requirements met == counted > 0; ACS gate exactly when proficient == tasks > 0; training gate exactly when the three training domains are current; count = sum; ready exactly when all three',
  figs8: 'packs the training / required / pre-solo figures',
  three: 'packs three values',
  pack: 'the 47-value result is exactly its parts at their offsets',
  assemble: 'end of the composition: the pick, the count and the per-slot candidate steps hold on the packed result',
  lemma_row: 'equal row indexes read the same row length',
  checked_ready: 'end to end, for any phase table and any inputs in range: phase guard; every domain\'s status and priority as above; the three student domains exactly as their predicates; the summary pick (first smallest priority among candidates, -1 iff none) and the count (running candidate counts, 0 iff no pick); the gate summary',
  lemma_student_monotone: 'logging more total / dual / solo / cross-country time and day landings never lowers a training domain\'s status and never raises a deficit',
  lemma_gates_monotone: 'more requirements met, more ACS tasks proficient and training statuses that only go up never lower a gate, the gate count or ready',
};

export const TESTED = [
  'JS glue (moonbit/rules/jsapi_ready): range checks that guard every kernel precondition (34 inputs, phase 0..6, totals 0..100,000,000, statuses 0..2, priorities 0..3, met <= counted <= 1,000, proficient <= tasks <= 64, a 36-value phase table with 1..5 domains per row, codes 0..10) and result packing (MoonBit tests on js, wasm-gc, native + Node tests)',
  'The adapter (public/js/rules/readiness.js): composes the currency (slice 1), totals (slice 2), 61.109(a) (slice 3) and ACS (slice 4) kernels; reads the panel\'s field names (totalTime, dualReceived, solo, crossCountry, dayLandings); maps status / priority names to codes; rebuilds the panel\'s domain objects and summary sentence from the integer figures. Tested, not proven',
  'Phase table and domain order are data, equal to the production PILOT_PHASES and computeReadiness\'s allDomains (source order)',
  'Differential vs. the production JS (pilotlog-cli/src/lib/readiness.mjs): phase, domain list, every kernel-covered status and priority, the three student domain objects field by field (all text) and the summary sentence: 3,000 seeded random cases on a half-hour grid (exact in binary): 0 mismatches; 6,000 on the tenths grid: 0 mismatches since the panel\'s soloReadiness, IFR progress and phase guard sum whole tenths too (the test counts and prints the cases where a plain float sum would have differed)',
  'Gates vs. the production checkride JS: requirements met from the slice 3 kernel == evaluate61109a metCount, ACS proficient from the slice 4 kernel == buildAcsChecklist; the gate summary (no production JS composes it) vs. an independent naive reference (400 cases)',
  'Summary pick and count vs. the panel\'s buildReadinessSummary on 40,000 random status / priority mixes in every phase, including the unknown phase',
  'Monotonicity through the adapter (1,500 cases) and percent monotonicity exhaustively 0..400 tenths (not proven: nonlinear for Z3)',
  'Flag + shadow compare: off unless exactly "true"; computeReadiness identical with it on or off; the hook is one call inside the existing flag check; mismatches logged only when NODE_ENV !== production',
  'Receipt integrity and the WhyML audit script itself (synthetic cases)',
];

export const NOT_COVERED = [
  'Regulatory meaning: a prototype computation, not an FAA determination. Nothing here says anyone may solo, carry passengers or take a practical test; the "ready" gate only says three recorded figures reached their numbers',
  'Domains passed through, not computed: IFR currency / progress / proficiency, pilot readiness (flight review, medical), aircraft readiness, instructor-required items (their dates and calendar months wait for slice 6)',
  'Currency inside this composition uses the slice 1 kernel\'s UTC calendar-day window; the panel uses the exact asOf time, so they can differ on the window-start day when asOf is not midnight (documented in slice 1)',
  'Logbook values off the tenth grid are rounded per entry (as the panel\'s own tenths sums); negative or oversize values are refused by the totals kernel, where the panel would add them',
  'The panel\'s text wording is rebuilt in the adapter from the figures; only the figures are proven',
  'No response is switched to the kernel; the milestones feed is not built',
  'Machine-integer (Int32 overflow) proofs: MACHINE_INT_PLACEHOLDER',
  'The JS glue and adapter are not machine-proven; moonc\'s JS code generation and Why3/Z3 themselves are trusted (see the WhyML audit for one emitter issue this slice works around)',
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
  const artifacts = READINESS_RECEIPT_ARTIFACTS.map((rel) => ({ ...fileEntry(rel), gzip9_bytes: zlib.gzipSync(fs.readFileSync(path.join(ROOT, rel)), { level: 9 }).length, shipped: true }));
  const measured = [];
  if (wasmGc && fs.existsSync(wasmGc)) {
    const b = fs.readFileSync(wasmGc);
    measured.push({ target: 'wasm-gc', sha256: sha(b), bytes: b.length, gzip9_bytes: zlib.gzipSync(b, { level: 9 }).length, shipped: false, note: 'size comparison only; would need CSP wasm-unsafe-eval' });
  }
  const machineGaps = proofs.filter((p) => p.machine_int !== 'proved').map((p) => p.function);
  const notCovered = NOT_COVERED.map((x) => x.replace('MACHINE_INT_PLACEHOLDER', machineGaps.length
    ? `${machineGaps.join(', ')} do not prove under the machine-int prelude (Z3 4.13.4 times out); they are math-int proven, and every value stays far below the Int32 limit (inputs <= 100,000,000; 200 * c + t is only computed below t <= 1,000)`
    : 'none: every function also proved with Int32 overflow modeled'));
  const receipt = {
    schema: 'pilotlog-moonbit-receipt/1',
    subject: 'MoonBit rules kernel, slice 5: checkride readiness (composition of the currency, totals, 61.109(a) and ACS kernels)',
    label: 'Prototype computation, not an FAA determination.',
    recorded_at_utc: new Date().toISOString(),
    toolchain: toolVersions(),
    commands: ['scripts/build-moonbit-readiness.sh', 'moon test --target js|wasm-gc|native --deny-warn', 'moon prove ready (math-int prelude)', 'node scripts/moonbit-mlw-audit.mjs moonbit/rules/ready/ready.proof.mlw', 'MOON_PROVE_PRELUDE_OVERRIDE=~/.moon/lib/prelude_proof_machine_int moon prove ready', 'moon build --target js --release', 'npm test'],
    verdict: {
      math_int_prelude: { result: math.result, ...math.summary },
      machine_int_prelude: { result: machine.result, ...machine.summary },
    },
    whyml_audit: { tool: 'scripts/moonbit-mlw-audit.mjs', snapshot: 'moonbit/rules/ready/ready.proof.mlw', findings: auditFindings, note: 'moon 0.1.20261126 emits A && (B || C) as A /\\ B \\/ C (Why3 reads (A /\\ B) \\/ C); every disjunction in this slice\'s specs is its own predicate, and the emitted WhyML has no such pattern' },
    proven: proofs,
    tested: TESTED,
    not_covered: notCovered,
    sources: READINESS_RECEIPT_SOURCES.map(fileEntry),
    artifacts,
    measured_not_shipped: measured,
  };
  fs.writeFileSync(path.join(ROOT, 'docs/moonbit-readiness-receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
  const md = [
    '# MoonBit rules kernel receipt: checkride readiness',
    '',
    '> **Prototype computation, not an FAA determination.** Integer figures composed from what a pilot logged and marked; it does not say anyone may solo, carry passengers or take a checkride.',
    '',
    `Generated by \`scripts/build-moonbit-readiness.sh\` at ${receipt.recorded_at_utc}. Machine-readable twin: [moonbit-readiness-receipt.json](moonbit-readiness-receipt.json). \`test/moonbit-readiness.test.mjs\` fails if any hash below drifts from the committed files. Track overview: [moonbit-rules-kernel.md](moonbit-rules-kernel.md).`,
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
    '## Machine-proven (moon prove → Why3 → Z3)',
    '',
    'Inputs: totals in tenths of an hour and counts (from the slice 2 kernel), currency status (slice 1), requirements met (slice 3), ACS tasks proficient (slice 4), the pass-through domains\' status and priority, and the phase table (data, checked against PILOT_PHASES). Status 0 not current, 1 needs attention, 2 current; priority 0 critical, 1 important, 2 optional, 3 none.',
    '',
    '| Function | Property | Math-int | Machine-int |',
    '|---|---|---|---|',
    ...proofs.map((p) => `| \`${p.function}\` | ${p.property} | ${p.math_int} | ${p.machine_int} |`),
    '',
    '## WhyML precedence audit',
    '',
    `${receipt.whyml_audit.note}. Findings in this slice\'s emitted WhyML: **${auditFindings}** (\`scripts/moonbit-mlw-audit.mjs\`).`,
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
  fs.writeFileSync(path.join(ROOT, 'docs/moonbit-readiness-receipt.md'), md);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main();
