/**
 * ACS page: segmented status control. Clicking a pill updates the row at once, saves through
 * PUT /api/checkride/acs/:taskId {status}, and rolls back with a message if the save fails.
 * Demo (signed-out sample) pills are rendered disabled, so nothing here runs for them.
 */
const msg = document.getElementById('axMsg');
const say = (t) => { if (msg) msg.textContent = t || ''; };
const STATUSES = ['not_started', 'introduced', 'proficient'];

function setStatus(seg, status) {
  seg.querySelectorAll('.ax-opt').forEach((b) => {
    const on = b.dataset.status === status;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}
const statusOf = (seg) => seg.querySelector('.ax-opt.on')?.dataset.status || 'not_started';

function recount() {
  const total = { not_started: 0, introduced: 0, proficient: 0 };
  document.querySelectorAll('.ax-area').forEach((area) => {
    const c = { not_started: 0, introduced: 0, proficient: 0 };
    area.querySelectorAll('.ax-seg').forEach((seg) => { const s = statusOf(seg); c[s]++; total[s]++; });
    const pr = area.querySelector('[data-pr]'), inn = area.querySelector('[data-in]');
    if (pr) pr.textContent = String(c.proficient);
    if (inn) inn.textContent = String(c.introduced);
  });
  const set = (k, v) => { const el = document.querySelector(`[data-sum="${k}"]`); if (el) el.textContent = String(v); };
  for (const s of STATUSES) set(s, total[s]);
  set('started', total.proficient + total.introduced);
}

document.querySelectorAll('.ax-seg[data-task]').forEach((seg) => {
  seg.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('.ax-opt');
    if (!btn || btn.disabled || seg.dataset.busy) return;
    const next = btn.dataset.status, prev = statusOf(seg);
    if (next === prev) return;
    say('');
    setStatus(seg, next); recount();
    seg.dataset.busy = '1';
    try {
      const r = await fetch('/api/checkride/acs/' + encodeURIComponent(seg.dataset.task), {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: next }),
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        setStatus(seg, prev); recount(); say(j.error || 'Save failed. Your change was not kept.');
      }
    } catch {
      setStatus(seg, prev); recount(); say('Save failed. Check your connection and try again.');
    } finally { delete seg.dataset.busy; }
  });
});
