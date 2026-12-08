#!/usr/bin/env node
/**
 * Writes docs/moonbit-acs-receipt.json + docs/moonbit-acs-receipt.md for the MoonBit rules kernel
 * (slice 4: ACS progress for the student record). Same schema as the W&B spike receipt
 * (docs/moonbit-wb-receipt.json): sha256 of every source and shipped artifact, plus exactly what is
 * machine-proven, what is only tested, and what is not covered. Run via scripts/build-moonbit-acs.sh.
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

export const ACS_RECEIPT_SOURCES = [
  'moonbit/rules/moon.mod',
  'moonbit/rules/acs/moon.pkg',
  'moonbit/rules/acs/acs_spec.mbtp',
  'moonbit/rules/acs/acs.mbt',
  'moonbit/rules/acs/acs_wbtest.mbt',
  'moonbit/rules/jsapi_acs/moon.pkg',
  'moonbit/rules/jsapi_acs/api.mbt',
  'moonbit/rules/jsapi_acs/api_wbtest.mbt',
  'public/js/rules/acs-table.js',
  'public/js/rules/acs-field.js',
  'public/js/rules/acs.js',
  'pilotlog-cli/src/lib/cfi/acsProgress.mjs',
  'pilotlog-cli/src/lib/rules/mbAcs.mjs',
  'test/fixtures/acs6c-task-list.tsv',
  'test/moonbit-acs.test.mjs',
  'scripts/acs-task-list-excerpt.mjs',
  'scripts/build-moonbit-acs.sh',
  'moonbit/rules/acs/acs.proof.mlw',
  'scripts/moonbit-mlw-audit.mjs',
];
export const ACS_RECEIPT_ARTIFACTS = ['public/js/rules/acs-kernel.mbt.js'];

const FUNCS = {
  prefix_ind: 'running counts of tasks marked v (0 not started, 1 introduced, 2 proficient): res[0] = 0, res[i+1] = res[i] + (1 if mark[i] == v else 0), 0 <= res[i] <= i',
  lemma_partition: 'every task has exactly one status: not started + introduced + proficient counts add up to the tasks seen, at every position',
  lemma_range: 'the count of any status over any range of tasks is between 0 and the number of tasks in the range',
  area_complete: 'an area is complete (1) exactly when EVERY task in it is proficient, else 0 (proven both ways: complete => all proficient; some task not proficient => not complete), and exactly when proficient count == tasks in the area',
  ratio_pct: 'percent of c out of t is the nearest whole percent, halves up, 100 once c == t, always 0..100 (characterized with integer inequalities: 2 * t * pct <= 200 * c + t < 2 * t * (pct + 1))',
  area_slot: 'one area: proficient, introduced and task counts are within the area (proficient + introduced <= tasks, tasks = hi - lo), complete flag exactly as above, percent exact',
  checked_acs: 'end to end for any table of up to 64 tasks in up to 16 non-empty areas: the three status counts add up to the tasks; every area slot is consistent (counts within the area, complete exactly when all tasks proficient, exact integer percent); unused area slots are 0; the complete-area count equals the number of areas exactly when every area is complete',
  mask_figures: 'disclosure mask: every unticked figure is 0 and every ticked figure passes through unchanged (ticks are 0 / 1)',
  lemma_mask_independent: 'nothing unticked can influence what is shared: two figure vectors that agree on the ticked positions give identical masked results',
  lemma_mark_monotone: 'marking never lowers a figure: if every task mark only goes up, the proficient count never falls and the not-started count never rises (so the started count never falls)',
  lemma_complete_monotone: 'a complete area stays complete when marks only go up',
};

export const TESTED = [
  'JS glue (moonbit/rules/jsapi_acs): range checks that guard every kernel precondition (64 marks each 0..2, 17 area boundaries, 1..16 areas, no empty area, 86 figures each 0..1,000,000, 0/1 ticks) and result packing (MoonBit tests on js, wasm-gc, native + Node tests)',
  'The ACS task table (public/js/rules/acs-table.js, data) equals the published FAA-S-ACS-6C task list: parsed from the pinned fixture test/fixtures/acs6c-task-list.tsv (the table of contents of the same PDF, sha256 46ed6625...; regenerate with scripts/acs-task-list-excerpt.mjs): 12 Areas of Operation and 61 tasks in all, the 45 ASEL tasks in 11 areas verbatim, Area X has no ASEL task. Task ids, order and titles also equal the checkride module that stores the marks (PPL_ASEL_ACS), with one documented difference in an area title (Area V)',
  'Differential vs. buildAcsChecklist (the checkride module\'s production code) and the JS reference acsVectorJs: all 86 figures, counts and the overall percent, on 6,000 seeded random mark sets (unknown ids, bogus statuses, null and string entries, extra properties, non-ASEL ids), every task at every status, every one of the 2,048 subsets of areas complete, and an exhaustive percent sweep (every count in every area and overall, vs. Math.round)',
  'Properties through the adapter on thousands of random mark sets: areas partition the tasks (sums of area figures equal the overall figures), area complete exactly when all its tasks are proficient, unused slots zero, marking never lowers proficient / started / complete-area / percent figures (4,000 cases). Percent monotonicity is only tested: Z3 4.13.4 does not close that nonlinear step, so it is not in the proven monotone lemma. The introduced-only count can fall when a task is promoted to proficient, by design',
  'Disclosure: the mask on 3,000 random vectors (unticked = 0, ticked unchanged, vectors agreeing on ticked positions give identical results); the field for every combination of shared parts (nothing from an unshared part, no task ids, no task titles, no marks, no timestamps); through pickShared() from the student record: acs only when ticked, deep copy, the other fields exactly as before',
  'The record summary: acs is an additive field, every other field identical with or without marks and with the flag on or off; the demo pages /cfi, /cfi/<instructor> and /cfi/me with ?demo=1 still 200, noindex, same CSP, SAMPLE ACS option unticked and fictional; without ?demo=1 still 404',
  'Flag + shadow compare: PILOTLOG_ENABLE_MB_KERNEL is off unless exactly "true"; the summary is identical with it on or off (buildRecordSummary builds the field in JS and only calls the shadow compare); shadow mismatches are logged only when NODE_ENV !== production',
  'Receipt integrity: this receipt\'s sha256 values match the committed files, and no production file is hashed (test/moonbit-acs.test.mjs fails on drift)',
];

export const NOT_COVERED = [
  'Regulatory meaning: this is a prototype computation, not an FAA determination. "Proficient" means a mark was recorded; whether a task was flown to the standard is the instructor\'s judgment, and nothing here says anyone is ready for a practical test or eligible for a certificate',
  'The task table is data, not proven: it is checked by tests against the published task list (table of contents of FAA-S-ACS-6C, ASEL tasks). The ACS elements below the task level (knowledge, risk management, skills) are not modeled; the ACS can be revised, and the pinned PDF hash says which edition was checked',
  'Turning stored marks into 0 / 1 / 2 (which ids count, unknown ids ignored, unknown statuses are not started) is done in JS exactly like buildAcsChecklist; tested, not proven',
  'The record\'s selective disclosure at field level (pickShared in public/js/cfi/share.js, from the student record) is JS, tested, not proven; the proven mask covers the ACS figure vector, i.e. the two ACS parts (overall, areas)',
  'Percent monotonicity (see Tested) and the sum of the area counts equalling the overall count are tested, not proven in a postcondition (the sum is a telescoping fact the loop does not state)',
  'Area X (Multiengine Operations) has no ASEL task, so it is not an area in the table; other certificates (instrument, commercial) and other aircraft classes are not covered',
  'The 61.109 requirements check (slice 3) is NOT yet fed into the record\'s milestones field: doing so would change which code produces an existing response. Documented follow-up',
  'Machine-integer (Int32 overflow) proofs: MACHINE_INT_PLACEHOLDER',
  'The JS glue and adapter are not machine-proven; moonc\'s JS code generation and Why3/Z3 themselves are trusted',
  'Browser execution (the module is plain ES and runs in Node in CI; the demo pages do not import it)',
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
  const artifacts = ACS_RECEIPT_ARTIFACTS.map((rel) => ({ ...fileEntry(rel), gzip9_bytes: zlib.gzipSync(fs.readFileSync(path.join(ROOT, rel)), { level: 9 }).length, shipped: true }));
  const measured = [];
  if (wasmGc && fs.existsSync(wasmGc)) {
    const b = fs.readFileSync(wasmGc);
    measured.push({ target: 'wasm-gc', sha256: sha(b), bytes: b.length, gzip9_bytes: zlib.gzipSync(b, { level: 9 }).length, shipped: false, note: 'size comparison only; would need CSP wasm-unsafe-eval' });
  }
  const machineGaps = proofs.filter((p) => p.machine_int !== 'proved').map((p) => p.function);
  const notCovered = NOT_COVERED.map((x) => x.replace('MACHINE_INT_PLACEHOLDER', machineGaps.length
    ? `${machineGaps.join(', ')} do not prove under the machine-int prelude (Z3 4.13.4 times out); they are math-int proven, and every value the kernel handles is tiny (counts <= 64, 200 * c + t <= 12,864, figures <= 1,000,000)`
    : 'none: every function also proved with Int32 overflow modeled'));
  const receipt = {
    schema: 'pilotlog-moonbit-receipt/1',
    subject: 'MoonBit rules kernel, slice 4: ACS progress for the student record',
    label: 'Prototype computation, not an FAA determination.',
    recorded_at_utc: new Date().toISOString(),
    toolchain: toolVersions(),
    commands: ['scripts/build-moonbit-acs.sh', 'moon test --target js|wasm-gc|native --deny-warn', 'moon prove (math-int prelude)', 'node scripts/moonbit-mlw-audit.mjs moonbit/rules/acs/acs.proof.mlw', 'MOON_PROVE_PRELUDE_OVERRIDE=~/.moon/lib/prelude_proof_machine_int moon prove', 'moon build --target js --release', 'npm test'],
    verdict: {
      math_int_prelude: { result: math.result, ...math.summary },
      machine_int_prelude: { result: machine.result, ...machine.summary },
    },
    whyml_audit: { tool: 'scripts/moonbit-mlw-audit.mjs', snapshot: 'moonbit/rules/acs/acs.proof.mlw', findings: auditFindings, compiler_bug: 'moon 0.1.20261126 emits a parenthesized right operand of && without its parentheses (A && (B || C) becomes A /\\ B \\/ C, which Why3 reads as (A /\\ B) \\/ C; A && (B → C) becomes (A /\\ B) -> C)', note: 'Before this PR the emitted WhyML had 3 findings: is_pct (as in slice 3) and the two implications in figs_ok, which made the per-area statement of area_slot / checked_acs an implication chain weaker than written. Both implications (comp_means_all, all_means_comp) and the disjunction (pct_cases) are now their own predicates and re-proved; checked_acs needed three extra proof_assert steps (no runtime code changed; the compiled JS is byte-identical)' },
    proven: proofs,
    tested: TESTED,
    not_covered: notCovered,
    sources: ACS_RECEIPT_SOURCES.map(fileEntry),
    artifacts,
    measured_not_shipped: measured,
  };
  fs.writeFileSync(path.join(ROOT, 'docs/moonbit-acs-receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
  const md = [
    '# MoonBit rules kernel receipt: ACS progress',
    '',
    '> **Prototype computation, not an FAA determination.** Counts over the ACS task marks a student or instructor recorded; it does not say a task was flown to standard or that anyone is ready for anything.',
    '',
    `Generated by \`scripts/build-moonbit-acs.sh\` at ${receipt.recorded_at_utc}. Machine-readable twin: [moonbit-acs-receipt.json](moonbit-acs-receipt.json). \`test/moonbit-acs.test.mjs\` fails if any hash below drifts from the committed files. Track overview: [moonbit-rules-kernel.md](moonbit-rules-kernel.md).`,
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
    'Table: up to 64 tasks in up to 16 non-empty areas (the FAA-S-ACS-6C ASEL table is 45 tasks in 11 areas, held as data in JS and checked against the published list by tests). A task mark is 0 not started, 1 introduced, 2 proficient.',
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
  fs.writeFileSync(path.join(ROOT, 'docs/moonbit-acs-receipt.md'), md);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main();
