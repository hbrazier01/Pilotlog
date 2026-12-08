// Find-a-CFI preview — browser glue. Filters, share selection and request cards live in this tab's sessionStorage under an
// opaque per-student scope. Nothing is sent to the server or anyone else. All rendering uses DOM nodes + textContent.
import { DAYS, BLOCKS, normalizeQuery, matchCfis, scoreCfi, typeLabel, goalLabel, windowLabel, windowKey } from './match.js';
import { DEFAULT_SHARE, PROOF_STUB_LABEL, normalizeSelection, pickShared, fieldText, canonicalJson, buildRequestCard } from './share.js';

const data = JSON.parse(document.getElementById('cfiData').textContent);
const KEY = 'pilotlog.cfi.v1.' + data.scope + '.';
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
const main = document.getElementById('cfi');
const dq = data.demo ? '?demo=1' : '';

function load(k, fallback) {
  try { const v = JSON.parse(sessionStorage.getItem(KEY + k) || 'null'); return v == null ? fallback : v; } catch { return fallback; }
}
function save(k, v) { try { sessionStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* storage blocked: preview keeps working in memory */ } }
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function flash(id, t) {
  const m = document.getElementById(id); if (!m) return;
  m.textContent = t; clearTimeout(flash[id]); flash[id] = setTimeout(() => { m.textContent = ''; }, 3500);
}

let query = normalizeQuery(load('query', data.defaults));
let selection = normalizeSelection(load('share', DEFAULT_SHARE));

function matchCard(cfi, m, link) {
  const li = el('li', 'cf-card' + (m.eligible ? '' : ' no')); li.dataset.cfi = cfi.id;
  const top = el('div', 'cf-top'), who = el('div', 'cf-who');
  const av = el('span', 'cf-av', cfi.initials); av.setAttribute('aria-hidden', 'true');
  const id = el('div'); id.append(el('div', 'cf-name', cfi.name),
    el('div', 'cf-sub', cfi.homeAirport + (cfi.airports.length ? ' · also ' + cfi.airports.join(', ') : '') + ' · $' + cfi.rate + '/hr (sample)'));
  who.append(av, id);
  const badges = el('div', 'cf-badges');
  for (const r of cfi.ratings) badges.append(el('span', 'cf-b', r));
  badges.append(el('span', 'cf-b s', 'SAMPLE'));
  top.append(who, badges);
  const score = el('div', 'cf-score');
  const bar = el('progress', 'cf-bar'); bar.max = 100; bar.value = m.pct; bar.setAttribute('aria-label', 'Match score ' + m.pct + ' percent');
  score.append(el('span', 'cf-pct', m.max ? m.pct + '%' : '—'), bar);
  const why = el('ul', 'cf-why');
  for (const r of m.reasons) { const x = el('li', r.ok ? '' : 'x'); x.append(el('b', null, '+' + r.points), el('span', null, r.text)); why.append(x); }
  for (const b of m.blockers) { const x = el('li', 'bl'); x.append(el('b', null, '✕'), el('span', null, b)); why.append(x); }
  const meta = el('div', 'cf-meta');
  const a1 = el('span', null, 'Aircraft '); a1.append(el('b', null, cfi.aircraft.map(typeLabel).join(', ')));
  const a2 = el('span', null, 'Focus '); a2.append(el('b', null, cfi.focus.map(goalLabel).join(', ')));
  meta.append(a1, a2);
  li.append(top, score, el('div', 'cf-sub', m.max ? m.score + ' of ' + m.max + ' points for the criteria you set' : 'Set a filter to score this instructor'), why, meta);
  if (link) {
    const act = el('div', 'cf-act'), a = el('a', 'btn', 'View profile →');
    a.href = '/cfi/' + encodeURIComponent(cfi.id) + dq; act.append(a); li.append(act);
  }
  return li;
}

function shareCard(card, into, withProof = true) {
  into.replaceChildren();
  const h = el('h3'); h.append(el('span', null, 'Record card' + (card.sample ? ' · SAMPLE' : '')), el('span', 'dim', 'as of ' + card.asOf));
  into.append(h);
  if (card.shared.length) {
    const dl = el('dl', 'cf-dl');
    for (const id of card.shared) {
      const f = card.fields[id];
      dl.append(el('dt', null, f.label));
      if (Array.isArray(f.items) && f.items.length) for (const i of f.items) dl.append(el('dd', 'wide', '› ' + i.text));
      else dl.append(el('dd', id === 'milestones' || id === 'currency90' || id === 'provenance' ? 'wide' : null, fieldText(f)));
    }
    into.append(dl);
  } else into.append(el('p', 'cf-empty', 'No fields selected. The instructor would see only your request.'));
  if (withProof) into.append(el('div', 'cf-proof', PROOF_STUB_LABEL + '. A real version would let the instructor check these values against your signed logbook without seeing anything you left unticked.'));
}

// ── list page ──
function paintList() {
  const ranked = matchCfis(data.instructors, query);
  $('#cfMatches').replaceChildren(...ranked.map((r) => matchCard(r.cfi, r.match, true)));
  $('#cfCount').textContent = ranked.filter((r) => r.match.eligible).length + ' of ' + ranked.length + ' fit';
}
function syncForm() {
  $('#cfAirport').value = query.airport; $('#cfAircraft').value = query.aircraft; $('#cfGoal').value = query.goal;
  $('#cfRate').value = query.maxRate || '';
  for (const cb of $$('[data-window]')) cb.checked = query.windows.includes(cb.dataset.window);
  for (const cb of $$('[data-share]')) cb.checked = selection.includes(cb.dataset.share);
}
function readForm() {
  query = normalizeQuery({ airport: $('#cfAirport').value, aircraft: $('#cfAircraft').value, goal: $('#cfGoal').value,
    maxRate: $('#cfRate').value, windows: $$('[data-window]').filter((c) => c.checked).map((c) => c.dataset.window) });
  save('query', query); paintList();
}
function paintShare() {
  selection = normalizeSelection($$('[data-share]').filter((c) => c.checked).map((c) => c.dataset.share));
  save('share', selection);
  shareCard(pickShared(data.summary, selection), $('#cfCard'));
}

// ── profile page ──
function requests() { const r = load('requests', []); return Array.isArray(r) ? r : []; }
function paintInbox() {
  const box = $('#cfInbox');
  const mine = requests().filter((r) => r.cfiId === data.instructor.id);
  if (!mine.length) { box.replaceChildren(el('p', 'cf-empty', 'No requests yet.')); return; }
  box.replaceChildren(...mine.slice().reverse().map((r) => {
    const c = el('article', 'cf-req'); c.dataset.request = r.id;
    const h = el('h3'); h.append(el('span', null, 'New request · preview'), el('span', 'dim', new Date(r.createdAt).toLocaleString()));
    const meta = el('div', 'cf-meta');
    const add = (k, v) => { if (!v) return; const s = el('span', null, k + ' '); s.append(el('b', null, v)); meta.append(s); };
    add('From', r.from); add('Goal', r.goal); add('Airport', r.airport); add('Aircraft', r.aircraft ? typeLabel(r.aircraft) : '');
    add('Shared windows', r.windows.length ? r.windows.map(windowLabel).join(', ') : 'none overlap yet');
    c.append(h, meta);
    if (r.note) c.append(el('p', 'cf-sub', '“' + r.note + '”'));
    const card = el('div', 'cf-share'); shareCard(r.record, card, false); c.append(card);
    c.append(el('div', 'cf-proof', r.proof.label + (r.proof.commitment ? ' · prototype commitment sha256:' + r.proof.commitment.slice(0, 32) + '… (not on chain, not verified)' : '')));
    c.append(el('div', 'cf-sub', r.delivery));
    return c;
  }));
}
async function commitment(card) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson(card)));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch { return ''; }
}
async function sendRequest() {
  const cfi = data.instructor;
  const card = pickShared(data.summary, selection);
  const m = scoreCfi(cfi, query);
  const req = buildRequestCard({ cfi, card, query, overlap: m.overlap, goalText: goalLabel(query.goal), note: $('#cfNote').value, commitment: await commitment(card) });
  const all = requests(); all.push(req); save('requests', all.slice(-20));
  $('#cfNote').value = '';
  paintInbox();
  flash('cfReqMsg', 'Request card created (preview only, nothing sent).');
}
function paintProfile() {
  $('#cfWhy').replaceChildren(matchCard(data.instructor, scoreCfi(data.instructor, query), false));
  shareCard(pickShared(data.summary, selection), $('#cfCard'));
  const overlap = new Set(scoreCfi(data.instructor, query).overlap);
  for (const d of DAYS) for (const b of BLOCKS) {
    const td = $('[data-cell="' + windowKey(d.id, b.id) + '"]');
    if (td) td.classList.toggle('both', overlap.has(windowKey(d.id, b.id)));
  }
  paintInbox();
}

if (main && main.dataset.page === 'list') {
  syncForm(); paintList(); shareCard(pickShared(data.summary, selection), $('#cfCard'));
  main.addEventListener('input', (ev) => { if (ev.target.closest('.cf-form')) readForm(); });
  main.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.matches('[data-window]') || t.closest('.cf-form')) readForm();
    else if (t.matches('[data-share]')) paintShare();
  });
  $('#cfReset').addEventListener('click', () => { query = normalizeQuery(data.defaults); save('query', query); syncForm(); paintList(); flash('cfMsg', 'Filters reset.'); });
} else if (main && main.dataset.page === 'profile') {
  paintProfile();
  $('#cfSend').addEventListener('click', () => { sendRequest(); });
  $('#cfClear').addEventListener('click', () => { save('requests', requests().filter((r) => r.cfiId !== data.instructor.id)); paintInbox(); flash('cfReqMsg', 'Preview requests cleared.'); });
}
