// Logbook Import — browser glue. Reads a CSV file (or pasted text), asks the server for a preview, lets the student
// untick rows, and after an explicit confirm posts the same text back to be saved as UNSIGNED entries.
// File contents are only ever written with textContent (never parsed as markup). No inline script/style is needed.
const $ = (id) => document.getElementById(id);
const root = $('imp');
const canImport = root.dataset.canImport === '1';
const MAX_BYTES = 1_000_000;

let text = '';          // the text the current preview was built from
let preview = null;     // last preview payload
let lastBatch = null;   // { batchId, imported, totalHours } from the most recent successful import
let pendingUndo = null; // batch chosen in the confirm panel
const picked = new Set();     // ticked row ids
const overridden = new Set(); // duplicate rows the student ticked on purpose

const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; };
const h1 = (v) => (Number(v) || 0).toFixed(1);
const say = (node, msg, kind = '') => { node.textContent = msg; node.className = 'im-msg' + (kind ? ' ' + kind : ''); };

async function post(url, body) {
  let r;
  try {
    r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });
  } catch { return { status: 0, json: { error: 'Network error. Check your connection and try again.' } }; }
  let json = null;
  try { json = await r.json(); } catch { json = { error: r.status === 413 ? 'That file is too large (1 MB limit).' : 'Unexpected response from the server.' }; }
  return { status: r.status, json };
}

function gauge(label, value, cls = '') {
  const g = el('div', 'im-g' + (cls ? ' ' + cls : ''));
  g.append(el('b', '', String(value)), el('span', '', label));
  return g;
}

function renderSummary(p) {
  const s = p.summary, h = s.hours;
  const g = $('imGauges'); g.replaceChildren(
    gauge('Flights found', s.rowsInFile),
    gauge('Ready to import', s.importable, 'hi'),
    gauge('Total hours', h1(h.total), 'hi'),
    gauge('Duplicates', s.duplicates, s.duplicates ? 'warn' : ''),
    gauge('Skipped', s.skipped, s.skipped ? 'warn' : ''),
    gauge('With warnings', s.withWarnings, s.withWarnings ? 'warn' : ''),
  );
  const meta = $('imMeta'); meta.replaceChildren();
  const add = (k, v) => { const sp = el('span'); sp.append(`${k} `, el('b', '', v)); meta.append(sp); };
  add('FORMAT', p.format === 'foreflight' ? 'ForeFlight' : 'Plain CSV');
  add('DUAL', h1(h.dual)); add('SOLO', h1(h.solo)); add('PIC', h1(h.pic)); add('NIGHT', h1(h.night)); add('XC', h1(h.xc));
  add('INSTR (SIM/ACTUAL)', `${h1(h.simulatedInstrument)}/${h1(h.actualInstrument)}`);
  add('LANDINGS (DAY/NIGHT)', `${h.dayLandings}/${h.nightLandings}`);
  if (s.dateRange) add('DATES', `${s.dateRange.from} → ${s.dateRange.to}`);
  const notes = $('imNotes'); notes.replaceChildren();
  const all = [...(p.notes || [])];
  if (p.duplicateCheck?.against) all.push(`Duplicates were checked against ${p.duplicateCheck.entries} entr${p.duplicateCheck.entries === 1 ? 'y' : 'ies'} in your saved logbook (same date, aircraft, total time and airports).`);
  else all.push('Duplicate check runs against your saved logbook, so it only applies after you sign in.');
  if (s.emptyRows) all.push(`${s.emptyRows} empty row${s.emptyRows === 1 ? ' was' : 's were'} ignored.`);
  for (const n of all) notes.append(el('li', '', n));
  const cols = $('imCols'); cols.replaceChildren();
  const c = p.columns || {};
  if (c.mapped?.length) {
    const line = el('div'); line.append(el('b', '', 'Imported columns: '), c.mapped.map((m) => m.name).join(', ')); cols.append(line);
  }
  const ignored = [...(c.notImported || []), ...(c.unrecognized || [])];
  if (ignored.length) {
    const d = el('details'); d.append(el('summary', '', `Not imported (${ignored.length}): columns with data that PilotLog does not store`), el('div', '', ignored.join(', ')));
    cols.append(d);
  }
}

function statusPill(row) {
  const map = { ok: ['OK', 'ok'], warning: ['CHECK', 'warn'], duplicate: ['DUPLICATE', 'dup'], skipped: ['SKIPPED', 'skip'] };
  const [label, cls] = map[row.status] || ['?', 'dup'];
  return el('span', 'im-st ' + cls, label);
}

function renderRows(p) {
  const tb = $('imRows'); tb.replaceChildren();
  for (const r of p.rows) {
    const tr = el('tr', r.status === 'duplicate' ? 'dup' : r.status === 'skipped' ? 'skip' : '');
    const cbTd = el('td');
    if (r.entry && (r.status !== 'duplicate' || canImport)) {
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = picked.has(r.id); cb.dataset.row = String(r.id);
      cb.setAttribute('aria-label', `Import row ${r.line}`);
      cb.disabled = !canImport;
      cb.addEventListener('change', () => {
        if (cb.checked) { picked.add(r.id); if (r.status === 'duplicate') overridden.add(r.id); } else { picked.delete(r.id); overridden.delete(r.id); }
        updateSel();
      });
      cbTd.append(cb);
    }
    tr.append(cbTd, el('td', 'mono', String(r.line)));
    const st = el('td'); st.append(statusPill(r)); tr.append(st);
    if (r.entry) {
      const e = r.entry;
      tr.append(el('td', 'mono', e.date), el('td', '', `${e.from || '—'}→${e.to || '—'}`), el('td', 'mono', (e.aircraftId || '—') + (r.device ? ' (device)' : '')),
        el('td', 'n', h1(e.totalTime)), el('td', 'n', h1(e.dual)), el('td', 'n', h1(e.solo)), el('td', 'n', h1(e.night)));
    } else {
      const td = el('td', 'dim', r.preview || ''); td.colSpan = 7; tr.append(td);
    }
    const notes = el('td');
    if (r.status === 'skipped') notes.append(el('span', 'why', r.reason));
    if (r.status === 'duplicate' && r.duplicateOf) {
      notes.append(el('span', 'why', r.duplicateOf.kind === 'file' ? `Same as line ${r.duplicateOf.line} in this file.` : `Already in your logbook (${r.duplicateOf.date}${r.duplicateOf.aircraftId ? ', ' + r.duplicateOf.aircraftId : ''}). Tick to import anyway.`));
    }
    for (const w of r.warnings || []) notes.append(el('span', 'why', w));
    if (r.entry?.remarks) notes.append(el('span', 'dim', r.entry.remarks.slice(0, 80)));
    tr.append(notes);
    tb.append(tr);
  }
}

function selectedStats() {
  let n = 0, hours = 0;
  for (const r of preview.rows) if (picked.has(r.id) && r.entry) { n++; hours += r.entry.totalTime; }
  return { n, hours: Math.round(hours * 10) / 10 };
}

function updateSel() {
  const { n, hours } = selectedStats();
  $('imSel').textContent = canImport ? `${n} flight${n === 1 ? '' : 's'} selected · ${h1(hours)} hr` : 'Preview only. Sign in to save.';
  $('imReview').disabled = !canImport || n === 0;
  $('imConfirm').hidden = true;
  const importable = preview.rows.filter((r) => r.entry && r.status !== 'duplicate');
  $('imAll').checked = importable.length > 0 && importable.every((r) => picked.has(r.id));
  $('imAll').disabled = !canImport;
}

function showPreview(p) {
  preview = p; picked.clear(); overridden.clear();
  for (const r of p.rows) if (r.selected) picked.add(r.id);
  $('imDone').hidden = true;
  $('imResult').hidden = false;
  renderSummary(p); renderRows(p);
  $('imReview').hidden = !canImport;
  if (!canImport) {
    const a = el('a', '', 'Sign in'); a.href = '/signin';
    const m = $('imSel'); m.replaceChildren('Preview only: ', a, ' to save these flights to your logbook.');
    $('imReview').disabled = true; $('imAll').disabled = true;
  } else updateSel();
  $('imResult').scrollIntoView({ block: 'start' });
}

async function runPreview() {
  const t = text = $('imText').value;
  if (!t.trim()) return say($('imMsg'), 'Choose a file or paste your CSV first.', 'err');
  if (new Blob([t]).size > MAX_BYTES) return say($('imMsg'), 'That file is larger than 1 MB. Split it into smaller files.', 'err');
  $('imPreview').disabled = true; say($('imMsg'), 'Reading your file…');
  const { status, json } = await post('/api/cockpit/entries/import/preview', { text: t });
  $('imPreview').disabled = false;
  if (!json.ok) { $('imResult').hidden = true; return say($('imMsg'), json.error || `Preview failed (${status}).`, 'err'); }
  say($('imMsg'), `Preview ready: ${json.summary.importable} flight${json.summary.importable === 1 ? '' : 's'} can be imported. Nothing has been saved.`, 'ok');
  showPreview(json);
}

$('imFile').addEventListener('change', async () => {
  const f = $('imFile').files?.[0];
  if (!f) return;
  if (f.size > MAX_BYTES) { $('imFile').value = ''; return say($('imMsg'), 'That file is larger than 1 MB. Split it into smaller files.', 'err'); }
  try { $('imText').value = await f.text(); say($('imMsg'), `Loaded ${f.name}. Press Preview import.`); }
  catch { say($('imMsg'), 'Could not read that file.', 'err'); }
});
$('imPreview').addEventListener('click', runPreview);
$('imClear').addEventListener('click', () => {
  $('imText').value = ''; $('imFile').value = ''; text = ''; preview = null; lastBatch = null; picked.clear(); overridden.clear();
  $('imResult').hidden = true; $('imDone').hidden = true; say($('imMsg'), '');
});
$('imAll').addEventListener('change', (ev) => {
  if (!preview) return;
  for (const r of preview.rows) {
    if (!r.entry || r.status === 'duplicate') continue;
    if (ev.target.checked) picked.add(r.id); else picked.delete(r.id);
  }
  renderRows(preview); updateSel();
});
$('imReview').addEventListener('click', () => {
  const { n, hours } = selectedStats();
  if (!n) return;
  const dups = [...overridden].length;
  $('imConfirmText').textContent = `Import ${n} flight${n === 1 ? '' : 's'} (${h1(hours)} hr) into your logbook?${dups ? ` ${dups} of them look like duplicates and will be added again.` : ''}`;
  $('imConfirm').hidden = false;
  $('imConfirmYes').focus();
});
$('imConfirmNo').addEventListener('click', () => { $('imConfirm').hidden = true; });
$('imConfirmYes').addEventListener('click', async () => {
  const btn = $('imConfirmYes'); btn.disabled = true;
  const { status, json } = await post('/api/cockpit/entries/import', {
    text, confirm: true, selected: [...picked], duplicateOverride: [...overridden],
  });
  btn.disabled = false;
  if (status !== 201 || !json.ok) {
    $('imConfirm').hidden = true;
    return say($('imSel'), status === 401 ? 'Your session ended. Sign in again, then retry.' : (json.error || `Import failed (${status}).`), 'err');
  }
  $('imResult').hidden = true;
  lastBatch = { batchId: json.batchId, imported: json.imported, totalHours: json.totalHours };
  $('imDoneText').textContent = `Imported ${json.imported} flight${json.imported === 1 ? '' : 's'} (${h1(json.totalHours)} hr) as unsigned entries. Nothing was marked as signed or endorsed.`;
  $('imUndoLast').hidden = !json.batchId;
  showSnapshot(json);
  $('imDone').hidden = false;
  $('imDone').scrollIntoView({ block: 'start' });
  preview = null; picked.clear(); overridden.clear();
  const listed = Array.isArray(json.batches) ? json.batches : await loadBatches();
  showBatches(listed.length ? listed : [{ batchId: lastBatch.batchId, count: lastBatch.imported, hours: lastBatch.totalHours, format: 'csv', importedAt: new Date().toISOString().slice(0, 10) }]);
});
$('imAgain').addEventListener('click', () => { $('imClear').click(); window.scrollTo({ top: 0 }); });

/** Tamper-evident backup (only when the server has it on): link the import's new snapshot. */
function showSnapshot(json) {
  const link = $('imSnapLink');
  if (!link) return;
  const snap = json && json.snapshot;
  if (snap && typeof snap.href === 'string' && snap.href.startsWith('/backups/')) {
    link.href = snap.href;
    link.textContent = 'View tamper-evident backup (' + String(snap.fingerprint || '').slice(0, 12) + '…) →';
    link.hidden = false;
  } else {
    link.hidden = true;
    if (json && json.snapshotWarning) $('imDoneText').textContent += ' ' + json.snapshotWarning;
  }
}

function formatBatch(b) {
  const flights = `${b.count} flight${b.count === 1 ? '' : 's'}`;
  const fmt = b.format === 'foreflight' ? 'ForeFlight' : 'CSV';
  const when = b.importedAt ? b.importedAt.slice(0, 10) : '';
  const range = b.dateFrom && b.dateTo ? (b.dateFrom === b.dateTo ? b.dateFrom : `${b.dateFrom} → ${b.dateTo}`) : '';
  return { flights, hours: h1(b.hours), fmt, when, range, id: b.batchId };
}

function showBatches(batches) {
  const sec = $('imBatches');
  if (!canImport) { sec.hidden = true; return; }
  sec.hidden = false;
  const list = $('imBatchList');
  list.replaceChildren();
  $('imUndoConfirm').hidden = true;
  pendingUndo = null;
  if (!batches || !batches.length) {
    list.append(el('p', 'im-hint', 'No imports to undo. Imported flights show up here after you save a file.'));
    return;
  }
  for (const b of batches) {
    const meta = formatBatch(b);
    const row = el('div', 'im-batch');
    const info = el('div', 'im-batch-meta');
    info.append(el('b', '', meta.flights), ` · ${meta.hours} hr · ${meta.fmt}`);
    if (meta.when) info.append(` · ${meta.when}`);
    if (meta.range) info.append(` · ${meta.range}`);
    const btn = el('button', 'btn ghost');
    btn.type = 'button';
    btn.textContent = 'Undo';
    btn.setAttribute('aria-label', `Undo import of ${meta.flights}`);
    btn.addEventListener('click', () => offerUndo(b));
    row.append(info, btn);
    list.append(row);
  }
}

async function loadBatches() {
  if (!canImport) return [];
  try {
    const r = await fetch('/api/cockpit/entries/import/batches', { credentials: 'same-origin' });
    if (r.status !== 200) return [];
    const json = await r.json();
    return Array.isArray(json.batches) ? json.batches : [];
  } catch { return []; }
}

function offerUndo(batch) {
  pendingUndo = batch;
  const meta = formatBatch(batch);
  $('imUndoText').textContent = `Remove ${meta.flights} (${meta.hours} hr) imported as unsigned entries? Manually logged flights, Ramp Mode flights, and signed entries are not affected.`;
  $('imUndoConfirm').hidden = false;
  $('imUndoMsg').textContent = '';
  $('imUndoYes').focus();
  $('imBatches').scrollIntoView({ block: 'nearest' });
}

$('imUndoLast').addEventListener('click', () => {
  if (!lastBatch?.batchId) return;
  offerUndo({
    batchId: lastBatch.batchId,
    count: lastBatch.imported,
    hours: lastBatch.totalHours,
    format: 'csv',
    importedAt: '',
    dateFrom: '',
    dateTo: '',
  });
});
$('imUndoNo').addEventListener('click', () => { $('imUndoConfirm').hidden = true; pendingUndo = null; });
$('imUndoYes').addEventListener('click', async () => {
  const batch = pendingUndo;
  if (!batch?.batchId) return;
  const btn = $('imUndoYes');
  btn.disabled = true;
  const { status, json } = await post('/api/cockpit/entries/import/undo', { batchId: batch.batchId, confirm: true });
  btn.disabled = false;
  if (status !== 200 || !json.ok) {
    return say($('imUndoMsg'), status === 401 ? 'Your session ended. Sign in again, then retry.' : (json.error || `Undo failed (${status}).`), 'err');
  }
  const n = json.removed;
  const msg = n === 0
    ? 'Nothing to undo — those flights were already removed or are no longer unsigned imports.'
    : `Removed ${n} flight${n === 1 ? '' : 's'} from that import.`;
  say($('imUndoMsg'), msg, 'ok');
  if (lastBatch && lastBatch.batchId === batch.batchId) {
    $('imDoneText').textContent = msg;
    showSnapshot(json);
    $('imUndoLast').hidden = true;
    lastBatch = null;
  }
  showBatches(json.batches || []);
});

if (canImport) loadBatches().then(showBatches);
