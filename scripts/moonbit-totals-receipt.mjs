#!/usr/bin/env node
/**
 * Writes docs/moonbit-totals-receipt.json + docs/moonbit-totals-receipt.md for the MoonBit rules kernel
 * (slice 2: logbook totals in tenths of an hour). Same schema as the W&B spike receipt
 * (docs/moonbit-wb-receipt.json): sha256 of every source and shipped artifact, plus exactly what is
 * machine-proven, what is only tested, and what is not covered. Run via scripts/build-moonbit-totals.sh.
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

export const TOTALS_RECEIPT_SOURCES = [
  'moonbit/rules/moon.mod',
  'moonbit/rules/totals/moon.pkg',
  'moonbit/rules/totals/totals_spec.mbtp',
  'moonbit/rules/totals/totals.mbt',
  'moonbit/rules/totals/totals_wbtest.mbt',
  'moonbit/rules/jsapi_totals/moon.pkg',
  'moonbit/rules/jsapi_totals/api.mbt',
  'moonbit/rules/jsapi_totals/api_wbtest.mbt',
  'public/js/rules/totals.js',
  'pilotlog-cli/src/lib/rules/mbTotals.mjs',
  'test/moonbit-totals.test.mjs',
  'scripts/build-moonbit-totals.sh',
  'moonbit/rules/totals/totals.proof.mlw',
  'scripts/moonbit-mlw-audit.mjs',
];
export const TOTALS_RECEIPT_ARTIFACTS = ['public/js/rules/totals-kernel.mbt.js'];

const FUNCS = {
  prefix64: 'running sums of a 64-entry column: res[0] = 0 and res[i+1] = res[i] + a[i] for every entry (the inductive definition of the chunk sum), 0 <= res[i] <= 1,000,000 * i',
  sum64: 'an independently accumulated column total equals the chunk sum a[0] + ... + a[63] (= res[64]), and 0 <= total <= 64,000,000',
  first_invalid: 'returns -1 or a valid index; -1 => EVERY entry satisfies the entry rules (0 <= total <= 24 h, no negative field, dual + solo <= total, PIC <= total, night <= total, XC <= total, actual + simulated instrument <= total); k >= 0 => entry k breaks a rule and every earlier entry satisfies them (k is the first)',
  lemma_sum_le: 'if a[i] <= c[i] for every entry then sum(a) <= sum(c)',
  lemma_sum_le2: 'if a[i] + b[i] <= c[i] for every entry then sum(a) + sum(b) <= sum(c) (e.g. dual + solo <= total)',
  lemma_sum_cap: 'if every entry is <= 24 h (240 tenths) the chunk total is <= 15,360 tenths (64 x 24 h)',
  lemma_sum_monotone: 'sums are monotone: if every entry of a is <= the matching entry of b, sum(a) <= sum(b) (adding hours to any entry never lowers a total)',
  checked_chunk: 'end to end for a chunk whose entries all satisfy the entry rules: returns the eight proven column sums and proves the entry rules carry into the totals: dual + solo <= total, PIC <= total, night <= total, XC <= total, actual + simulated instrument <= total, total <= 15,360 tenths, no total negative',
};

export const TESTED = [
  'JS glue (moonbit/rules/jsapi_totals): column split, range checks that guard every kernel precondition (13 x 64 values, each 0..1,000,000) and result packing (MoonBit tests on js, wasm-gc, native + Node tests)',
  'Differential vs. the production JS totals, both of them: computeTotals (pilotlog-cli/src/readApi.mjs, the real function text extracted from the file, so the oracle is the code production runs) and entryTotals (pilotlog-cli/src/lib/cockpit/entries.mjs) plus an independent naive reference: every hour column the oracle has (computeTotals has no solo column, solo is checked against the naive reference) and every count on 6,000 seeded random logbooks (0 to 300 entries, so 1 to 5 chunks, including exact multiples of 64) with 0 mismatches',
  'Combining chunks in JS: logbooks of 0, 1, 63, 64, 65, 127, 128, 129 and 1,000 entries; chunk boundaries; the chunked answer equals one unchunked integer sum; result independent of entry order (shuffled)',
  'Entry rules in the adapter path: first_invalid index and invalidChunks vs. a naive per-entry check on random logbooks seeded with violations in any chunk; when no entry breaks a rule, the totals satisfy dual + solo <= total, PIC / night / XC <= total, instrument <= total (also proven for a chunk)',
  'Rounding (hours to tenths per entry, off-grid values such as 1.25 h, string and missing values) and the documented divergences from the oracles, pinned by tests',
  'Monotonicity through the adapter: adding hours or a flight never lowers any total (3,000 random cases)',
  'Unbounded logbooks: any number of entries reduces to 64-entry chunks in JS (tested up to 1,000 entries)',
  'Flag + shadow compare: PILOTLOG_ENABLE_MB_KERNEL is off unless exactly "true"; entryTotals output is identical with it on or off; shadow mismatches are logged only when NODE_ENV !== production',
  'Receipt integrity: this receipt\'s sha256 values match the committed files (test/moonbit-totals.test.mjs fails on drift)',
];

export const NOT_COVERED = [
  'Regulatory meaning: this is a prototype computation, not an FAA determination; a total says nothing about whether a requirement or currency is met',
  'The existing production JS does NOT enforce entry rules on sums (computeTotals and entryTotals add whatever is logged; only the cockpit entry form limits total time to 0-24 h and each field to 0-100,000). The kernel reports rule breaks (rulesOk, firstInvalid) but never changes a sum because of them; the shadow compare therefore compares sums only',
  'Rounding: each logged value is rounded to a tenth of an hour in JS (tested, not proven). Entries with 2-decimal hours (for example imported 1.25 h) can differ from the oracle, which rounds only the final sum, by up to 0.05 h per such entry; the shadow compare allows exactly that slack',
  'Negative values and values above 100,000 h / 1,000,000 counts: the kernel refuses them (status invalid, nothing computed) while the oracles would add them. Non-numeric values count as 0 in the adapter; the oracle computeTotals turns the whole total into NaN',
  'Which entries belong in a total (training-device vs. aircraft time, entries after a date, deleted or superseded entries), category rules for ratings, and per-aircraft or per-period totals: callers decide that before the entries reach the kernel',
  'Other totals code (handoff summarizeHours, checkride evaluate61109a, build-pilot-report, progression engine): not touched; later slices',
  'Exact decimal accuracy of the final hours display (tenths / 10 as a JS float); the chunk results are exact integers',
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
  const artifacts = TOTALS_RECEIPT_ARTIFACTS.map((rel) => ({ ...fileEntry(rel), gzip9_bytes: zlib.gzipSync(fs.readFileSync(path.join(ROOT, rel)), { level: 9 }).length, shipped: true }));
  const measured = [];
  if (wasmGc && fs.existsSync(wasmGc)) {
    const b = fs.readFileSync(wasmGc);
    measured.push({ target: 'wasm-gc', sha256: sha(b), bytes: b.length, gzip9_bytes: zlib.gzipSync(b, { level: 9 }).length, shipped: false, note: 'size comparison only; would need CSP wasm-unsafe-eval' });
  }
  const machineGaps = proofs.filter((p) => p.machine_int !== 'proved').map((p) => p.function);
  const notCovered = NOT_COVERED.map((x) => x.replace('MACHINE_INT_PLACEHOLDER', machineGaps.length
    ? `${machineGaps.join(', ')} do not prove under the machine-int prelude (Z3 4.13.4 times out); they are math-int proven, and every value the kernel handles is far below Int32 limits (<= 64,000,000)`
    : 'none: every function also proved with Int32 overflow modeled'));
  const receipt = {
    schema: 'pilotlog-moonbit-receipt/1',
    subject: 'MoonBit rules kernel, slice 2: logbook totals in tenths of an hour',
    label: 'Prototype computation, not an FAA determination.',
    recorded_at_utc: new Date().toISOString(),
    toolchain: toolVersions(),
    commands: ['scripts/build-moonbit-totals.sh', 'moon test --target js|wasm-gc|native --deny-warn', 'moon prove (math-int prelude)', 'node scripts/moonbit-mlw-audit.mjs moonbit/rules/totals/totals.proof.mlw', 'MOON_PROVE_PRELUDE_OVERRIDE=~/.moon/lib/prelude_proof_machine_int moon prove', 'moon build --target js --release', 'npm test'],
    verdict: {
      math_int_prelude: { result: math.result, ...math.summary },
      machine_int_prelude: { result: machine.result, ...machine.summary },
    },
    whyml_audit: { tool: 'scripts/moonbit-mlw-audit.mjs', snapshot: 'moonbit/rules/totals/totals.proof.mlw', findings: auditFindings, compiler_bug: 'moon 0.1.20261126 emits a parenthesized right operand of && without its parentheses (A && (B || C) becomes A /\\ B \\/ C, which Why3 reads as (A /\\ B) \\/ C; A && (B → C) becomes (A /\\ B) -> C)', note: 'No finding before or after (no disjunction or implication as a right operand of &&)' },
    proven: proofs,
    tested: TESTED,
    not_covered: notCovered,
    sources: TOTALS_RECEIPT_SOURCES.map(fileEntry),
    artifacts,
    measured_not_shipped: measured,
  };
  fs.writeFileSync(path.join(ROOT, 'docs/moonbit-totals-receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
  const md = [
    '# MoonBit rules kernel receipt: logbook totals',
    '',
    '> **Prototype computation, not an FAA determination.** Arithmetic over what the pilot logged (tenths of an hour); a total does not say whether any requirement is met.',
    '',
    `Generated by \`scripts/build-moonbit-totals.sh\` at ${receipt.recorded_at_utc}. Machine-readable twin: [moonbit-totals-receipt.json](moonbit-totals-receipt.json). \`test/moonbit-totals.test.mjs\` fails if any hash below drifts from the committed files. Track overview: [moonbit-rules-kernel.md](moonbit-rules-kernel.md).`,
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
    'Chunk: 64 logbook entries per column, hours in tenths; any logbook is split into chunks and combined in JS (tested).',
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
  fs.writeFileSync(path.join(ROOT, 'docs/moonbit-totals-receipt.md'), md);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main();
