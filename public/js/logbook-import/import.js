// Logbook Import — browser glue. Reads a CSV file (or pasted text), asks the server for a preview, lets the student
// untick rows, and after an explicit confirm posts the same text back to be saved as UNSIGNED entries.
// File contents are only ever written with textContent (never parsed as markup). No inline script/style is needed.
const $ = (id) => document.getElementById(id);
const root = $('imp');
const canImport = root.dataset.canImport === '1';
const MAX_BYTES = 1_000_000;

let text = '';          // the text the current preview was built from
let preview = null;     // last preview payload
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
  $('imText').value = ''; $('imFile').value = ''; text = ''; preview = null; picked.clear(); overridden.clear();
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
  $('imDoneText').textContent = `Imported ${json.imported} flight${json.imported === 1 ? '' : 's'} (${h1(json.totalHours)} hr) as unsigned entries. Nothing was marked as signed or endorsed.`;
  $('imDone').hidden = false;
  $('imDone').scrollIntoView({ block: 'start' });
  preview = null; picked.clear(); overridden.clear();
});
$('imAgain').addEventListener('click', () => { $('imClear').click(); window.scrollTo({ top: 0 }); });
