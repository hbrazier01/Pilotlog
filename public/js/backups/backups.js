// Backups page: the only script is "Retry anchoring now" (strict CSP: external module, no inline handlers).
for (const btn of document.querySelectorAll('[data-retry-anchor]')) {
  btn.addEventListener('click', async () => {
    const msg = document.getElementById('bkMsg');
    btn.disabled = true;
    try {
      const r = await fetch('/api/v2/backups/' + encodeURIComponent(btn.dataset.retryAnchor) + '/anchor/retry', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const j = await r.json().catch(() => ({}));
      if (msg) { msg.textContent = r.ok ? 'Queued. Refresh in a minute to see the result.' : (j.error || 'Retry failed (' + r.status + ').'); msg.className = 'bk-msg ' + (r.ok ? 'ok' : 'err'); }
    } finally { btn.disabled = false; }
  });
}
