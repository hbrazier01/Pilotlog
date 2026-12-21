// Scholarship pages (prototype) — browser glue. External module under the strict CSP (no inline script).
// - New award form: posts JSON to /api/v2/scholarship/awards (terms + the rule picker) and shows the single-use invite code once.
// - Award page: the sponsor can replace an unredeemed invite code; the assigned CFI's confirm buttons post
//   {entryId, ruleId, attestFirstEver}. Under the first-ever rule the buttons stay disabled until the CFI ticks the attestation.
// - Redeem page: the signed-in student posts {code}.
// Who confirms is decided by the server from the session cookie; nothing about the reviewer is sent from here.
import { parseDollarsToCents, parsePercentToBp, installmentCents, formatMoney, ruleSentence, parseSchedule, SAMPLE_FIVE_MILESTONE_SCHEDULE } from './terms.js';

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.error || 'Request failed (' + r.status + ')');
  return j;
}
function say(el, text, kind) { if (el) { el.className = 'sc-msg' + (kind ? ' ' + kind : ''); el.textContent = text || ''; } }

const form = document.getElementById('scAwardForm');
// Phase 1 schedule builder (award type "Milestone schedule"): rows of { kind, lessons target, solo rule, amount }.
const scheduleMode = () => !!form && form.querySelector('input[name=awardType]:checked')?.value === 'schedule';
function readSchedule() {
  return [...document.querySelectorAll('#scMsRows [data-ms-row]')].map((li) => {
    const kind = li.querySelector('[name=msKind]').value;
    const row = { kind, amount: li.querySelector('[name=msAmount]').value };
    if (kind === 'cumulative_lessons') row.targetCount = li.querySelector('[name=msTarget]').value;
    if (kind === 'first_solo') row.soloRule = li.querySelector('[name=msSolo]').value;
    return row;
  });
}
function syncRows() {
  const rows = [...document.querySelectorAll('#scMsRows [data-ms-row]')];
  rows.forEach((li, i) => {
    li.querySelector('[data-ms-pos]').textContent = String(i + 1);
    const kind = li.querySelector('[name=msKind]').value;
    li.querySelector('[data-ms-target]').hidden = kind !== 'cumulative_lessons';
    li.querySelector('[data-ms-solo]').hidden = kind !== 'first_solo';
    li.querySelector('[data-ms-none]').hidden = kind === 'cumulative_lessons' || kind === 'first_solo';
  });
  const sum = document.getElementById('scScheduleSum');
  if (!sum || !form) return;
  let award = null;
  try { award = parseDollarsToCents(form.elements.amount.value); } catch { /* shown below */ }
  try {
    if (award === null) throw new Error('enter the award amount');
    const s = parseSchedule(readSchedule(), award);
    sum.className = 'sc-sum ok';
    sum.textContent = s.length + ' milestones · total ' + formatMoney(s.reduce((t, m) => t + m.amountCents, 0)) + ' of ' + formatMoney(award) + ' award ✓';
  } catch (err) { sum.className = 'sc-sum err'; sum.textContent = err.message; }
}
function addRow(row) {
  const tpl = document.getElementById('scMsRowTpl');
  const li = tpl.content.firstElementChild.cloneNode(true);
  if (row) {
    li.querySelector('[name=msKind]').value = row.kind;
    li.querySelector('[name=msAmount]').value = String(row.amountCents / 100);
    if (row.targetCount) li.querySelector('[name=msTarget]').value = String(row.targetCount);
  }
  document.getElementById('scMsRows').append(li);
}
if (form && document.getElementById('scMsRows')) {
  const toggle = () => {
    const on = scheduleMode();
    document.getElementById('scScheduleFields').hidden = !on;
    document.getElementById('scSingleFields').hidden = on;
    document.getElementById('scPercentWrap').hidden = on;
    syncRows();
  };
  for (const r of form.querySelectorAll('input[name=awardType]')) r.addEventListener('change', toggle);
  document.getElementById('scMsRows').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ms-remove]');
    if (b) { b.closest('[data-ms-row]').remove(); syncRows(); }
  });
  document.getElementById('scAddMilestone').addEventListener('click', () => { addRow(null); syncRows(); });
  document.getElementById('scPresetFive').addEventListener('click', () => {
    document.getElementById('scMsRows').replaceChildren();
    for (const r of SAMPLE_FIVE_MILESTONE_SCHEDULE) addRow(r);
    form.elements.amount.value = '1000';
    syncRows();
  });
  form.addEventListener('input', syncRows);
  form.addEventListener('change', syncRows);
  toggle();
}
if (form) {
  const preview = document.getElementById('scPreview');
  const sentence = document.getElementById('scRuleSentence');
  const msg = document.getElementById('scMsg');
  const update = () => {
    try {
      const c = parseDollarsToCents(form.elements.amount.value), bp = parsePercentToBp(form.elements.percent.value);
      preview.textContent = formatMoney(installmentCents(c, bp));
    } catch { preview.textContent = '—'; }
    if (sentence) {
      // The rule sentence follows the selected option and the typed percentage (never a hardcoded 20).
      try { sentence.textContent = ruleSentence(form.querySelector('input[name=soloRule]:checked')?.value, parsePercentToBp(form.elements.percent.value)); }
      catch { sentence.textContent = ''; }
    }
  };
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = document.getElementById('scCreate');
    btn.disabled = true; say(msg, 'Creating…');
    const f = form.elements;
    try {
      const base = { title: f.title.value, cfiAccountId: f.cfiAccountId.value, payeeId: f.payeeId.value, startsOn: f.startsOn.value, endsOn: f.endsOn.value, amount: f.amount.value };
      const j = await post('/api/v2/scholarship/awards', scheduleMode()
        ? { ...base, schedule: readSchedule() }
        : { ...base, percent: f.percent.value, milestone: f.milestone.value, soloRule: form.querySelector('input[name=soloRule]:checked')?.value });
      // Show the code once, instead of redirecting: it can't be shown again (only its hash is stored).
      say(msg, 'Award created.', 'ok');
      form.hidden = true;
      document.getElementById('scInviteCode').textContent = j.inviteCode;
      document.getElementById('scOpenAward').href = j.href;
      document.getElementById('scInvitePanel').hidden = false;
    } catch (err) { say(msg, err.message, 'err'); btn.disabled = false; }
  });
}

const redeem = document.getElementById('scRedeemForm');
if (redeem) {
  const msg = document.getElementById('scMsg');
  redeem.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = document.getElementById('scRedeem');
    btn.disabled = true; say(msg, 'Checking…');
    try {
      const j = await post('/api/v2/scholarship/redeem', { code: redeem.elements.code.value });
      const conflict = Array.isArray(j.conflict) ? j.conflict : [], undated = Array.isArray(j.undated) ? j.undated : [];
      if (conflict.length || undated.length) {
        // First-ever rule and something on record needs the student's attention: don't redirect, say which entries.
        say(msg, 'Code accepted.', 'ok');
        redeem.elements.code.value = ''; // the single-use code is not kept on screen
        redeem.hidden = true;
        const fill = (listId, blockId, rows, verb) => {
          if (!rows.length) return;
          const list = document.getElementById(listId);
          for (const e of rows) {
            const li = document.createElement('li');
            const label = document.createElement('span'); label.className = 'mono';
            label.textContent = (e.date || 'no date') + ', solo ' + (e.soloTenths / 10).toFixed(1) + ' h';
            const links = document.createElement('span');
            const a = document.createElement('a'); a.className = 'btn sm'; a.href = e.reviewHref + '?award=' + encodeURIComponent(j.id); a.textContent = verb; a.setAttribute('data-review-entry', '');
            const b = document.createElement('a'); b.className = 'btn sm ghost'; b.href = e.logbookHref; b.textContent = 'Open in logbook';
            links.append(a, ' ', b); li.append(label, links); list.append(li);
          }
          document.getElementById(blockId).hidden = false;
        };
        fill('scRedeemConflictList', 'scRedeemConflictBlock', conflict, 'Review entry');
        fill('scRedeemClarifyList', 'scRedeemClarifyBlock', undated, 'Add the date');
        document.getElementById('scRedeemOpen').href = j.href;
        document.getElementById('scRedeemConflict').hidden = false;
        btn.disabled = true;
        return;
      }
      say(msg, 'Code accepted. Opening your award…', 'ok');
      location.href = j.href;
    } catch (err) { say(msg, err.message, 'err'); btn.disabled = false; }
  });
}

const award = document.getElementById('scAward');
if (award) {
  const inst = document.getElementById('scInstallment');
  const rule = inst?.dataset.rule || undefined;
  const firstEver = inst?.dataset.soloRule === 'first_ever_solo';
  const msg = document.getElementById('scMsg');
  const buttons = () => document.querySelectorAll('[data-confirm-entry]');
  const attest = document.getElementById('scAttest');
  if (attest) attest.addEventListener('change', () => { for (const x of buttons()) x.disabled = !attest.checked; });
  for (const b of buttons()) {
    b.addEventListener('click', async () => {
      if (firstEver && !(attest && attest.checked)) { say(msg, 'Tick the first-ever solo attestation first.', 'err'); return; }
      for (const x of buttons()) x.disabled = true;
      say(msg, 'Confirming…');
      try {
        await post('/api/v2/scholarship/awards/' + encodeURIComponent(award.dataset.award) + '/confirm',
          { entryId: b.dataset.confirmEntry, ruleId: rule, ...(firstEver ? { attestFirstEver: true } : {}) });
        location.reload();
      } catch (err) {
        say(msg, err.message, 'err');
        for (const x of buttons()) x.disabled = firstEver ? !(attest && attest.checked) : false;
      }
    });
  }
  const reissue = document.getElementById('scReissue');
  if (reissue) reissue.addEventListener('click', async () => {
    reissue.disabled = true; say(msg, 'Generating…');
    try {
      const j = await post('/api/v2/scholarship/awards/' + encodeURIComponent(award.dataset.award) + '/invite', {});
      say(msg, '', '');
      document.getElementById('scInviteCode').textContent = j.inviteCode;
      document.getElementById('scInvitePanel').hidden = false;
    } catch (err) { say(msg, err.message, 'err'); }
    reissue.disabled = false;
  });
}

// Review / correct one of the student's own logbook entries. The server records an append-only history row for every change
// (database trigger) and every award re-derives its state on the next read, so nothing is posted about the award from here.
const entryForm = document.getElementById('scEntryForm');
if (entryForm) {
  const msg = document.getElementById('scMsg');
  entryForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = document.getElementById('scEntrySave');
    btn.disabled = true; say(msg, 'Saving…');
    const f = entryForm.elements;
    try {
      const r = await fetch('/api/cockpit/entries/' + encodeURIComponent(entryForm.dataset.entry), {
        method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: f.date.value, solo: Number(f.solo.value || 0), dual: Number(f.dual.value || 0) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) throw new Error(j.error || 'Could not save (' + r.status + ')');
      say(msg, 'Saved. Re-checking your awards…', 'ok');
      location.href = entryForm.dataset.back;
    } catch (err) { say(msg, err.message, 'err'); btn.disabled = false; }
  });
}

// Sponsor: replace an award (the rule is locked at issuance). Shows the new award's code once, when a new code was needed.
const replaceForm = document.getElementById('scReplaceForm');
if (replaceForm && award) {
  const msg = document.getElementById('scReplaceMsg');
  replaceForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = document.getElementById('scReplace');
    btn.disabled = true; say(msg, 'Replacing…');
    try {
      const j = await post('/api/v2/scholarship/awards/' + encodeURIComponent(award.dataset.award) + '/replace',
        { soloRule: replaceForm.querySelector('input[name=replaceRule]:checked')?.value });
      say(msg, 'Replacement issued.', 'ok');
      replaceForm.hidden = true;
      document.getElementById('scReplaceText').textContent = j.inviteCode
        ? 'The original is kept, marked replaced, and can no longer become payable. Give the student this new single-use code (shown once):'
        : 'The original is kept, marked replaced, and can no longer become payable. The recipient carried over to the replacement, so no new code is needed.';
      if (j.inviteCode) { const c = document.getElementById('scReplaceCode'); c.textContent = j.inviteCode; c.hidden = false; }
      document.getElementById('scReplaceOpen').href = j.href;
      document.getElementById('scReplaceResult').hidden = false;
    } catch (err) { say(msg, err.message, 'err'); btn.disabled = false; }
  });
}

// Phase 1: the assigned CFI verifies a milestone (onboarding / dual lessons / progress review / solo). The server decides who
// is confirming from the session; only the evidence (entry ids, notes, attestation) is sent from here.
for (const f of document.querySelectorAll('form[data-ms-confirm]')) {
  const msg = f.querySelector('.sc-msg');
  const count = f.querySelector('[data-pick-count]');
  const target = Number(f.dataset.target || 0);
  const picked = () => [...f.querySelectorAll('input[name=entryIds]:checked')].map((x) => x.value);
  const recount = () => { if (count) count.textContent = picked().length + ' selected (needs at least ' + target + ')'; };
  f.addEventListener('change', recount);
  recount();
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = f.querySelector('button[type=submit]');
    const kind = f.dataset.msKind;
    const body = {};
    if (kind === 'cumulative_lessons') body.entryIds = picked();
    if (kind === 'progress_review') body.notes = f.elements.notes.value;
    if (kind === 'first_solo') {
      body.entryId = f.querySelector('input[name=entryId]:checked')?.value || '';
      if (f.elements.attestFirstEver) {
        if (!f.elements.attestFirstEver.checked) { say(msg, 'Tick the first-ever solo attestation first.', 'err'); return; }
        body.attestFirstEver = true;
      }
    }
    const action = f.dataset.msAction === 'recheck' ? 'recheck' : 'confirm';
    btn.disabled = true; say(msg, action === 'recheck' ? 'Re-checking…' : 'Confirming…');
    try {
      await post('/api/v2/scholarship/awards/' + encodeURIComponent(award.dataset.award) + '/milestones/' + encodeURIComponent(f.dataset.msConfirm) + '/' + action, body);
      location.reload();
    } catch (err) { say(msg, err.message, 'err'); btn.disabled = false; }
  });
}

// Phase 1: the sponsor records a manual USD payout made OUTSIDE PilotLog (method, date, reference). Nothing is paid from here.
for (const f of document.querySelectorAll('form.sc-payout')) {
  const msg = f.querySelector('.sc-msg');
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = f.querySelector('button[type=submit]');
    btn.disabled = true; say(msg, 'Recording…');
    const path = f.dataset.payoutMilestone ? 'milestones/' + encodeURIComponent(f.dataset.payoutMilestone) : 'installments/' + encodeURIComponent(f.dataset.payoutInstallment);
    try {
      await post('/api/v2/scholarship/awards/' + encodeURIComponent(award.dataset.award) + '/' + path + '/payout',
        { method: f.elements.method.value, paymentDate: f.elements.paymentDate.value, reference: f.elements.reference.value });
      location.reload();
    } catch (err) { say(msg, err.message, 'err'); btn.disabled = false; }
  });
}
