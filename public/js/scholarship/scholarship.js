// Scholarship pages (prototype) — browser glue. External module under the strict CSP (no inline script).
// - New award form: posts JSON to /api/v2/scholarship/awards (terms + the rule picker) and shows the single-use invite code once.
// - Award page: the sponsor can replace an unredeemed invite code; the assigned CFI's confirm buttons post
//   {entryId, ruleId, attestFirstEver}. Under the first-ever rule the buttons stay disabled until the CFI ticks the attestation.
// - Redeem page: the signed-in student posts {code}.
// Who confirms is decided by the server from the session cookie; nothing about the reviewer is sent from here.
import { parseDollarsToCents, parsePercentToBp, installmentCents, formatMoney, ruleSentence } from './terms.js';

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.error || 'Request failed (' + r.status + ')');
  return j;
}
function say(el, text, kind) { if (el) { el.className = 'sc-msg' + (kind ? ' ' + kind : ''); el.textContent = text || ''; } }

const form = document.getElementById('scAwardForm');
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
      const j = await post('/api/v2/scholarship/awards', {
        title: f.title.value, cfiAccountId: f.cfiAccountId.value, payeeId: f.payeeId.value,
        startsOn: f.startsOn.value, endsOn: f.endsOn.value, amount: f.amount.value, percent: f.percent.value, milestone: f.milestone.value,
        soloRule: form.querySelector('input[name=soloRule]:checked')?.value,
      });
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
