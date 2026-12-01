/**
 * packet.js — Club Switch Helper checklists + handoff packet formatting (browser and Node; no DOM, no deps).
 *
 * The packet = the server-computed summary (hours, aircraft, §61.109(a) snapshot) + the student's own checklist
 * ticks. Checklist items are STUDENT-CHECKED; the packet always labels them "CFI to verify".
 */
export const STATE_VERSION = 1;

export const TRANSITION_ITEMS = Object.freeze([
  { id: 'aircraftGround', label: 'New aircraft ground checkout / systems quiz (POH, V-speeds, fuel, W&B)' },
  { id: 'avionicsQuiz', label: 'Avionics quiz / familiarization for the new panel' },
  { id: 'flightCheckout', label: 'Flight checkout with a club / school CFI' },
  { id: 'clubPaperwork', label: 'Membership or enrollment paperwork submitted' },
  { id: 'clubCitizenship', label: 'Proof of citizenship / TSA documents provided to the new club' },
  { id: 'clubMedical', label: 'Copy of medical certificate provided' },
  { id: 'clubStudentCert', label: 'Copy of student pilot certificate provided' },
  { id: 'clubRules', label: 'Club rules, scheduling and dispatch procedures reviewed' },
]);

export const DOC_ITEMS = Object.freeze([
  { id: 'studentCert', label: 'Student pilot certificate', ref: '14 CFR §61.83', date: 'Issued' },
  { id: 'medical', label: 'Medical certificate (class and exam date)', ref: '14 CFR §61.23', date: 'Exam date', medicalClass: true },
  { id: 'citizenship', label: 'TSA / U.S. citizenship verification recorded', ref: '49 CFR part 1552', date: 'Date' },
  { id: 'preSoloWritten', label: 'Pre-solo aeronautical knowledge test endorsement', ref: '14 CFR §61.87(b)', date: 'Date' },
  { id: 'soloEndorsement', label: 'Solo flight endorsement (current 90-day)', ref: '14 CFR §61.87(n)', date: 'Date' },
  { id: 'soloXcEndorsement', label: 'Solo cross-country endorsement', ref: '14 CFR §61.93(c)', date: 'Date' },
  { id: 'writtenTest', label: 'Private pilot knowledge test passed', ref: '14 CFR §61.35, §61.39(a)(1)', date: 'Test date', expires: true },
]);

const ID_RE = /^[A-Za-z]{2,24}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MED_CLASSES = ['', '1st', '2nd', '3rd', 'BasicMed'];

/** Validate/normalize checklist state from device storage (anything unknown is dropped). */
export function normalizeState(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const out = { v: STATE_VERSION, checks: {}, dates: {}, medicalClass: '', newClub: '', newAircraftType: '', notes: '' };
  const known = new Set([...TRANSITION_ITEMS, ...DOC_ITEMS].map((i) => i.id));
  for (const [k, v] of Object.entries(s.checks || {})) if (ID_RE.test(k) && known.has(k) && v === true) out.checks[k] = true;
  for (const [k, v] of Object.entries(s.dates || {})) if (ID_RE.test(k) && known.has(k) && DATE_RE.test(String(v))) out.dates[k] = String(v);
  if (MED_CLASSES.includes(s.medicalClass)) out.medicalClass = s.medicalClass;
  out.newClub = String(s.newClub || '').slice(0, 80);
  out.newAircraftType = String(s.newAircraftType || '').slice(0, 40);
  out.notes = String(s.notes || '').slice(0, 600);
  return out;
}

/** Knowledge test results are valid for 24 calendar months (§61.39(a)(1)): through the last day of the 24th month. */
export function writtenExpiry(testDate) {
  if (!DATE_RE.test(String(testDate || ''))) return null;
  const [y, m] = testDate.split('-').map(Number);
  const end = new Date(Date.UTC(y, m - 1 + 25, 0)); // day 0 of month+25 = last day of month+24
  return end.toISOString().slice(0, 10);
}

const h = (v) => (Number(v) || 0).toFixed(1);
const mark = (on) => (on ? '[x]' : '[ ]');

/** One JSON-safe object: summary + student checklist, with the verification labels baked in. */
export function buildPacket(summary, rawState) {
  const st = normalizeState(rawState);
  const item = (i) => ({ id: i.id, label: i.label, ...(i.ref ? { ref: i.ref } : {}), checked: !!st.checks[i.id],
    ...(st.dates[i.id] ? { date: st.dates[i.id] } : {}), verification: 'student-checked · CFI to verify' });
  const docs = DOC_ITEMS.map(item);
  const med = docs.find((d) => d.id === 'medical'); if (med && st.medicalClass) med.medicalClass = st.medicalClass;
  const wt = docs.find((d) => d.id === 'writtenTest'); if (wt?.date) wt.expires = writtenExpiry(wt.date);
  return {
    ...summary,
    transfer: { newClub: st.newClub, newAircraftType: st.newAircraftType, notes: st.notes },
    transitionChecklist: TRANSITION_ITEMS.map(item),
    endorsementsAndDocs: docs,
  };
}

export function toJSON(packet) { return JSON.stringify(packet, null, 2); }

export function toMarkdown(p) {
  const H = p.hours || {}, A = H.aircraft || {}, D = H.device || {};
  const L = [];
  L.push(`# Student Transition Packet${p.sample ? ' (SAMPLE DATA)' : ''}`);
  L.push(`Generated ${p.generatedDate || String(p.generatedAt || '').slice(0, 10)} by PilotLog${p.homeAirport ? ` · home airport ${p.homeAirport}` : ''}`);
  if (p.transfer?.newClub || p.transfer?.newAircraftType) L.push(`Moving to: ${p.transfer.newClub || '—'} · new aircraft type: ${p.transfer.newAircraftType || '—'}`);
  L.push('', `> ${p.provenance?.summary || ''}`, `> ${p.provenance?.endorsements || ''}`, '');
  L.push('## Hours & experience (aircraft)', '');
  L.push('| Total | Dual | Solo | PIC | Night | XC | Sim instr | Day ldg | Night ldg | Flights |', '|---|---|---|---|---|---|---|---|---|---|');
  L.push(`| ${h(A.totalTime)} | ${h(A.dual)} | ${h(A.solo)} | ${h(A.pic)} | ${h(A.night)} | ${h(A.xc)} | ${h(A.simulatedInstrument)} | ${A.dayLandings || 0} | ${A.nightLandings || 0} | ${A.flights || 0} |`);
  L.push('', `Last flight: ${H.lastAircraftFlight || H.lastFlight || '—'} · total entries: ${H.flightCount || 0}`);
  if (H.simDetected) L.push(`Training-device time detected (device/SIM prefix): ${h(D.totalTime)} hr in ${D.flights} session(s) — listed separately, not counted above.`);
  L.push('', '## Aircraft & avionics', '', '| Aircraft | Type | Hours | Dual | Solo | Landings | Flights | Last flown |', '|---|---|---|---|---|---|---|---|');
  for (const a of p.aircraft || []) L.push(`| ${a.aircraftId} | ${a.type || '—'} | ${h(a.hours)} | ${h(a.dual)} | ${h(a.solo)} | ${a.landings} | ${a.flights} | ${a.lastFlown || '—'} |`);
  L.push('', '### Transition checklist (student-checked · CFI to verify)');
  for (const i of p.transitionChecklist || []) L.push(`- ${mark(i.checked)} ${i.label}`);
  L.push('', '## Endorsements & documents (student-checked · CFI to verify)');
  for (const i of p.endorsementsAndDocs || []) {
    const extra = [i.medicalClass ? `class ${i.medicalClass}` : '', i.date ? i.date : '', i.expires ? `expires ${i.expires}` : ''].filter(Boolean).join(', ');
    L.push(`- ${mark(i.checked)} ${i.label}${extra ? ` — ${extra}` : ''}${i.ref ? ` (${i.ref})` : ''}`);
  }
  const M = p.minimums || {};
  L.push('', `## ${M.regulation || '14 CFR §61.109(a)'} minimums — ${M.metCount ?? 0}/${M.totalCount ?? 0} met (${M.basis || ''})`, '');
  L.push('| Requirement | Required | Logged | Remaining |', '|---|---|---|---|');
  for (const q of M.items || []) {
    const u = q.unit === 'hours' ? ' hr' : '';
    L.push(`| ${q.label} (${q.regulation.replace('14 CFR ', '')}) | ${q.unit === 'event' ? '1 flight' : q.required + u} | ${q.unit === 'event' ? (q.met ? 'logged' : 'not yet') : q.logged + u} | ${q.met ? 'met' : (q.unit === 'event' ? 'needed' : q.remaining + u)} |`);
  }
  if (M.deviceHoursExcluded) L.push('', `${h(M.deviceHoursExcluded)} hr of training-device time excluded; CFI decides any §61.109(k) credit.`);
  L.push('', 'A logbook entry cannot prove:'); for (const c of M.cannotProve || []) L.push(`- ${c}`);
  if (p.transfer?.notes) L.push('', '## Student notes', '', p.transfer.notes);
  L.push('', '_Advisory summary from student-entered data. The signed logbook and certificates are the record of authority._');
  return L.join('\n');
}

const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // spreadsheet formula injection guard
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Flat CSV: section,item,value,detail — opens in any spreadsheet. */
export function toCSV(p) {
  const rows = [['section', 'item', 'value', 'detail']];
  const A = p.hours?.aircraft || {};
  rows.push(['meta', 'generated', p.generatedDate || String(p.generatedAt || '').slice(0, 10), p.sample ? 'SAMPLE DATA' : '']);
  rows.push(['meta', 'verification', p.hours?.unverifiedCount ?? 0, p.provenance?.summary || '']);
  for (const k of ['totalTime', 'dual', 'solo', 'pic', 'night', 'xc', 'simulatedInstrument']) rows.push(['hours', k, h(A[k]), 'aircraft only']);
  rows.push(['hours', 'dayLandings', A.dayLandings || 0, ''], ['hours', 'nightLandings', A.nightLandings || 0, ''], ['hours', 'flights', A.flights || 0, '']);
  rows.push(['hours', 'lastFlight', p.hours?.lastAircraftFlight || p.hours?.lastFlight || '', '']);
  if (p.hours?.simDetected) rows.push(['hours', 'trainingDevice', h(p.hours.device.totalTime), 'detected via device/SIM prefix; not in totals']);
  for (const a of p.aircraft || []) rows.push(['aircraft', a.aircraftId, h(a.hours), `${a.type || 'type not recorded'}; ${a.landings} landings; ${a.flights} flights; last ${a.lastFlown || '—'}`]);
  for (const i of p.transitionChecklist || []) rows.push(['transition', i.label, i.checked ? 'yes' : 'no', i.verification]);
  for (const i of p.endorsementsAndDocs || []) rows.push(['endorsements', i.label, i.checked ? 'yes' : 'no',
    [i.medicalClass, i.date, i.expires ? `expires ${i.expires}` : '', i.verification].filter(Boolean).join('; ')]);
  for (const q of p.minimums?.items || []) rows.push(['61.109a', q.label, q.met ? 'met' : `remaining ${q.remaining}`, `required ${q.required} ${q.unit}; logged ${q.logged}`]);
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
