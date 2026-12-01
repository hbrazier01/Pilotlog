// Club Switch Helper — browser glue. Checklist state lives in localStorage under an opaque per-student scope;
// exports are generated here from the server summary + local ticks (nothing is sent to the server).
import { normalizeState, buildPacket, toMarkdown, toJSON, toCSV, writtenExpiry } from './packet.js';

const island = JSON.parse(document.getElementById('handoffData').textContent);
const KEY = `pilotlog.handoff.v1.${island.scope}`;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const msg = (t) => { const m = $('#hoMsg'); if (m) { m.textContent = t; clearTimeout(msg._t); msg._t = setTimeout(() => { m.textContent = ''; }, 4000); } };

function load() {
  try { return normalizeState(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return normalizeState(null); }
}
let state = load();
function save() {
  state = normalizeState(state);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { msg('Could not save on this device (storage blocked).'); }
  paint();
}

function paint() {
  for (const li of $$('li[data-item]')) {
    const id = li.dataset.item, on = !!state.checks[id];
    li.classList.toggle('on', on);
    const cb = $(`[data-check="${id}"]`, li); if (cb) cb.checked = on;
    const p = $(`[data-print="${id}"]`, li); if (p) p.textContent = on ? '☑' : '☐';
    const d = $(`[data-date="${id}"]`, li); if (d) d.value = state.dates[id] || '';
    const pd = $(`[data-print-date="${id}"]`, li); if (pd) pd.textContent = state.dates[id] || '';
  }
  const mc = $('[data-medclass]'); if (mc) mc.value = state.medicalClass;
  const pmc = $('[data-print-medclass]'); if (pmc) pmc.textContent = state.medicalClass ? `Class ${state.medicalClass}` : '';
  const exp = $('[data-expiry]'); if (exp) { const e = writtenExpiry(state.dates.writtenTest); exp.textContent = e ? `expires ${e}` : ''; }
  for (const f of ['newClub', 'newAircraftType', 'notes']) {
    const el = document.getElementById(f); if (el && document.activeElement !== el) el.value = state[f];
    const p = $(`[data-print-field="${f}"]`); if (p) p.textContent = state[f];
  }
}

document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset.check) { if (t.checked) state.checks[t.dataset.check] = true; else delete state.checks[t.dataset.check]; save(); }
  else if (t.dataset.date) { if (t.value) state.dates[t.dataset.date] = t.value; else delete state.dates[t.dataset.date]; save(); }
  else if (t.hasAttribute('data-medclass')) { state.medicalClass = t.value; save(); }
});
for (const f of ['newClub', 'newAircraftType', 'notes']) document.getElementById(f)?.addEventListener('input', (ev) => { state[f] = ev.target.value; save(); });

const packet = () => buildPacket(island.summary, state);
function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const stamp = () => `pilotlog-transition-${(island.summary.generatedDate || String(island.summary.generatedAt).slice(0, 10))}${island.summary.sample ? '-sample' : ''}`;
const actions = {
  async copy() {
    const md = toMarkdown(packet());
    try { await navigator.clipboard.writeText(md); msg('Summary copied — paste it into an email or message to your new CFI.'); }
    catch { download(`${stamp()}.md`, 'text/markdown', md); msg('Clipboard blocked — downloaded Markdown instead.'); }
  },
  print() { paint(); window.print(); },
  md() { download(`${stamp()}.md`, 'text/markdown', toMarkdown(packet())); msg('Markdown downloaded.'); },
  json() { download(`${stamp()}.json`, 'application/json', toJSON(packet())); msg('JSON downloaded.'); },
  csv() { download(`${stamp()}.csv`, 'text/csv', toCSV(packet())); msg('CSV downloaded.'); },
};
for (const b of $$('[data-act]')) b.addEventListener('click', () => actions[b.dataset.act]?.());
window.addEventListener('beforeprint', paint);

// Clock (the shared shell uses an inline script, which this page's CSP does not allow).
const c = document.getElementById('clock');
if (c) {
  const tz = c.dataset.tz || undefined;
  const tick = () => { try { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZoneName: 'short' }).formatToParts(new Date());
    const g = (t) => (p.find((x) => x.type === t) || {}).value || ''; c.textContent = `${g('hour')}:${g('minute')}:${g('second')} ${g('timeZoneName')}`; } catch { c.textContent = new Date().toISOString().slice(11, 19) + ' Z'; } };
  tick(); setInterval(tick, 1000);
}
paint();
