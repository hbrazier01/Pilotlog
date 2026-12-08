// Instructor landing view (/cfi/me) — browser glue. Pipeline = this tab's session-storage request cards + fictional SAMPLE
// students in demo mode. Accept / Decline and profile edits live in this tab's sessionStorage only. Nothing is sent anywhere.
// Rendering uses DOM nodes + textContent only.
import { DAYS, BLOCKS, AIRCRAFT_TYPES, GOALS, typeLabel, windowLabel, windowKey } from './match.js';
import { fieldText } from './share.js';
import { STATUSES, STATUS_LABEL, buildPipeline, countByStatus, projectedHours, setStatus, ESTIMATE_ASSUMPTION } from './pipeline.js';
import { sanitizeProfileEdit } from './profile.js';

const data = JSON.parse(document.getElementById('cfiData').textContent);
const KEY = 'pilotlog.cfi.v1.' + data.scope + '.';
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
const main = document.getElementById('cfi');
const dq = data.demo ? '?demo=1' : '';

function load(k, fallback) {
  try { const v = JSON.parse(sessionStorage.getItem(KEY + k) || 'null'); return v == null ? fallback : v; } catch { return fallback; }
}
function save(k, v) { try { sessionStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* storage blocked: in-memory only */ } }
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

const baseCfi = data.instructors.find((c) => c.id === main.dataset.cfi) || data.instructors[0];
let cfi = baseCfi;
let statuses = load('pipeline.status', {});
let filter = 'pending';
let group = 'pending+accepted';

/** Instructor profile = fictional base + this tab's local edits. */
function effectiveCfi() {
  const edits = load('profile.' + baseCfi.id, null);
  return edits ? sanitizeProfileEdit(edits, baseCfi).profile : baseCfi;
}
function requests() { const r = load('requests', []); return Array.isArray(r) ? r : []; }
function pipeline() { return buildPipeline(cfi, { requests: requests(), includeSamples: !!data.demo, statuses }); }

function recordBox(card) {
  const box = el('div', 'cf-share');
  const h = el('h3'); h.append(el('span', null, 'Shared record' + (card.sample ? ' · SAMPLE' : '')), el('span', 'dim', card.asOf ? 'as of ' + card.asOf : ''));
  box.append(h);
  if (card.shared && card.shared.length) {
    const dl = el('dl', 'cf-dl');
    for (const id of card.shared) {
      const f = card.fields[id];
      if (!f) continue;
      dl.append(el('dt', null, f.label));
      if (Array.isArray(f.items) && f.items.length) for (const i of f.items) dl.append(el('dd', 'wide', '› ' + i.text));
      else dl.append(el('dd', id === 'milestones' || id === 'currency90' || id === 'provenance' ? 'wide' : null, fieldText(f)));
    }
    box.append(dl);
  } else box.append(el('p', 'cf-empty', 'This student shared no record fields.'));
  return box;
}

function scheduleBox(item) {
  const box = el('div', 'cf-box');
  box.append(el('h4', null, 'Goal & schedule'));
  const meta = el('div', 'cf-meta');
  const add = (k, v) => { const s = el('span', null, k + ' '); s.append(el('b', null, v)); meta.append(s); };
  add('Goal', item.goal || 'Not stated');
  add('Airport', item.airport || 'Not stated');
  if (item.aircraft) add('Aircraft', typeLabel(item.aircraft));
  box.append(meta);
  const sw = new Set(item.studentWindows || []), ov = new Set(item.estimate.overlap);
  const t = el('table', 'cf-wk'); t.setAttribute('aria-label', 'Student availability');
  const thead = el('thead'), hr = el('tr'); hr.append(el('th'));
  for (const d of DAYS) { const th = el('th', null, d.label); th.scope = 'col'; hr.append(th); }
  thead.append(hr); t.append(thead);
  const tb = el('tbody');
  for (const b of BLOCKS) {
    const tr = el('tr'), rh = el('th', null, b.label); rh.scope = 'row'; tr.append(rh);
    for (const d of DAYS) {
      const k = windowKey(d.id, b.id);
      const td = el('td', ov.has(k) ? 'on both' : sw.has(k) ? 'on' : 'off');
      td.title = windowLabel(k) + (ov.has(k) ? ' (shared with you)' : sw.has(k) ? ' (student only)' : '');
      td.append(el('span', null, ov.has(k) ? '✓' : sw.has(k) ? '○' : '·'));
      tr.append(td);
    }
    tb.append(tr);
  }
  t.append(tb); box.append(t);
  box.append(el('div', 'cf-sub', '✓ shared with you · ○ student only'));
  return box;
}

function whyBox(item) {
  const box = el('div', 'cf-box');
  box.append(el('h4', null, 'Why this match · ' + (item.match.max ? item.match.pct + '%' : '—')));
  const ul = el('ul', 'cf-why');
  for (const r of item.match.reasons) { const li = el('li', r.ok ? '' : 'x'); li.append(el('b', null, '+' + r.points), el('span', null, r.text)); ul.append(li); }
  for (const b of item.match.blockers) { const li = el('li', 'bl'); li.append(el('b', null, '✕'), el('span', null, b)); ul.append(li); }
  box.append(ul);
  return box;
}

function pipelineCard(item) {
  const li = el('li', 'cf-card cf-pl ' + item.status); li.dataset.item = item.id; li.dataset.status = item.status;
  const top = el('div', 'cf-top'), who = el('div', 'cf-who');
  const m = item.name.match(/^Demo Student (\d+)/);
  who.append(el('span', 'cf-av', m ? 'S' + m[1] : 'S'));
  const id = el('div');
  id.append(el('div', 'cf-name', item.name), el('div', 'cf-sub', (item.source === 'sample' ? 'Fictional sample request' : 'Request from this tab')
    + (item.createdAt ? ' · ' + new Date(item.createdAt).toLocaleString() : '')));
  who.append(id);
  const badges = el('div', 'cf-badges');
  badges.append(el('span', 'cf-st ' + item.status, STATUS_LABEL[item.status]));
  if (item.sample) badges.append(el('span', 'cf-b s', 'SAMPLE'));
  top.append(who, badges);
  li.append(top);
  if (item.note) li.append(el('p', 'cf-sub', '“' + item.note + '”'));
  const two = el('div', 'cf-two');
  two.append(recordBox(item.record), scheduleBox(item));
  li.append(two, whyBox(item));
  li.append(el('div', 'cf-est', 'Estimate: ' + item.estimate.text + (item.status === 'declined' ? ' · declined, not counted' : '')));
  const act = el('div', 'cf-act');
  const btn = (label, status, cls) => {
    const b = el('button', 'btn ' + cls, label); b.type = 'button'; b.dataset.set = status; b.dataset.id = item.id;
    if (item.status === status) b.disabled = true;
    return b;
  };
  act.append(btn('Accept', 'accepted', 'ok'), btn('Decline', 'declined', 'no'));
  if (item.status !== 'pending') act.append(btn('Back to pending', 'pending', 'ghost'));
  li.append(act);
  return li;
}

function paintPipeline() {
  const items = pipeline();
  const counts = countByStatus(items);
  for (const k of [...STATUSES, 'all']) { const n = $('[data-count="' + k + '"]'); if (n) n.textContent = String(counts[k]); }
  for (const b of $$('#cfStatusTabs [data-status]')) { const on = b.dataset.status === filter; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
  const shown = filter === 'all' ? items : items.filter((i) => i.status === filter);
  const list = $('#cfPipeline');
  if (!shown.length) {
    list.replaceChildren(el('li', 'cf-empty', items.length ? 'No ' + (filter === 'all' ? '' : filter + ' ') + 'requests.'
      : 'No requests yet. Open an instructor profile and create a request card, or add ?demo=1 to see fictional sample students.'));
  } else list.replaceChildren(...shown.map(pipelineCard));
  paintProjection(items);
}

function paintProjection(items) {
  const p = projectedHours(items, group);
  for (const b of $$('[data-group]')) { const on = b.dataset.group === group; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  const big = $('#cfProjTotal'); big.replaceChildren(document.createTextNode(p.total.toFixed(1)), el('small', null, 'h / month'));
  $('#cfProjSub').textContent = (p.group === 'accepted' ? 'Accepted students only' : 'Pending + accepted students') + ' · ' + p.rows.length + ' student' + (p.rows.length === 1 ? '' : 's') + ' · ESTIMATE';
  const rows = $('#cfProjRows');
  if (!p.rows.length) rows.replaceChildren(el('li', null, 'No students in this group.'));
  else rows.replaceChildren(...p.rows.map((r) => {
    const li = el('li');
    const n = el('span'); n.append(el('b', null, r.name), document.createTextNode(' · ' + STATUS_LABEL[r.status]));
    li.append(n, el('span', 'h', r.hours.toFixed(1) + ' h'), el('span', 't', r.text));
    return li;
  }));
  $('#cfAssumption').textContent = ESTIMATE_ASSUMPTION;
}

// ── tabs: Pipeline first, Profile second (hash #profile opens the second) ──
function showTab(tab) {
  for (const a of $$('.cf-tab')) { const on = a.dataset.tab === tab; a.classList.toggle('on', on); a.setAttribute('aria-selected', on ? 'true' : 'false'); }
  for (const p of $$('[data-panel]')) p.hidden = p.dataset.panel !== tab;
}
function tabFromHash() { return location.hash === '#profile' ? 'profile' : 'pipeline'; }

// ── profile editing ──
function readEditForm() {
  return {
    rate: $('#cfERate').value, homeAirport: $('#cfEHome').value, airports: $('#cfEAlso').value, blurb: $('#cfEBlurb').value,
    ratings: $$('[data-edit-rating]').filter((c) => c.checked).map((c) => c.dataset.editRating),
    aircraft: $$('[data-edit-aircraft]').filter((c) => c.checked).map((c) => c.dataset.editAircraft),
    focus: $$('[data-edit-focus]').filter((c) => c.checked).map((c) => c.dataset.editFocus),
    windows: $$('[data-edit-window]').filter((c) => c.checked).map((c) => c.dataset.editWindow),
  };
}
function fillEditForm(p) {
  $('#cfERate').value = String(p.rate ?? ''); $('#cfEHome').value = p.homeAirport || ''; $('#cfEAlso').value = (p.airports || []).join(', ');
  $('#cfEBlurb').value = p.blurb || '';
  for (const c of $$('[data-edit-rating]')) c.checked = p.ratings.includes(c.dataset.editRating);
  for (const c of $$('[data-edit-aircraft]')) c.checked = p.aircraft.includes(c.dataset.editAircraft);
  for (const c of $$('[data-edit-focus]')) c.checked = p.focus.includes(c.dataset.editFocus);
  for (const c of $$('[data-edit-window]')) c.checked = p.windows.includes(c.dataset.editWindow);
}
function paintPreview() {
  const box = $('#cfPreview'); box.replaceChildren();
  const tags = (title, arr) => { const w = el('div'); w.append(el('div', 'cf-lbl', title)); const ul = el('ul', 'cf-tags'); for (const t of arr) ul.append(el('li', null, t)); if (!arr.length) ul.append(el('li', null, '—')); w.append(ul); return w; };
  box.append(el('div', 'cf-name', cfi.name), el('p', null, cfi.blurb || ''),
    el('div', 'cf-meta'));
  const meta = box.lastChild;
  for (const [k, v] of [['Based at', cfi.homeAirport + (cfi.airports.length ? ' · also ' + cfi.airports.join(', ') : '')], ['Listed rate', '$' + cfi.rate + '/hr (sample)']]) {
    const s = el('span', null, k + ' '); s.append(el('b', null, v)); meta.append(s);
  }
  box.append(tags('Ratings (self-listed, not verified)', cfi.ratings), tags('Aircraft types', cfi.aircraft.map(typeLabel)),
    tags('Teaching focus', cfi.focus.map((g) => (GOALS.find((x) => x.id === g) || {}).label || g)),
    tags('Availability', cfi.windows.map(windowLabel)));
}

function refresh() {
  cfi = effectiveCfi();
  $('#cfAsName').textContent = cfi.name;
  $('#cfAsHome').textContent = cfi.homeAirport + (cfi.airports.length ? ' · also ' + cfi.airports.join(', ') : '');
  paintPipeline();
  paintPreview();
}

if (main && main.dataset.page === 'me') {
  cfi = effectiveCfi();
  fillEditForm(cfi);
  refresh();
  showTab(tabFromHash());
  window.addEventListener('hashchange', () => showTab(tabFromHash()));
  for (const a of $$('.cf-tab')) a.addEventListener('click', (ev) => { ev.preventDefault(); const t = a.dataset.tab; history.replaceState(null, '', location.pathname + location.search + '#' + t); showTab(t); });
  $('#cfStatusTabs').addEventListener('click', (ev) => { const b = ev.target.closest('[data-status]'); if (!b) return; filter = b.dataset.status; paintPipeline(); });
  for (const b of $$('[data-group]')) b.addEventListener('click', () => { group = b.dataset.group; paintProjection(pipeline()); });
  $('#cfPipeline').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-set]'); if (!b) return;
    statuses = setStatus(statuses, b.dataset.id, b.dataset.set, pipeline().map((i) => i.id));
    save('pipeline.status', statuses);
    paintPipeline();
  });
  $('#cfAs').addEventListener('change', (ev) => {
    const params = new URLSearchParams(dq ? 'demo=1' : '');
    params.set('as', ev.target.value);
    location.href = '/cfi/me?' + params.toString() + location.hash;
  });
  $('#cfEdit').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const { profile, errors } = sanitizeProfileEdit(readEditForm(), baseCfi);
    if (errors.length) { $('#cfEMsg').textContent = errors.join(' '); return; }
    save('profile.' + baseCfi.id, readEditForm());
    fillEditForm(profile); refresh();
    $('#cfEMsg').textContent = 'Saved in this tab (preview only).';
  });
  $('#cfEReset').addEventListener('click', () => {
    try { sessionStorage.removeItem(KEY + 'profile.' + baseCfi.id); } catch { /* ignore */ }
    fillEditForm(baseCfi); refresh();
    $('#cfEMsg').textContent = 'Reset to the sample profile.';
  });
}
