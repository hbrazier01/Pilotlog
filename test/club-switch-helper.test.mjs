/**
 * Club Switch Helper (student transition packet): aggregation, sim detection, provenance labels, §61.109(a) snapshot,
 * packet export (Markdown / JSON / CSV), page rendering (sample vs signed-in, escaping, print CSS) and security headers.
 * No database or network needed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { summarizeHours, aircraftBreakdown, minimumsSnapshot, buildHandoff, isSimEntry, verificationOf, sampleHandoffEntries, localDate } from '../pilotlog-cli/src/lib/handoff/summary.mjs';
import { renderHandoffPage, HANDOFF_CSP, HANDOFF_HEADERS, storageScope, jsonIsland } from '../pilotlog-cli/src/lib/handoff/handoffPage.mjs';
import { buildPacket, toMarkdown, toCSV, toJSON, normalizeState, writtenExpiry, TRANSITION_ITEMS, DOC_ITEMS } from '../public/js/handoff/packet.js';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { evaluate61109a } from '../pilotlog-cli/src/lib/checkride/index.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const E = [
  { id: 'a1', date: '2026-05-01', aircraftId: 'n0000a', totalTime: 1.5, dual: 1.5, dayLandings: 4, night: 0, xc: 0 },
  { id: 'a2', date: '2026-06-01', aircraftId: 'N0000A', totalTime: 1.2, solo: 1.2, pic: 1.2, dayLandings: 3 },
  { id: 'a3', date: '2026-07-01', aircraftId: 'N0000A', totalTime: 1.4, dual: 1.4, night: 1.4, nightLandings: 5, nightTakeoffs: 5, simulatedInstrument: 0.3 },
  { id: 'b1', date: '2026-08-15', aircraftId: 'N0000B', aircraftType: 'PA-28-181', totalTime: 1.1, dual: 1.1, xc: 1.1, dayLandings: 2, source: 'paper_import' },
  { id: 's1', date: '2026-09-01', aircraftId: 'SIM AATD', totalTime: 2.0, dual: 2.0, simulatedInstrument: 2.0 },
  { id: 's2', date: '2026-09-02', aircraftId: 'Redbird FMX', totalTime: 1.0, dual: 1.0 },
  { id: 'x1', date: '2026-04-01', totalTime: 0.8, dual: 0.8, dayLandings: 1, cfiSigned: true },
];

test('sim detection: device prefixes only, never a substring of a tail number', () => {
  for (const id of ['SIM', 'sim-1', 'FTD 7', 'AATD', 'BATD-2', 'PCATD', 'Redbird FMX', 'FFS']) assert.equal(isSimEntry({ aircraftId: id }), true, id);
  for (const id of ['N0000A', 'NSIM12', 'N123SM', '', 'SIMMONS?']) assert.equal(isSimEntry({ aircraftId: id }), false, id);
  assert.equal(isSimEntry({ aircraftId: 'N1', device: true }), true);
});

test('provenance: only an explicit marker is CFI-signed; imports/debriefs are imported; the rest student-entered', () => {
  assert.equal(verificationOf({ cfiSigned: true }), 'cfi_signed');
  assert.equal(verificationOf({ verification_status: 'cfi_signed' }), 'cfi_signed');
  assert.equal(verificationOf({ source: 'paper_import' }), 'imported');
  assert.equal(verificationOf({ source: 'debrief' }), 'imported');
  assert.equal(verificationOf({ remarks: 'signed by CFI' }), 'student_entered');
});

test('summarizeHours: totals split aircraft vs device, landings, last flight, unverified count', () => {
  const s = summarizeHours(E);
  assert.equal(s.flightCount, 7);
  assert.equal(s.all.totalTime, 9);
  assert.deepEqual({ t: s.aircraft.totalTime, d: s.aircraft.dual, so: s.aircraft.solo, pic: s.aircraft.pic, n: s.aircraft.night, xc: s.aircraft.xc, si: s.aircraft.simulatedInstrument, dl: s.aircraft.dayLandings, nl: s.aircraft.nightLandings, f: s.aircraft.flights },
    { t: 6, d: 4.8, so: 1.2, pic: 1.2, n: 1.4, xc: 1.1, si: 0.3, dl: 10, nl: 5, f: 5 });
  assert.equal(s.device.totalTime, 3); assert.equal(s.device.flights, 2); assert.equal(s.simDetected, true);
  assert.equal(s.lastFlight, '2026-09-02'); assert.equal(s.lastAircraftFlight, '2026-08-15'); assert.equal(s.firstFlight, '2026-04-01');
  assert.deepEqual(s.verification, { cfi_signed: 1, imported: 1, student_entered: 5 });
  assert.equal(s.unverifiedCount, 6);
  // junk rows never throw or count as hours
  const j = summarizeHours([null, 'x', { totalTime: 'abc', dual: -3, date: 'nope' }]);
  assert.equal(j.flightCount, 1); assert.equal(j.all.totalTime, 0); assert.equal(j.lastFlight, null);
  assert.equal(summarizeHours(undefined).flightCount, 0);
});

test('aircraftBreakdown: groups case-insensitively, type from entry or own settings tail, devices last, never guessed', () => {
  const rows = aircraftBreakdown(E, { tailNumber: 'n0000a', aircraftLabel: 'DA40' });
  assert.deepEqual(rows.map((r) => r.aircraftId), ['N0000A', 'N0000B', '(not recorded)', 'SIM AATD', 'REDBIRD FMX']);
  const a = rows[0];
  assert.deepEqual({ h: a.hours, d: a.dual, s: a.solo, l: a.landings, f: a.flights, t: a.type, last: a.lastFlown }, { h: 4.1, d: 2.9, s: 1.2, l: 12, f: 3, t: 'DA40', last: '2026-07-01' });
  assert.equal(rows[1].type, 'PA-28-181');
  assert.equal(rows[2].type, '');
  assert.equal(rows[3].device, true); assert.equal(rows[3].type, 'Training device');
  assert.equal(aircraftBreakdown(E, null)[0].type, '', 'no settings tail → type not invented');
});

test('minimumsSnapshot reuses evaluate61109a on aircraft-only entries; device hours reported separately', () => {
  const snap = minimumsSnapshot(E, {}, { asOf: '2026-10-01T00:00:00Z' });
  const ref = evaluate61109a(E.filter((e) => !isSimEntry(e)), { asOf: '2026-10-01T00:00:00Z' });
  assert.equal(snap.items.length, Object.keys(ref.requirements).length);
  const total = snap.items.find((i) => i.key === 'totalTime');
  assert.equal(total.logged, ref.requirements.totalTime.actual); assert.equal(total.logged, 6);
  assert.equal(total.remaining, 34); assert.equal(total.required, 40);
  assert.equal(snap.deviceHoursExcluded, 3); assert.equal(snap.basis, 'aircraft-only entries');
  assert.equal(snap.metCount, ref.metCount);
  assert.ok(snap.cannotProve.some((c) => /Endorsements/.test(c)));
  // per-flight details from the checkride store are merged like the rest of PilotLog
  const withDetails = minimumsSnapshot(E, { a2: { towerFullStops: 3 } }, { asOf: '2026-10-01T00:00:00Z' });
  assert.equal(withDetails.items.find((i) => i.key === 'soloTowerOps').met, true);
});

test('buildHandoff: never contains endorsements derived from entries; provenance wording; sample flag; local date', () => {
  const h = buildHandoff({ entries: E, settings: { homeAirport: 'KXYZ', timeZone: 'America/Denver' }, asOf: '2026-12-01T03:00:00Z' });
  assert.equal(h.sample, false); assert.equal(h.homeAirport, 'KXYZ');
  assert.equal(h.generatedDate, '2026-11-30', 'date in the student\'s own zone, not UTC');
  assert.equal(localDate(new Date('2026-12-01T03:00:00Z'), 'Bad/Zone'), '2026-12-01');
  assert.match(h.provenance.summary, /6 of 7 entries are student-entered or imported/);
  assert.ok(!('endorsements' in h) && !('endorsementsAndDocs' in h), 'summary carries no endorsement data; only the student checklist does');
  assert.ok(buildPacket(h, {}).endorsementsAndDocs.every((i) => i.checked === false), 'nothing pre-ticked from logbook hours');
  assert.equal(buildHandoff({ entries: [] }).provenance.summary, 'No entries logged yet.');
});

test('checklists: normalizeState drops unknown ids, bad dates, bad classes; written test expiry = 24 calendar months', () => {
  const st = normalizeState({ checks: { studentCert: true, evil: true, medical: 'yes', __proto__: true }, dates: { medical: '2026-01-02', writtenTest: '<script>' }, medicalClass: '4th', newClub: 'x'.repeat(200), notes: 5 });
  assert.deepEqual(st.checks, { studentCert: true });
  assert.deepEqual(st.dates, { medical: '2026-01-02' });
  assert.equal(st.medicalClass, ''); assert.equal(st.newClub.length, 80); assert.equal(st.notes, '5');
  assert.equal(writtenExpiry('2025-03-10'), '2027-03-31');
  assert.equal(writtenExpiry('2024-12-31'), '2026-12-31');
  assert.equal(writtenExpiry('bad'), null);
  assert.ok(DOC_ITEMS.some((i) => i.id === 'soloXcEndorsement') && TRANSITION_ITEMS.some((i) => i.id === 'avionicsQuiz'));
});

test('packet export: Markdown / JSON / CSV carry hours, aircraft, CFI-to-verify labels and the 61.109 snapshot', () => {
  const summary = buildHandoff({ entries: E, settings: { tailNumber: 'N0000A', aircraftLabel: 'DA40' }, asOf: '2026-10-01T12:00:00Z' });
  const p = buildPacket(summary, { checks: { studentCert: true, flightCheckout: true }, dates: { writtenTest: '2025-03-10' }, medicalClass: '3rd', newClub: 'New Club', newAircraftType: 'PA-28-181' });
  assert.ok(p.endorsementsAndDocs.every((i) => i.verification === 'student-checked · CFI to verify'));
  assert.equal(p.endorsementsAndDocs.find((i) => i.id === 'writtenTest').expires, '2027-03-31');
  assert.equal(p.endorsementsAndDocs.find((i) => i.id === 'medical').medicalClass, '3rd');
  const md = toMarkdown(p);
  assert.match(md, /^# Student Transition Packet\n/);
  assert.match(md, /\| 6\.0 \| 4\.8 \| 1\.2 \| 1\.2 \| 1\.4 \| 1\.1 \| 0\.3 \| 10 \| 5 \| 5 \|/);
  assert.match(md, /\| N0000A \| DA40 \| 4\.1 \|/);
  assert.match(md, /Training-device time detected .*3\.0 hr in 2 session/);
  assert.match(md, /- \[x\] Student pilot certificate/);
  assert.match(md, /- \[ \] Solo cross-country endorsement/);
  assert.match(md, /- \[x\] Flight checkout/);
  assert.match(md, /CFI to verify/);
  assert.match(md, /Total flight time .*\| 40 hr \| 6 hr \| 34 hr \|/);
  assert.match(md, /Moving to: New Club · new aircraft type: PA-28-181/);
  assert.deepEqual(JSON.parse(toJSON(p)).hours.aircraft.totalTime, 6);
  const csv = toCSV(p);
  assert.match(csv, /^section,item,value,detail\r\n/);
  assert.match(csv, /hours,totalTime,6\.0,aircraft only/);
  assert.match(csv, /aircraft,N0000A,4\.1,DA40; 12 landings; 3 flights; last 2026-07-01/);
  assert.match(csv, /endorsements,Student pilot certificate,yes,student-checked · CFI to verify/);
});

test('CSV export neutralises spreadsheet formulas and quotes commas/quotes', () => {
  const summary = buildHandoff({ entries: [{ date: '2026-01-01', aircraftId: '=HYPERLINK("x")', totalTime: 1, dual: 1 }] });
  const csv = toCSV(buildPacket(summary, {}));
  assert.match(csv, /aircraft,"'=HYPERLINK\(""X""\)",1\.0/);
  assert.ok(!/(^|,)=HYPERLINK/m.test(csv));
});

test('sample logbook: fake IDs only, includes one training-device session', () => {
  const s = sampleHandoffEntries();
  assert.ok(s.every((e) => ['SMPL-A', 'SMPL-B', 'SIM-AATD'].includes(e.aircraftId)));
  assert.equal(s.filter(isSimEntry).length, 1);
});

test('storageScope: sample when signed out, opaque hash per student (never the raw id), local in legacy mode', () => {
  assert.equal(storageScope({ demo: true }), 'sample');
  assert.equal(storageScope({ user: { account: { signedIn: false } } }), 'sample');
  assert.equal(storageScope({}), 'local');
  const a = storageScope({ user: { account: { signedIn: true, studentId: 'st_aaaa' } } });
  const b = storageScope({ user: { account: { signedIn: true, studentId: 'st_bbbb' } } });
  assert.match(a, /^s[0-9a-f]{20}$/); assert.notEqual(a, b); assert.ok(!a.includes('aaaa'));
});

test('page: escapes logbook text, JSON island cannot break out of its script tag, print CSS present, no inline script', () => {
  const evil = [{ date: '2026-01-01', aircraftId: '</script><img src=x onerror=alert(1)>', totalTime: 1, dual: 1, remarks: '<b>x</b>' }];
  const html = renderHandoffPage(esc, { demo: false, user: { name: 'S', initials: 'S', role: 'R', account: { signedIn: true, studentId: 'st_x' } }, settings: {} }, buildHandoff({ entries: evil }));
  assert.ok(!html.includes('<img src=x'));
  const island = html.match(/<script type="application\/json" id="handoffData">([\s\S]*?)<\/script>/)[1];
  assert.ok(!island.includes('<') && !island.includes('>'));
  assert.equal(JSON.parse(island).summary.aircraft[0].aircraftId, '</SCRIPT><IMG SRC=X ONERROR=ALERT(1)>');
  assert.match(html, /@media print\{/); assert.match(html, /@page\{size:letter/);
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*application\/json)[^>]*>/g)];
  assert.equal(scripts.length, 0, 'no inline executable <script> (strict CSP)');
  assert.match(html, /<script type="module" src="\/js\/handoff\/handoff.js"><\/script>/);
  for (const id of ['hours', 'docs', 'aircraft', 'minimums']) assert.match(html, new RegExp(`id="${id}"`));
  assert.match(html, /STUDENT-CHECKED · CFI TO VERIFY/);
});

test('public repo hygiene: no personal names, club names or real tail numbers in the new code', () => {
  const files = ['pilotlog-cli/src/lib/handoff/summary.mjs', 'pilotlog-cli/src/lib/handoff/handoffPage.mjs', 'public/js/handoff/packet.js', 'public/js/handoff/handoff.js', 'scripts/handoff-shots.mjs'];
  const banned = new RegExp(['hol' + 'land', 'bra' + 'zier', 'as' + 'pen', 'centen' + 'nial', 'N27' + '2DS', 'N50' + '5JF', 'N64' + '8DS', 'N66' + '0PS'].join('|'), 'i');
  for (const f of files) assert.ok(!banned.test(fs.readFileSync(f, 'utf8')), f);
});

async function serveLegacy(entries = []) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-ho-'));
  fs.writeFileSync(path.join(dataDir, 'entries.json'), JSON.stringify(entries));
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => srv.close(r)) };
}

test('GET /cockpit/handoff: strict CSP + security headers; ?demo=1 serves SAMPLE; /cockpit/transfer redirects; JS served', async () => {
  const s = await serveLegacy(E);
  try {
    let r = await fetch(s.base + '/cockpit/handoff');
    assert.equal(r.status, 200);
    for (const [k, v] of Object.entries(HANDOFF_HEADERS)) assert.equal(r.headers.get(k), v, k);
    assert.match(HANDOFF_CSP, /script-src 'self'(;|$)/); assert.match(HANDOFF_CSP, /frame-ancestors 'none'/);
    assert.ok(!HANDOFF_CSP.includes("'unsafe-eval'") && !/script-src[^;]*unsafe-inline/.test(HANDOFF_CSP));
    let html = await r.text();
    assert.match(html, /N0000A/); assert.ok(!html.includes('SAMPLE DATA'));
    r = await fetch(s.base + '/cockpit/handoff?demo=1'); html = await r.text();
    assert.match(html, /SAMPLE DATA/); assert.match(html, /SMPL-A/); assert.ok(!html.includes('N0000A'));
    r = await fetch(s.base + '/cockpit/transfer?demo=1', { redirect: 'manual' });
    assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/cockpit/handoff?demo=1');
    r = await fetch(s.base + '/api/cockpit/handoff');
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const j = await r.json(); assert.equal(j.demo, false); assert.equal(j.handoff.hours.aircraft.totalTime, 6);
    for (const f of ['handoff.js', 'packet.js']) { r = await fetch(`${s.base}/js/handoff/${f}`); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /javascript/); }
    r = await fetch(s.base + '/cockpit/logbook'); assert.match(await r.text(), /href="\/cockpit\/handoff" data-handoff-link/);
    r = await fetch(s.base + '/cockpit/logbook?demo=1'); assert.match(await r.text(), /href="\/cockpit\/handoff\?demo=1" data-handoff-link/);
  } finally { await s.close(); }
});
