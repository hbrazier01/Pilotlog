/**
 * Post-Flight Debrief (no database): ACS reference, rule extractor, extractor interface/normalization,
 * confirm-before-save in the entry sanitizer, speech fallback, page rendering, and a browser run of the
 * page (skipped when no local Chrome is available, e.g. CI with PUPPETEER_SKIP_DOWNLOAD).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { DEBRIEF_ACS_TASKS, DEBRIEF_ACS_SKILLS, SHORT_LABELS, ACS_DOC } from '../public/js/debrief/acs-ref.js';
import {
  createRuleExtractor, extractDebrief, normalizeDraft, buildRemarks, toEntryPayload, isObservational,
  OBSERVATION_RULES, MANEUVER_RULES, EXTRACTOR_ID, REMARKS_MAX, normalizeText,
} from '../public/js/debrief/extractor.js';
import { speechSupport, createDictation, FALLBACK_MESSAGES } from '../public/js/debrief/speech.js';
import { sanitizeEntry, createEntry, readCockpitEntries } from '../pilotlog-cli/src/lib/cockpit/entries.mjs';
import { sanitizeDebriefMeta, CONFIRM_REQUIRED } from '../pilotlog-cli/src/lib/debrief/entryMeta.mjs';
import { renderDebriefPage, saveMode, DEBRIEF_CSP } from '../pilotlog-cli/src/lib/debrief/debriefPage.mjs';
import { PPL_ASEL_ACS, acsTaskId } from '../pilotlog-cli/src/lib/checkride/acs.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { renderLogbookPage } from '../pilotlog-cli/src/lib/cockpit/pages.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const X = (t) => extractDebrief(t, { today: '2026-11-30' });
const codes = (d) => d.maneuvers.map((m) => m.code);
const obs = (d) => d.observations.map((o) => `${o.id}:${o.code}:${o.standard?.id ?? '-'}`);

// ── ACS reference ───────────────────────────────────────────────────────────
test('every ACS title and standard the debrief uses is verbatim FAA-S-ACS-6C (checked against the PDF excerpt)', () => {
  const rows = fs.readFileSync(path.join(HERE, 'fixtures/acs6c-debrief-excerpt.tsv'), 'utf8').split('\n')
    .filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  const ref = { task: {}, skill: {} };
  for (const [k, c, t] of rows) ref[k][c] = t;
  assert.equal(ACS_DOC, 'FAA-S-ACS-6C');
  for (const [c, t] of Object.entries(DEBRIEF_ACS_TASKS)) assert.equal(t, ref.task[c], `task ${c} title drifted from ACS-6C`);
  for (const [c, t] of Object.entries(DEBRIEF_ACS_SKILLS)) assert.equal(t, ref.skill[c], `skill ${c} drifted from ACS-6C`);
  assert.equal(Object.keys(ref.task).length, Object.keys(DEBRIEF_ACS_TASKS).length);
  assert.equal(Object.keys(ref.skill).length, Object.keys(DEBRIEF_ACS_SKILLS).length);
});

test('debrief task codes are real ASEL tasks, every skill belongs to a listed task, every task has a short label', () => {
  const asel = new Set(PPL_ASEL_ACS.flatMap((a) => a.tasks.map(([l]) => acsTaskId(a.area, l))));
  for (const c of Object.keys(DEBRIEF_ACS_TASKS)) { assert.ok(asel.has(c), `${c} not ASEL`); assert.ok(SHORT_LABELS[c], `${c} label`); }
  for (const s of Object.keys(DEBRIEF_ACS_SKILLS)) assert.ok(DEBRIEF_ACS_TASKS[s.replace(/\.S\d+$/, '')], s);
});

test('every observation rule points at a known task and a standard of that same task', () => {
  const check = (code, std, id) => {
    assert.ok(DEBRIEF_ACS_TASKS[code], `${id}: ${code}`);
    if (std) { assert.ok(DEBRIEF_ACS_SKILLS[std], `${id}: ${std}`); assert.ok(std.startsWith(code + '.'), `${id}: ${std} ≠ ${code}`); }
  };
  for (const r of OBSERVATION_RULES) {
    if (r.landing) for (const [c, s] of Object.entries(r.landing)) check(c, `${c}.${s}`, r.id);
    if (r.ctx) for (const [c, s] of r.ctx) check(c, s, r.id);
    if (r.fallback) check(r.fallback[0], r.fallback[1], r.id);
    if (r.code) check(r.code, r.std, r.id);
    assert.ok(isObservational(r.text.replace('{task}', 'x')), `${r.id} text reads like a grade`);
  }
  for (const r of MANEUVER_RULES) assert.ok(DEBRIEF_ACS_TASKS[r.code] || ['LANDING', 'TAKEOFF', 'STALL'].includes(r.code), r.code);
});

// ── rule extractor ──────────────────────────────────────────────────────────
test('extractor: landing phrases → PA.IV.B observations with the matching standard', () => {
  const d = X('Pattern work. I floated the landing, ballooned the next one, then bounced it. Came in high on final once.');
  assert.deepEqual(codes(d), ['PA.III.B', 'PA.IV.B']);
  assert.deepEqual(obs(d), ['float:PA.IV.B:PA.IV.B.S10', 'balloon:PA.IV.B:PA.IV.B.S9', 'bounce:PA.IV.B:PA.IV.B.S9', 'high-final:PA.IV.B:PA.IV.B.S6']);
  assert.equal(d.observations[0].text, 'Floated in the flare');
  assert.match(d.observations[0].standard.text, /^Touch down at a proper pitch attitude, within 400 feet/);
  assert.deepEqual(d.observations[0].evidence, ['floated']);
});

test('extractor: "lost altitude" resolves to the maneuver being flown', () => {
  assert.deepEqual(obs(X('Steep turns, lost altitude in the steep turn to the left.')), ['altitude:PA.V.A:PA.V.A.S5']);
  assert.deepEqual(obs(X('Did slow flight and lost about 100 feet.')), ['altitude:PA.VII.A:PA.VII.A.S5']);
  assert.deepEqual(obs(X('Turns around a point. Lost 200 ft on the second one.')), ['altitude:PA.V.B:PA.V.B.S7'], 'falls back to the previous sentence');
  assert.deepEqual(obs(X('Lost some altitude.')), [], 'no maneuver context → nothing invented');
  const d = X('Steep turns: lost 150 feet on the left one, overshot the rollout, and over-banked on the right.');
  assert.deepEqual(obs(d), ['altitude:PA.V.A:PA.V.A.S5', 'rollout:PA.V.A:PA.V.A.S5', 'bank:PA.V.A:PA.V.A.S5']);
  assert.equal(d.observations[0].text, 'Altitude drifted during steep turns');
});

test('extractor: crosswind landing vs crosswind leg; short/soft field resolution', () => {
  const xw = X('The crosswind got tricky and I drifted off the centerline on the landing.');
  assert.deepEqual(codes(xw), ['PA.IV.B']);
  assert.deepEqual(obs(xw), ['xwind:PA.IV.B:PA.IV.B.S8']);
  assert.deepEqual(codes(X('Turned crosswind a little early.')), ['PA.III.B']);
  assert.deepEqual(codes(X('Short field landings and soft field takeoffs.')), ['PA.IV.C', 'PA.IV.F']);
  assert.deepEqual(codes(X('Practiced short field today.')), ['PA.IV.E', 'PA.IV.F']);
  assert.deepEqual(obs(X('Short field landings, landed long on the second.')), ['float:PA.IV.F:PA.IV.F.S10']);
  assert.deepEqual(codes(X('Normal landings and a short field takeoff.')), ['PA.IV.B', 'PA.IV.E']);
});

test('extractor: stalls, slow flight, emergencies, hood, radio, ground ops', () => {
  const st = X('Power off stalls and power on stalls, recovered a little late on the power on.');
  assert.deepEqual(codes(st), ['PA.VII.B', 'PA.VII.C']);
  assert.deepEqual(obs(st), ['late-recovery:PA.VII.C:PA.VII.C.S7']);
  assert.deepEqual(codes(X('Did some stalls.')), ['PA.VII.B', 'PA.VII.C']);
  assert.deepEqual(obs(X('Slow flight, the stall horn went off twice.')), ['stall-horn:PA.VII.A:PA.VII.A.S4']);
  assert.deepEqual(codes(X('Slow flight with the stall horn chirping')), ['PA.VII.A'], 'stall horn is not a stall');
  assert.deepEqual(obs(X('Simulated engine failure, picked the field late and was fast for best glide.')),
    ['field-late:PA.IX.B:PA.IX.B.S3', 'glide-speed:PA.IX.B:PA.IX.B.S1']);
  assert.deepEqual(codes(X('Simulated engine failure into a forced landing')), ['PA.IX.B'], 'a forced landing is not a normal landing');
  assert.deepEqual(obs(X('Hood work, I fixated on the attitude indicator.')), ['scan:PA.VIII.A:PA.VIII.A.S1']);
  assert.deepEqual(obs(X('Stumbled over my radio calls and forgot the readback.')), ['radio:PA.III.A:PA.III.A.S2', 'readback:PA.III.A:PA.III.A.S3']);
  assert.deepEqual(obs(X('Taxied too fast and rode the brakes, then rushed the run-up.')), ['taxi:PA.II.D:PA.II.D.S6', 'checklist:PA.II.F:PA.II.F.S2']);
  assert.deepEqual(obs(X('On the takeoff I needed more right rudder.')), ['rudder:PA.IV.A:PA.IV.A.S14']);
  assert.deepEqual(obs(X('Pattern altitude was high on downwind, overshot the turn to final.')), ['pattern-altitude:PA.III.B:PA.III.B.S5', 'overshoot-final:PA.III.B:PA.III.B.S3']);
});

test('extractor: negation suppresses an observation ("didn\'t balloon", "no bounce")', () => {
  const d = X("Landings were good, I didn't balloon, no bounce, and I never floated. Steep turns, didn't lose any altitude.");
  assert.deepEqual(d.observations, []);
  assert.deepEqual(codes(d), ['PA.IV.B', 'PA.V.A']);
  assert.deepEqual(d.strengths.map((s) => s.code), ['PA.IV.B']);
  assert.deepEqual(X('The landing was not good').strengths, [], 'negated praise is not a strength');
});

test('extractor: strengths only for maneuvers without a squawk', () => {
  const d = X('Steep turns were solid. Landings were smooth but I floated the last one. Radio calls felt good.');
  assert.deepEqual(d.strengths.map((s) => s.code), ['PA.III.A', 'PA.V.A']);
});

test('extractor: entry fields (hours in words, landings, airports, solo, night)', () => {
  assert.equal(X('one point four hours').entry.totalTime, 1.4);
  assert.equal(X('point eight hours').entry.totalTime, 0.8);
  assert.equal(X('flew 2.1 hrs').entry.totalTime, 2.1);
  assert.equal(X('about an hour and a half').entry.totalTime, 1.5);
  assert.equal(X('an hour in the pattern').entry.totalTime, 1);
  assert.equal(X('99 hours').entry.totalTime, null);
  assert.equal(X('five touch and goes').entry.dayLandings, 5);
  assert.equal(X('3 touch-and-goes and 2 full stops').entry.dayLandings, 5);
  assert.equal(X('six landings').entry.dayLandings, 6);
  const n = X('Night flight, three full stops.');
  assert.equal(n.entry.nightLandings, 3); assert.equal(n.entry.dayLandings, null);
  const r = X('KAPA to KCOS and back to KAPA, 1.9 hours, solo.');
  assert.deepEqual([r.entry.from, r.entry.to, r.entry.solo], ['KAPA', 'KAPA', true]);
  assert.equal(X('I did not solo today').entry.solo, false);
  assert.equal(extractDebrief('pattern', { homeAirport: 'KXYZ' }).entry.from, 'KXYZ');
  assert.equal(X('x').entry.date, '2026-11-30');
});

test('extractor is deterministic and its id is recorded', () => {
  const t = 'Steep turns, lost 150 feet. Pattern work, 4 touch and goes, floated the first landing. 1.3 hours.';
  assert.deepEqual(X(t), X(t));
  assert.equal(X(t).extractor, EXTRACTOR_ID);
  assert.equal(createRuleExtractor().id, 'rules-v1');
  assert.ok(normalizeText('Touch-N-Go and a GO-AROUND').includes('touch and go and a go around'));
});

test('observations are phrased as observations, never grades', () => {
  const t = 'Floated, ballooned, bounced, landed flat, hard landing, fast on final, slow on final, high on final, low on final, crosswind was hard. ' +
    'Steep turns lost 200 feet, overshot the rollout. Slow flight stall horn went off, lost my heading. Power on stalls late recovery, secondary stall. ' +
    'Pattern altitude was high, wide downwind, lost sight of the traffic, overshot final. Tongue-tied on the radio, missed the readback. ' +
    'Taxied too fast, crossed the hold short line, forgot the checklist. Engine failure, picked the field late, fast for best glide, undershot the field. ' +
    'Hood, fixated. Unusual attitudes, pulled before rolling.';
  const d = X(t);
  assert.ok(d.observations.length >= 20, `only ${d.observations.length}`);
  for (const o of d.observations) {
    assert.ok(isObservational(o.text), o.text);
    assert.doesNotMatch(o.text, /\b(fail|unsat|grade|score|poor|bad|pass|satisfactory|needs improvement)\b/i);
  }
  assert.ok(d.remarks.length <= REMARKS_MAX);
});

// ── extractor interface: a swapped-in extractor is still constrained ────────
test('normalizeDraft: a different extractor can be plugged in, and its output is validated', () => {
  const fakeModel = {
    id: 'model-x',
    extract: () => ({
      maneuvers: [{ code: 'PA.V.A', evidence: ['steep'] }, { code: 'PA.Z.Z', evidence: ['made up'] }, { code: 'PA.IV.B' }],
      observations: [
        { id: 'a', code: 'PA.V.A', text: 'Altitude drifted 150 ft in the left turn', standard: 'PA.V.A.S5' },
        { id: 'b', code: 'PA.V.A', text: 'Unsatisfactory steep turn', standard: 'PA.V.A.S5' },
        { id: 'c', code: 'PA.IV.B', text: 'Floated', standard: 'PA.V.A.S5' },
        { id: 'd', code: 'PA.Q.Q', text: 'Invented task' },
        { id: 'e', code: 'PA.VII.A', text: 'x'.repeat(400) },
      ],
      strengths: [{ code: 'PA.V.A' }, { code: 'PA.IV.B' }, { code: 'PA.XI.A' }],
      entry: { date: 'yesterday', totalTime: 30, from: 'kapa', to: '<script>', solo: 'yes', dayLandings: 4 },
    }),
  };
  const d = extractDebrief('anything', { extractor: fakeModel });
  assert.equal(d.extractor, 'model-x');
  assert.deepEqual(codes(d), ['PA.IV.B', 'PA.V.A', 'PA.VII.A'], 'unknown codes dropped; an observation adds its task');
  assert.deepEqual(d.observations.map((o) => o.id), ['a', 'c', 'e'], 'grade-phrased and unknown-task observations dropped');
  assert.equal(d.observations[1].standard, null, 'a standard from another task is dropped');
  assert.equal(d.observations[2].text.length, 160);
  assert.deepEqual(d.strengths, [], 'strengths for maneuvers with squawks or not flown are dropped');
  assert.deepEqual(d.entry, { date: '', totalTime: null, from: 'KAPA', to: 'KAPA', solo: false, dayLandings: 4, nightLandings: null });
  assert.equal(d.unsigned, true);
  assert.equal(normalizeDraft(null).maneuvers.length, 0);
});

test('buildRemarks: deterministic, ≤ 500 chars, lists flown / went well / work on / ACS codes', () => {
  const d = X('Steep turns were solid. Pattern work, floated the landing.');
  assert.equal(d.remarks, 'Flew: Pattern, Landings, Steep turns. Went well: steep turns. Work on next time: floated in the flare. ACS III.B, IV.B, V.A.');
  const big = { maneuvers: Object.keys(DEBRIEF_ACS_TASKS).map((code) => ({ code })), strengths: [], observations: Array.from({ length: 30 }, () => ({ text: 'Altitude drifted during steep turns' })) };
  const r = buildRemarks(big);
  assert.ok(r.length <= REMARKS_MAX && r.endsWith('…'));
  assert.equal(buildRemarks({ maneuvers: [], observations: [], strengths: [] }), 'Post-flight debrief.');
});

// ── confirm-before-save + unsigned ──────────────────────────────────────────
test('toEntryPayload: unconfirmed by default, source debrief, no transcript, no signature fields', () => {
  const d = X('1.2 hours. Steep turns, lost 150 feet. Solo. 3 landings.');
  const p = toEntryPayload(d);
  assert.equal(p.confirmed, false);
  assert.equal(p.source, 'debrief');
  assert.ok(!('transcript' in p) && !JSON.stringify(p).includes('lost 150 feet'), 'transcript stays on the device');
  assert.deepEqual([p.solo, p.dual, p.dayLandings], [1.2, 0, 3]);
  assert.equal(toEntryPayload(d, { confirmed: true }).confirmed, true);
  assert.equal(toEntryPayload(d, { confirmed: 'yes' }).confirmed, false);
  assert.ok(!/sign|cfi|instructor|endorse/i.test(Object.keys(p).join(' ') + Object.keys(p.debrief).join(' ')));
});

test('sanitizeEntry: a debrief entry needs confirmed === true; metadata re-validated; unsigned; source is immutable', () => {
  const base = { date: '2026-11-30', totalTime: 1.3, remarks: 'r', source: 'debrief' };
  assert.throws(() => sanitizeEntry(base), new RegExp(CONFIRM_REQUIRED));
  assert.throws(() => sanitizeEntry({ ...base, confirmed: 'true' }), new RegExp(CONFIRM_REQUIRED));
  assert.throws(() => sanitizeEntry({ ...base, confirmed: 1 }), new RegExp(CONFIRM_REQUIRED));
  assert.throws(() => sanitizeEntry({ ...base, source: 'paper_import', confirmed: true }), /unknown entry source/);
  const out = sanitizeEntry({ ...base, confirmed: true, cfiSignature: 'x', signedBy: 'CFI', instructorSignature: 'y', endorsement: 'z', signed: true,
    debrief: { extractor: 'rules-v1', acsTasks: ['PA.V.A', 'PA.NOPE', 'PA.V.A'], strengths: ['PA.V.A', 'PA.XI.A'],
      observations: [{ code: 'PA.V.A', text: 'Altitude drifted', standard: 'PA.V.A.S5' }, { code: 'PA.IV.B', text: 'Failed the landing' },
        { code: 'PA.IV.B', text: 'Floated', standard: 'PA.V.A.S5' }] } });
  assert.equal(out.source, 'debrief');
  assert.ok(!('confirmed' in out));
  for (const k of ['cfiSignature', 'signedBy', 'instructorSignature', 'endorsement', 'signed']) assert.ok(!(k in out), k);
  assert.deepEqual(out.debrief, { extractor: 'rules-v1', acsTasks: ['PA.V.A', 'PA.IV.B'], strengths: ['PA.V.A'], reviewedByStudent: true, unsigned: true,
    observations: [{ code: 'PA.V.A', text: 'Altitude drifted', standard: 'PA.V.A.S5' }, { code: 'PA.IV.B', text: 'Floated', standard: null }] });
  // manual entries are unchanged; partial updates cannot set or change the source
  assert.deepEqual(sanitizeEntry({ date: '2026-11-30', totalTime: 1 }), { date: '2026-11-30', totalTime: 1 });
  assert.deepEqual(sanitizeEntry({ remarks: 'edit', source: 'debrief', debrief: { acsTasks: ['PA.V.A'] } }, { partial: true }), { remarks: 'edit' });
  assert.deepEqual(sanitizeDebriefMeta('junk'), { extractor: 'unknown', acsTasks: [], observations: [], strengths: [], reviewedByStudent: true, unsigned: true });
});

test('file-backed create path: an unconfirmed debrief entry writes nothing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-debrief-'));
  assert.throws(() => createEntry(dir, { date: '2026-11-30', totalTime: 1, source: 'debrief' }));
  assert.deepEqual(readCockpitEntries(dir), []);
  const e = createEntry(dir, { ...toEntryPayload(X('1.0 hours, steep turns.'), { confirmed: true }), date: '2026-11-30' });
  assert.equal(e.source, 'debrief'); assert.equal(e.debrief.unsigned, true); assert.equal(readCockpitEntries(dir).length, 1);
});

// ── speech capture + fallback ───────────────────────────────────────────────
test('speech: unsupported or insecure → no dictation (typed fallback), with a message for each case', () => {
  assert.deepEqual(speechSupport({}), { voice: false, reason: 'unsupported' });
  assert.deepEqual(speechSupport(null), { voice: false, reason: 'unsupported' });
  assert.deepEqual(speechSupport({ webkitSpeechRecognition: class {}, isSecureContext: false }), { voice: false, reason: 'insecure' });
  assert.deepEqual(speechSupport({ SpeechRecognition: class {}, isSecureContext: true }), { voice: true });
  assert.equal(createDictation({}), null);
  for (const k of ['unsupported', 'insecure', 'mic-denied', 'error']) assert.match(FALLBACK_MESSAGES[k], /type/i);
});

test('speech: dictation streams text, restarts after a pause, stops on the cap, and falls back when the mic is denied', () => {
  const made = [];
  class FakeRec { constructor() { made.push(this); } start() { this.started = true; } stop() { this.stopped = true; } }
  const timers = [];
  let clock = 0;
  const texts = [], states = [], errors = [];
  const d = createDictation({ webkitSpeechRecognition: FakeRec, isSecureContext: true }, {
    onText: (t, m) => texts.push([t, m.interim]), onState: (s) => states.push(s), onError: (e) => errors.push(e),
    maxMs: 60000, now: () => clock, setTimer: (f, ms) => { timers.push([f, ms]); return timers.length; }, clearTimer: () => {},
  });
  d.start('Earlier words');
  assert.equal(d.active, true); assert.deepEqual(states, ['listening']);
  assert.equal(made[0].continuous, true); assert.equal(made[0].interimResults, true);
  const res = (arr, idx = 0) => ({ resultIndex: idx, results: arr.map(([t, f]) => Object.assign([{ transcript: t }], { isFinal: f })) });
  made[0].onresult(res([['steep turns', false]]));
  made[0].onresult(res([['steep turns were solid', true]]));
  assert.deepEqual(texts.at(-2), ['Earlier words steep turns', true]);
  assert.deepEqual(texts.at(-1), ['Earlier words steep turns were solid', false]);
  clock = 20000; made[0].onend();               // browser ended the session after a pause → restart
  assert.equal(made.length, 2); assert.equal(d.active, true);
  timers[0][0]();                               // 60 s cap
  assert.equal(d.active, false); assert.deepEqual(states, ['listening', 'idle']);
  assert.equal(made.length, 2);
  // mic denied
  const d2 = createDictation({ SpeechRecognition: FakeRec }, { onError: (e) => errors.push(e), onState: (s) => states.push(s), setTimer: () => 1, clearTimer: () => {} });
  d2.start(); made.at(-1).onerror({ error: 'not-allowed' });
  assert.deepEqual(errors, ['mic-denied']); assert.equal(d2.active, false);
});

// ── page ────────────────────────────────────────────────────────────────────
const STUDENT = { demo: false, user: { name: 'STUDENT PILOT', initials: 'SP', role: 'R', account: { signedIn: true } }, settings: { homeAirport: 'KAPA' } };
test('page: save modes (signed-in student / signed out / legacy closed), confirm control, no inline script, unsigned', () => {
  assert.equal(saveMode(STUDENT), 'student');
  assert.equal(saveMode({ demo: true, user: { account: { signedIn: false } } }), 'signin');
  assert.equal(saveMode({ demo: false, user: { name: 'P' } }), 'closed');
  const h = renderDebriefPage(esc, STUDENT);
  for (const id of ['ptt', 'scope', 'transcript', 'fallback', 'process', 'sheet', 'maneuvers', 'squawks', 'strengths', 'remarks', 'confirm', 'save'])
    assert.ok(h.includes(`id="${id}"`), id);
  assert.match(h, /id="save" disabled/);
  assert.match(h, /<input type="checkbox" id="confirm">/);
  assert.match(h, /data-save="student"/);
  assert.match(h, /UNSIGNED<small>STUDENT ENTRY/);
  assert.match(h, /OBSERVATIONS, NOT GRADES/);
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(h), 'no inline scripts');
  assert.match(h, /<script type="module" src="\/js\/debrief\/debrief.js">/);
  assert.ok(!/signature|signed by/i.test(h), 'no signature shown');
  assert.match(h, /class="on" href="\/cockpit\/debrief"/);
  const out = renderDebriefPage(esc, { demo: true, user: { name: 'J', initials: 'J', role: 'R', account: { signedIn: false } } });
  assert.match(out, /data-save="signin"/); assert.match(out, /id="confirm" disabled/); assert.match(out, /href="\/signin">Sign in<\/a> to save/);
  const legacy = renderDebriefPage(esc, { demo: false, user: { name: 'P', initials: 'P', role: 'R' } });
  assert.match(legacy, /data-save="closed"/); assert.match(legacy, /Saving is disabled until student accounts launch/);
  assert.match(DEBRIEF_CSP, /script-src 'self'(;|$)/);
  assert.ok(!DEBRIEF_CSP.includes("'unsafe-eval'") && !/script-src[^;]*unsafe-inline/.test(DEBRIEF_CSP));
});

test('logbook marks debrief entries DEBRIEF · UNSIGNED (manual entries unchanged)', () => {
  const h = renderLogbookPage(esc, { entries: [
    { id: 'a'.repeat(16), date: '2026-11-30', totalTime: 1.2, remarks: 'Flew: Steep turns.', source: 'debrief' },
    { id: 'b'.repeat(16), date: '2026-11-29', totalTime: 1.0, remarks: 'manual' }] });
  assert.equal((h.match(/DEBRIEF · UNSIGNED/g) || []).length, 1);
});

test('GET /cockpit/debrief (legacy mode) serves the page with a strict CSP and mic permission; JS modules are served', async () => {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.join(ROOT, 'public/js')));
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-db-')), readEntries: () => [], escapeHtml: esc });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const r = await fetch(base + '/cockpit/debrief');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-security-policy'), DEBRIEF_CSP);
    assert.equal(r.headers.get('permissions-policy'), 'microphone=(self)');
    assert.match(await r.text(), /data-save="closed"/);
    for (const f of ['debrief.js', 'extractor.js', 'acs-ref.js', 'speech.js']) assert.equal((await fetch(`${base}/js/debrief/${f}`)).status, 200, f);
  } finally { await new Promise((r) => srv.close(r)); }
});

test('public repo hygiene: debrief files hardcode no tail numbers (and no private terms from PILOTLOG_PRIVATE_TERMS)', () => {
  const files = ['public/js/debrief/acs-ref.js', 'public/js/debrief/extractor.js', 'public/js/debrief/speech.js', 'public/js/debrief/debrief.js',
    'pilotlog-cli/src/lib/debrief/debriefPage.mjs', 'pilotlog-cli/src/lib/debrief/entryMeta.mjs', 'scripts/debrief-shots.mjs'];
  for (const f of files) {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!/\bN\d{1,5}[A-Z]{0,2}\b/.test(s.replace(/N12345/g, '')), `${f}: tail number`);
    // Private terms (people, clubs) are supplied locally, never committed: PILOTLOG_PRIVATE_TERMS="a,b,c"
    for (const term of (process.env.PILOTLOG_PRIVATE_TERMS || '').split(',').map((t) => t.trim()).filter(Boolean))
      assert.ok(!s.toLowerCase().includes(term.toLowerCase()), `${f}: private term`);
  }
});

// ── browser: fallback + confirm-before-save, end to end in Chrome ───────────
let puppeteer = null;
try { puppeteer = (await import('puppeteer')).default; } catch { /* not installed */ }
async function launch() {
  if (!puppeteer || process.env.PUPPETEER_SKIP_DOWNLOAD) return null;
  try { return await puppeteer.launch({ args: ['--no-sandbox'] }); } catch { return null; }
}
const browser = await launch();
const browserTest = browser ? test : test.skip;
test.after(async () => { if (browser) await browser.close(); });

browserTest('browser: no Speech API → typed fallback; nothing is POSTed until the student confirms; one POST with confirmed:true', async () => {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.join(ROOT, 'public/js')));
  const posts = [];
  app.post('/api/cockpit/entries', (req, res) => { posts.push(req.body); res.status(201).json({ id: 'c'.repeat(16), ...req.body }); });
  const user = { name: 'STUDENT PILOT', initials: 'SP', role: 'R', account: { signedIn: true } };
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-dbb-')), readEntries: () => [], escapeHtml: esc,
    accounts: { loadContext: async () => ({ demo: false, entries: [], user, settings: { homeAirport: 'KAPA' } }) } });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) errors.push(`${r.status()} ${r.url()}`); });
  try {
    await page.evaluateOnNewDocument(() => { window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined; });
    await page.goto(`http://127.0.0.1:${srv.address().port}/cockpit/debrief`, { waitUntil: 'networkidle0' });
    assert.equal(await page.$eval('#fallback', (e) => e.classList.contains('show')), true);
    assert.match(await page.$eval('#fallback', (e) => e.textContent), /isn't available in this browser/);
    assert.equal(await page.$eval('#pttLabel', (e) => e.textContent), 'TYPE IT');
    await page.click('#ptt');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'transcript');
    await page.type('#transcript', 'One point two hours. Steep turns, lost 150 feet on the left one. Pattern work, 3 touch and goes, floated the first landing.');
    await page.click('#process');
    assert.equal(await page.$eval('#sheetWrap', (e) => e.classList.contains('show')), true);
    assert.deepEqual(await page.$$eval('#maneuvers code', (els) => els.map((e) => e.textContent)), ['III.B', 'IV.B', 'V.A']);
    assert.equal(await page.$$eval('#squawks tr', (r) => r.length), 2);
    assert.equal(await page.$eval('#fTotal', (e) => e.value), '1.2');
    assert.equal(await page.$eval('#save', (e) => e.disabled), true, 'save disabled before confirm');
    await page.evaluate(() => document.getElementById('save').click()); // forced click while disabled
    assert.equal(posts.length, 0);
    // drop the second squawk, edit remarks, then confirm
    await page.click('#squawks tr:nth-child(2) .keep input');
    await page.click('#rebuild');
    await page.click('#confirm');
    assert.equal(await page.$eval('#save', (e) => e.disabled), false);
    await page.type('#fAircraft', 'X');                 // any edit after confirming clears the confirmation
    assert.equal(await page.$eval('#confirm', (e) => e.checked), false);
    assert.equal(await page.$eval('#save', (e) => e.disabled), true);
    await page.click('#confirm');
    await page.click('#save');
    await page.waitForFunction(() => /Saved to your logbook/.test(document.getElementById('saveMsg').textContent));
    assert.equal(posts.length, 1);
    const b = posts[0];
    assert.equal(b.confirmed, true); assert.equal(b.source, 'debrief'); assert.equal(b.totalTime, 1.2); assert.equal(b.dayLandings, 3);
    assert.deepEqual(b.debrief.observations.map((o) => o.code), ['PA.V.A']);
    assert.ok(!('transcript' in b) && !JSON.stringify(b).includes('lost 150 feet on the left one'), 'transcript not sent');
    assert.match(b.remarks, /^Flew: Pattern, Landings, Steep turns\. Work on next time: altitude drifted during steep turns\./);
    assert.equal(await page.$eval('#confirm', (e) => e.disabled), true, 'cannot double-save');
    assert.deepEqual(errors, []);
  } finally { await page.close(); await new Promise((r) => srv.close(r)); }
});
