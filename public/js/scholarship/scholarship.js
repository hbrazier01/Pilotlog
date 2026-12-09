// Scholarship pages (prototype) — browser glue. External module under the strict CSP (no inline script).
// The new-award form posts JSON to /api/v2/scholarship/awards; the CFI's confirm buttons post {entryId, ruleId}.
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
        title: f.title.value, recipientEmail: f.recipientEmail.value, cfiAccountId: f.cfiAccountId.value, payeeId: f.payeeId.value,
        startsOn: f.startsOn.value, endsOn: f.endsOn.value, amount: f.amount.value, percent: f.percent.value, milestone: f.milestone.value,
      });
      location.href = j.href;
    } catch (err) { say(msg, err.message, 'err'); btn.disabled = false; }
  });
}

const award = document.getElementById('scAward');
if (award) {
  const rule = document.getElementById('scInstallment')?.dataset.rule || undefined;
  const msg = document.getElementById('scMsg');
  for (const b of document.querySelectorAll('[data-confirm-entry]')) {
    b.addEventListener('click', async () => {
      for (const x of document.querySelectorAll('[data-confirm-entry]')) x.disabled = true;
      say(msg, 'Confirming…');
      try {
        await post('/api/v2/scholarship/awards/' + encodeURIComponent(award.dataset.award) + '/confirm', { entryId: b.dataset.confirmEntry, ruleId: rule });
        location.reload();
      } catch (err) {
        say(msg, err.message, 'err');
        for (const x of document.querySelectorAll('[data-confirm-entry]')) x.disabled = false;
      }
    });
  }
}
