// Post-Flight Debrief page controller. Runs entirely in the browser; the transcript never leaves the device.
// Only the reviewed entry is POSTed, and only after the student ticks the review box and presses Save.
import { extractDebrief, buildRemarks, toEntryPayload, isObservational, REMARKS_MAX } from './extractor.js';
import { DEBRIEF_ACS_TASKS, DEBRIEF_ACS_SKILLS, SHORT_LABELS } from './acs-ref.js';
import { speechSupport, createDictation, FALLBACK_MESSAGES } from './speech.js';

const $ = (id) => document.getElementById(id);
const root = $('debrief');
const SAVE_MODE = root?.dataset.save || 'closed';
const HOME = root?.dataset.home || '';
const MAX_MS = 60000;
const SAMPLE = 'One point four hours with my instructor, out of the home field and back. Taxi and run-up were fine. ' +
  'Steep turns first: the right one was solid, but I lost about 150 feet on the left one and overshot the rollout. ' +
  'Then power off stalls and power on stalls, I recovered a little late on the power on. ' +
  'Came back for pattern work, five touch and goes. I floated the first landing and ballooned the second. ' +
  'The crosswind got tricky and I drifted off the centerline on the third. Radio calls were smooth. Didn\'t bounce any.';

const localDate = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let draft = null;

// ── clock (the shared chrome's inline clock is not used on this CSP page) ──
(function clock() {
  const c = $('clock'); if (!c) return;
  const tz = c.dataset.tz || undefined;
  const tick = () => { try {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZoneName: 'short' }).formatToParts(new Date());
    const g = (t) => (p.find((x) => x.type === t) || {}).value || '';
    c.textContent = `${g('hour')}:${g('minute')}:${g('second')} ${g('timeZoneName')}`;
  } catch { c.textContent = new Date().toISOString().slice(11, 19) + ' Z'; } };
  tick(); setInterval(tick, 1000);
})();

// ── transcript box ──
const tx = $('transcript');
const updCount = () => { $('tcount').textContent = String(tx.value.length); };
tx.addEventListener('input', updCount);
$('sample').addEventListener('click', () => { tx.value = SAMPLE; updCount(); tx.focus(); });
$('clear').addEventListener('click', () => { tx.value = ''; updCount(); });

// ── lamps / fallback ──
const lamp = (id, on, cls = '') => { const el = $(id); el.className = on ? `on ${cls}`.trim() : ''; };
function showFallback(code) {
  const f = $('fallback');
  f.textContent = FALLBACK_MESSAGES[code] || FALLBACK_MESSAGES.error;
  f.classList.add('show');
  $('ptt').classList.add('typed');
  $('pttLabel').textContent = 'TYPE IT';
  $('pttHint').textContent = 'VOICE UNAVAILABLE';
  lamp('lampType', true, 'c');
  lamp('lampMic', false);
}

// ── waveform (oscilloscope) ──
const canvas = $('scope');
const g2 = canvas.getContext('2d');
let audio = null, raf = 0, speechPulse = 0;
function drawScope(levels) {
  const w = canvas.width, h = canvas.height;
  g2.clearRect(0, 0, w, h);
  g2.strokeStyle = 'rgba(52,245,160,.08)'; g2.lineWidth = 1;
  for (let x = 0; x < w; x += 45) { g2.beginPath(); g2.moveTo(x, 0); g2.lineTo(x, h); g2.stroke(); }
  for (let y = 0; y < h; y += 32) { g2.beginPath(); g2.moveTo(0, y); g2.lineTo(w, y); g2.stroke(); }
  g2.strokeStyle = '#34f5a0'; g2.lineWidth = 3; g2.shadowColor = '#34f5a0'; g2.shadowBlur = 12;
  g2.beginPath();
  for (let i = 0; i < levels.length; i++) {
    const x = (i / (levels.length - 1)) * w, y = h / 2 + levels[i] * (h / 2 - 8);
    i ? g2.lineTo(x, y) : g2.moveTo(x, y);
  }
  g2.stroke(); g2.shadowBlur = 0;
}
function idleScope() { drawScope(Array.from({ length: 128 }, (_, i) => Math.sin(i / 6) * 0.02)); }
idleScope();
async function startScope() {
  $('scopeTag').textContent = 'REC';
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('no mic api');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC(); const src = ac.createMediaStreamSource(stream); const an = ac.createAnalyser();
    an.fftSize = 1024; src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    audio = { stream, ac };
    lamp('lampMic', true, 'g');
    const loop = () => { an.getByteTimeDomainData(buf); const pts = []; for (let i = 0; i < buf.length; i += 8) pts.push((buf[i] - 128) / 128 * 1.6); drawScope(pts); raf = requestAnimationFrame(loop); };
    loop();
  } catch {
    // No analyser: animate from speech activity so the student still sees the recorder is live.
    let t = 0;
    const loop = () => { t += 0.18; speechPulse *= 0.94; const a = 0.06 + speechPulse; drawScope(Array.from({ length: 128 }, (_, i) => Math.sin(i / 3 + t) * a * Math.sin(i / 40 + t / 3))); raf = requestAnimationFrame(loop); };
    loop();
  }
}
function stopScope() {
  cancelAnimationFrame(raf); raf = 0;
  if (audio) { audio.stream.getTracks().forEach((tr) => tr.stop()); audio.ac.close().catch(() => {}); audio = null; }
  $('scopeTag').textContent = 'STBY'; lamp('lampMic', false); idleScope();
}

// ── push-to-talk ──
const support = speechSupport(window);
let tickTimer = 0, startedAt = 0;
const fmt = (ms) => { const s = Math.min(60, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function setRing(frac) { $('pttRing').style.strokeDashoffset = String(100 - Math.max(0, Math.min(1, frac)) * 100); }
const dictation = support.voice ? createDictation(window, {
  maxMs: MAX_MS,
  onText: (text) => { tx.value = text; updCount(); speechPulse = 0.5; },
  onState: (s) => {
    const rec = s === 'listening';
    $('ptt').classList.toggle('rec', rec); $('ptt').setAttribute('aria-pressed', String(rec));
    $('pttLabel').textContent = rec ? 'STOP' : 'DEBRIEF'; $('pttHint').textContent = rec ? 'LISTENING · TAP TO END' : 'TAP TO TALK';
    lamp('lampRec', rec);
    if (rec) { startedAt = Date.now(); startScope(); tickTimer = setInterval(() => { const el = Date.now() - startedAt; $('timer').textContent = `${fmt(el)} / 1:00`; setRing(el / MAX_MS); }, 250); }
    else { clearInterval(tickTimer); stopScope(); setRing(0); if (tx.value.trim()) process(); }
  },
  onError: (code) => showFallback(code),
}) : null;
if (!dictation) showFallback(support.reason);
$('ptt').addEventListener('click', () => {
  if (!dictation || $('ptt').classList.contains('typed')) { tx.focus(); return; }
  dictation.active ? dictation.stop() : dictation.start(tx.value);
});

// ── squawk sheet ──
function readSheetIntoDraft() {
  if (!draft) return;
  draft.entry.date = $('fDate').value;
  draft.entry.from = $('fFrom').value.trim().toUpperCase();
  draft.entry.to = $('fTo').value.trim().toUpperCase();
  draft.entry.totalTime = $('fTotal').value === '' ? null : Number($('fTotal').value);
  const ldg = $('fLandings').value === '' ? null : Number($('fLandings').value);
  draft.entry.dayLandings = ldg; draft.entry.nightLandings = null;
  draft.entry.solo = $('fSolo').checked;
  draft.observations = [...document.querySelectorAll('#squawks tr')].filter((tr) => tr.querySelector('.keep input').checked)
    .map((tr) => {
      const code = tr.dataset.code, text = tr.querySelector('.obs').value.replace(/\s+/g, ' ').trim();
      const std = tr.dataset.std || null;
      return { id: tr.dataset.id, code, title: DEBRIEF_ACS_TASKS[code], text, standard: std ? { id: std, text: DEBRIEF_ACS_SKILLS[std] } : null, evidence: [] };
    }).filter((o) => o.text && DEBRIEF_ACS_TASKS[o.code]);
}
function renderChips() {
  $('maneuvers').innerHTML = draft.maneuvers.length ? draft.maneuvers.map((m) =>
    `<span class="chip" title="${esc(m.title)}${m.evidence?.length ? ' · heard: “' + esc(m.evidence.join('”, “')) + '”' : ''}"><code>${esc(m.code.replace(/^PA\./, ''))}</code>${esc(SHORT_LABELS[m.code] || m.title)}<button type="button" data-rm="${esc(m.code)}" aria-label="Remove ${esc(m.title)}">×</button></span>`).join('')
    : '<span class="none">No maneuvers recognized. Add them below.</span>';
  $('strengths').innerHTML = draft.strengths.length ? draft.strengths.map((s) =>
    `<span class="chip"><code>${esc(s.code.replace(/^PA\./, ''))}</code>${esc(SHORT_LABELS[s.code] || s.title)}<button type="button" data-rmgood="${esc(s.code)}" aria-label="Remove">×</button></span>`).join('')
    : '<span class="none">Nothing called out. Say what went well next time and it shows up here.</span>';
}
function squawkRow(o, i) {
  const opts = draft.maneuvers.map((m) => `<option value="${esc(m.code)}"${m.code === o.code ? ' selected' : ''}>${esc(m.code.replace(/^PA\./, ''))}</option>`).join('');
  return `<tr data-code="${esc(o.code)}" data-std="${esc(o.standard?.id || '')}" data-id="${esc(o.id || 'manual')}">
    <td class="no">${i + 1}</td>
    <td><textarea class="obs" rows="1" maxlength="160" aria-label="Observation ${i + 1}">${esc(o.text)}</textarea>
      <div class="ref-m">${esc(o.code.replace(/^PA\./, ''))} · ${esc(SHORT_LABELS[o.code] || '')}</div>
      ${o.standard ? `<div class="std">ACS ${esc(o.standard.id.replace(/^PA\./, ''))}: “${esc(o.standard.text)}”</div>` : ''}
      ${o.evidence?.length ? `<div class="ev">heard: “${esc(o.evidence.join('”, “'))}”</div>` : ''}</td>
    <td class="ref">${o.id === 'manual' ? `<select data-sqcode aria-label="ACS task">${opts}</select>` : esc(o.code.replace(/^PA\./, ''))}<div class="ev">${esc(SHORT_LABELS[o.code] || '')}</div></td>
    <td class="keep"><input type="checkbox" checked aria-label="Keep observation ${i + 1}"></td></tr>`;
}
function renderSquawks() {
  $('squawks').innerHTML = draft.observations.length ? draft.observations.map(squawkRow).join('')
    : '<tr><td colspan="4" class="none">No squawks. Nothing in the debrief sounded like something to work on.</td></tr>';
}
function renderRemarks(rebuild) {
  if (rebuild) $('remarks').value = buildRemarks(draft);
  $('rcount').textContent = String($('remarks').value.length);
}
function renderSheet() {
  const e = draft.entry;
  $('fDate').value = e.date || localDate();
  if (e.from) $('fFrom').value = e.from;
  if (e.to) $('fTo').value = e.to;
  $('fTotal').value = e.totalTime ?? '';
  $('fLandings').value = e.dayLandings ?? e.nightLandings ?? '';
  $('fSolo').checked = !!e.solo;
  $('extractorTag').textContent = `DRAFT · ${String(draft.extractor || '').toUpperCase()}`;
  renderChips(); renderSquawks(); renderRemarks(true);
  $('confirm').checked = false; $('confirm').disabled = SAVE_MODE !== 'student'; updSave();
  $('sheetWrap').classList.add('show'); lamp('lampSheet', true, 'g');
}
function process() {
  const text = tx.value.trim();
  if (!text) { tx.focus(); return; }
  draft = extractDebrief(text, { today: localDate(), homeAirport: HOME });
  renderSheet();
  $('saveMsg').textContent = ''; $('saveMsg').className = 'savemsg';
  $('sheetWrap').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}
$('process').addEventListener('click', process);

$('maneuvers').addEventListener('click', (ev) => {
  const code = ev.target?.dataset?.rm; if (!code) return;
  readSheetIntoDraft();
  draft.maneuvers = draft.maneuvers.filter((m) => m.code !== code);
  draft.observations = draft.observations.filter((o) => o.code !== code);
  draft.strengths = draft.strengths.filter((s) => s.code !== code);
  renderChips(); renderSquawks(); renderRemarks(true); invalidate();
});
$('strengths').addEventListener('click', (ev) => {
  const code = ev.target?.dataset?.rmgood; if (!code) return;
  readSheetIntoDraft(); draft.strengths = draft.strengths.filter((s) => s.code !== code); renderChips(); renderRemarks(true); invalidate();
});
$('addTask').addEventListener('change', (ev) => {
  const code = ev.target.value; ev.target.value = '';
  if (!draft || !DEBRIEF_ACS_TASKS[code] || draft.maneuvers.some((m) => m.code === code)) return;
  readSheetIntoDraft();
  draft.maneuvers.push({ code, title: DEBRIEF_ACS_TASKS[code], evidence: [] });
  draft.maneuvers.sort((a, b) => Object.keys(DEBRIEF_ACS_TASKS).indexOf(a.code) - Object.keys(DEBRIEF_ACS_TASKS).indexOf(b.code));
  renderChips(); renderSquawks(); renderRemarks(true); invalidate();
});
$('addSquawk').addEventListener('click', () => {
  if (!draft) return;
  if (!draft.maneuvers.length) { $('addTask').focus(); return; }
  readSheetIntoDraft();
  draft.observations.push({ id: 'manual', code: draft.maneuvers[0].code, title: draft.maneuvers[0].title, text: '', standard: null, evidence: [] });
  renderSquawks(); invalidate();
  const rows = document.querySelectorAll('#squawks tr'); rows[rows.length - 1]?.querySelector('.obs')?.focus();
});
$('squawks').addEventListener('change', (ev) => {
  const tr = ev.target.closest('tr'); if (!tr) return;
  if (ev.target.matches('[data-sqcode]')) { tr.dataset.code = ev.target.value; tr.dataset.std = ''; }
  if (ev.target.matches('.keep input')) tr.classList.toggle('dropped', !ev.target.checked);
  invalidate();
});
$('squawks').addEventListener('input', invalidate);
$('remarks').addEventListener('input', () => { renderRemarks(false); invalidate(); });
$('rebuild').addEventListener('click', () => { readSheetIntoDraft(); renderRemarks(true); invalidate(); });
$('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('remarks').value); $('copy').textContent = 'COPIED'; } catch { $('remarks').select(); } });
document.querySelectorAll('.sheet .grid6 input').forEach((el) => el.addEventListener('input', invalidate));

// ── confirm-before-save ──
function invalidate() { if ($('confirm').checked) { $('confirm').checked = false; } updSave(); }
function sheetValid() {
  const t = $('fTotal').value;
  return !!draft && /^\d{4}-\d{2}-\d{2}$/.test($('fDate').value) && t !== '' && Number(t) >= 0 && Number(t) <= 24 && $('remarks').value.trim().length > 0;
}
function updSave() { $('save').disabled = !(SAVE_MODE === 'student' && $('confirm').checked && sheetValid()); }
$('confirm').addEventListener('change', updSave);
let saving = false;
$('save').addEventListener('click', async () => {
  if (saving || !$('confirm').checked || SAVE_MODE !== 'student') return;
  readSheetIntoDraft();
  const bad = draft.observations.find((o) => !isObservational(o.text));
  const msg = $('saveMsg');
  if (bad) { msg.className = 'savemsg err'; msg.textContent = 'Phrase squawks as what happened, not as a grade (e.g. "Floated in the flare").'; return; }
  draft.remarks = $('remarks').value.slice(0, REMARKS_MAX);
  const body = toEntryPayload(draft, { confirmed: true, aircraftId: $('fAircraft').value.trim() });
  saving = true; $('save').disabled = true; msg.className = 'savemsg'; msg.textContent = 'Saving…';
  try {
    const r = await fetch('/api/cockpit/entries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 201) {
      msg.className = 'savemsg ok';
      msg.innerHTML = `Saved to your logbook as an unsigned entry (${esc(j.date)} · ${Number(j.totalTime).toFixed(1)} hrs). <a href="/cockpit/logbook" style="color:#11633f">Open Logbook →</a>`;
      $('confirm').checked = false; $('confirm').disabled = true;
      return;
    }
    msg.className = 'savemsg err';
    msg.textContent = r.status === 401 ? 'Your session ended. Sign in again, then save.' : (j.error || `Save failed (${r.status})`);
  } catch { msg.className = 'savemsg err'; msg.textContent = 'No connection. Your sheet is still here; try again when you have signal.'; }
  finally { saving = false; updSave(); }
});
