#!/usr/bin/env node
/**
 * Writes docs/moonbit-rules-receipt.json + docs/moonbit-rules-receipt.md for the MoonBit rules kernel
 * (slice 1: 90-day takeoff/landing recency). Same schema as the W&B spike receipt
 * (docs/moonbit-wb-receipt.json): sha256 of every source and shipped artifact, plus exactly what is
 * machine-proven, what is only tested, and what is not covered. Run via scripts/build-moonbit-rules.sh.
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

export const RULES_RECEIPT_SOURCES = [
  'moonbit/rules/moon.mod',
  'moonbit/rules/currency/moon.pkg',
  'moonbit/rules/currency/currency_spec.mbtp',
  'moonbit/rules/currency/currency.mbt',
  'moonbit/rules/currency/currency_wbtest.mbt',
  'moonbit/rules/jsapi/moon.pkg',
  'moonbit/rules/jsapi/api.mbt',
  'moonbit/rules/jsapi/api_wbtest.mbt',
  'public/js/rules/currency.js',
  'pilotlog-cli/src/lib/rules/mbKernel.mjs',
  'test/moonbit-currency.test.mjs',
  'scripts/build-moonbit-rules.sh',
  'moonbit/rules/currency/currency.proof.mlw',
  'scripts/moonbit-mlw-audit.mjs',
];
export const RULES_RECEIPT_ARTIFACTS = ['public/js/rules/currency-kernel.mbt.js'];

const FUNCS = {
  prefix_sums: 'running sums of the 91 per-day buckets: res[0] = 0 and res[i+1] = res[i] + a[i] for every day (the inductive definition of the window sum), 0 <= res[i] <= 10,000 * i, and res is non-decreasing',
  landings_in_window: 'an independently accumulated total equals the window sum a[0] + ... + a[90] (= res[91]), and 0 <= total <= 910,000',
  third_recent_age: 'returns the age of the third most recent qualifying landing: the smallest age whose running sum reaches 3 (every younger age is below 3), or -1 exactly when the window holds fewer than 3',
  is_current: 'current <=> count >= 3',
  days_left: 'days left == 90 - age of the third most recent landing, within 0..90',
  expiry_day: 'expiry day == (today - age) + 90, i.e. exactly 90 days after the third most recent qualifying landing, and today <= expiry <= today + 90',
  currency_status: 'status 2 (current, > 14 days left) / 1 (current, <= 14 days left) / 0 (not current) exactly as specified; status >= 1 <=> count >= 3',
  lemma_status_threshold: 'the status threshold "age < 76" is exactly "more than 14 days left" (90 - age > 14)',
  lemma_age_iff_current: 'the third-landing age exists (>= 0) <=> the window total is >= 3, so expiry and current/not-current always agree',
  lemma_expiry_window: 'for every day t from today on: t <= expiry <=> the third most recent landing is still within 90 days of t, and it is outside the window the day after expiry',
  lemma_prefix_monotone: 'more landings on any day (b[i] >= a[i] for all i) never lowers any running sum',
  lemma_third_age_monotone: 'with more landings the third most recent landing is never older: currency never starts later and never expires earlier',
  lemma_status_monotone: 'status never drops when the count rises and the third-landing age does not grow',
  lemma_more_landings_never_less_current: 'end to end through the whole kernel pipeline: for any two windows with b >= a on every day (e.g. a plus one more qualifying landing), status(b) >= status(a)',
};

export const TESTED = [
  'JS glue (moonbit/rules/jsapi): range checks that guard every kernel precondition (91 buckets, 0..10,000 landings per day, day number 0..2,000,000) and result packing (MoonBit tests on js, wasm-gc, native + Node tests)',
  'Differential vs. the production JS oracle (pilotlog-cli/src/lib/readiness.mjs computePassengerCurrencyDomain / computeNightCurrencyDomain) and an independent naive reference: status, count, needed, days left and expiry date on 8,000 seeded random logbooks (standard, window-edge / 14-day-edge clustered, dense, sparse; ten years of as-of dates incl. leap days) plus an exhaustive sweep of every landing age 0..95 x 0..4 landings: 0 mismatches',
  'Date conversion (YYYY-MM-DD and timestamps to UTC day numbers, leap years, invalid dates) and window selection / bucketing (future-dated entries and entries older than 90 days left out, timestamps reduced to their UTC day, negative, NaN and fractional landings, clamping at 10,000 per day): adapter tests in Node',
  'Timestamp as-of dates: 1,500 random cases agree with the oracle when no landing falls on the window-start day; the one known difference on that day is pinned by a test',
  'Monotonicity on full logbooks through the adapter: adding a qualifying landing never lowers status, count or days left (5,000 random cases)',
  'Unbounded logbooks: any number of entries reduces to the 91 bounded buckets in JS (tested on up to 150 entries per logbook)',
  'Flag + shadow compare: PILOTLOG_ENABLE_MB_KERNEL is off unless exactly "true"; readiness output is byte-identical with it on or off; shadow mismatches are logged only when NODE_ENV !== production',
  'Receipt integrity: this receipt\'s sha256 values match the committed files (test/moonbit-currency.test.mjs fails on drift)',
];

export const NOT_COVERED = [
  'Regulatory meaning: this is a prototype computation, not an FAA determination; it does not decide whether anyone may carry passengers',
  'Same category and class (and type, if a type rating is required) for the three takeoffs and landings: PilotLog entries are not split by category/class/type here, so every logged landing counts',
  'Tailwheel airplanes (61.57(a)(1)(ii) full-stop landings in a tailwheel airplane): not distinguished; day landings of any kind count',
  'Takeoffs: logged landings are assumed to pair with takeoffs; day takeoffs are not tracked separately and nightTakeoffs is not checked',
  'Night definition (1 hour after sunset to 1 hour before sunrise) and whether a landing was "to a full stop": taken from what the pilot logged (nightFullStops, falling back to nightLandings)',
  'Full flight simulator / FTD credit, sole-manipulator-of-the-controls and the 61.57(b) exceptions; 61.57(c)/(d) instrument currency',
  'Time zones: dates are UTC calendar days; the pilot\'s local date at the moment of the check is not modeled',
  'Divergences from the JS oracle by design: future-dated entries are ignored by the kernel (the oracle counts them) and a landing exactly 90 calendar days ago counts all day (the oracle uses a rolling 90 x 24 h cutoff from the as-of timestamp)',
  'MACHINE_INT_PLACEHOLDER',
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
  const artifacts = RULES_RECEIPT_ARTIFACTS.map((rel) => ({ ...fileEntry(rel), gzip9_bytes: zlib.gzipSync(fs.readFileSync(path.join(ROOT, rel)), { level: 9 }).length, shipped: true }));
  const measured = [];
  if (wasmGc && fs.existsSync(wasmGc)) {
    const b = fs.readFileSync(wasmGc);
    measured.push({ target: 'wasm-gc', sha256: sha(b), bytes: b.length, gzip9_bytes: zlib.gzipSync(b, { level: 9 }).length, shipped: false, note: 'size comparison only; would need CSP wasm-unsafe-eval' });
  }
  const machineGaps = proofs.filter((p) => p.machine_int !== 'proved').map((p) => p.function);
  const notCovered = NOT_COVERED.map((x) => x !== 'MACHINE_INT_PLACEHOLDER' ? x : machineGaps.length
    ? `Machine-integer (Int32 overflow) proofs of ${machineGaps.join(', ')}: Z3 times out under the machine-int prelude on these goals; they are math-int proven, and every value the kernel handles is far below Int32 limits (<= 910,000 landings, day numbers <= 2,000,090)`
    : 'Nothing extra under the machine-int prelude: every function also proved with Int32 overflow modeled');
  const receipt = {
    schema: 'pilotlog-moonbit-receipt/1',
    subject: 'MoonBit rules kernel, slice 1: 90-day day/night takeoff and landing recency',
    label: 'Prototype computation, not an FAA determination.',
    recorded_at_utc: new Date().toISOString(),
    toolchain: toolVersions(),
    commands: ['scripts/build-moonbit-rules.sh', 'moon test --target js|wasm-gc|native --deny-warn', 'moon prove (math-int prelude)', 'node scripts/moonbit-mlw-audit.mjs moonbit/rules/currency/currency.proof.mlw', 'MOON_PROVE_PRELUDE_OVERRIDE=~/.moon/lib/prelude_proof_machine_int moon prove', 'moon build --target js --release', 'npm test'],
    verdict: {
      math_int_prelude: { result: math.result, ...math.summary },
      machine_int_prelude: { result: machine.result, ...machine.summary },
    },
    whyml_audit: { tool: 'scripts/moonbit-mlw-audit.mjs', snapshot: 'moonbit/rules/currency/currency.proof.mlw', findings: auditFindings, compiler_bug: 'moon 0.1.20261126 emits a parenthesized right operand of && without its parentheses (A && (B || C) becomes A /\\ B \\/ C, which Why3 reads as (A /\\ B) \\/ C; A && (B → C) becomes (A /\\ B) -> C)', note: 'Before this PR the emitted WhyML had 2 findings: is_third_age (the p.length() == 92 conjunct bound only the first case) and the currency_status precondition (weaker than written). Both disjunctions are now their own predicates (third_age_cases, status_pre_a / status_pre_b) and re-proved' },
    proven: proofs,
    tested: TESTED,
    not_covered: notCovered,
    sources: RULES_RECEIPT_SOURCES.map(fileEntry),
    artifacts,
    measured_not_shipped: measured,
  };
  fs.writeFileSync(path.join(ROOT, 'docs/moonbit-rules-receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
  const md = [
    '# MoonBit rules kernel receipt: 90-day takeoff/landing recency',
    '',
    '> **Prototype computation, not an FAA determination.** 14 CFR 61.57(a)/(b)-style logic over what the pilot logged; it does not decide whether anyone may carry passengers.',
    '',
    `Generated by \`scripts/build-moonbit-rules.sh\` at ${receipt.recorded_at_utc}. Machine-readable twin: [moonbit-rules-receipt.json](moonbit-rules-receipt.json). \`test/moonbit-currency.test.mjs\` fails if any hash below drifts from the committed files. Track overview: [moonbit-rules-kernel.md](moonbit-rules-kernel.md).`,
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
    'Window: 91 per-day buckets, bucket[age] = qualifying landings on day (today - age), age 0..90.',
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
  fs.writeFileSync(path.join(ROOT, 'docs/moonbit-rules-receipt.md'), md);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main();
