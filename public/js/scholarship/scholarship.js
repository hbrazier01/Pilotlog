// Scholarship pages (prototype) — browser glue. External module under the strict CSP (no inline script).
// - New award form: posts JSON to /api/v2/scholarship/awards (terms + the rule picker) and shows the single-use invite code once.
// - Award page: the sponsor can replace an unredeemed invite code; the assigned CFI's confirm buttons post
//   {entryId, ruleId, attestFirstEver}. Under the first-ever rule the buttons stay disabled until the CFI ticks the attestation.
// - Redeem page: the signed-in student posts {code}.
// Who confirms is decided by the server from the session cookie; nothing about the reviewer is sent from here.
import { parseDollarsToCents, parsePercentToBp, installmentCents, formatCents } from './terms.js';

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
  const msg = document.getElementById('scMsg');
  const update = () => {
    try {
      const c = parseDollarsToCents(form.elements.amount.value), bp = parsePercentToBp(form.elements.percent.value);
      preview.textContent = formatCents(installmentCents(c, bp));
    } catch { preview.textContent = '—'; }
  };
  form.addEventListener('input', update);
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
