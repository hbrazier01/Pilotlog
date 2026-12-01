// External clock tick for Play pages (strict CSP: no inline script).
const c = document.getElementById('clock');
if (c) {
  const tz = c.dataset.tz || undefined;
  const tick = () => {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZoneName: 'short',
      }).formatToParts(new Date());
      const g = (t) => (parts.find((p) => p.type === t) || {}).value || '';
      c.textContent = `${g('hour')}:${g('minute')}:${g('second')} ${g('timeZoneName')}`;
    } catch {
      c.textContent = `${new Date().toISOString().slice(11, 19)} Z`;
    }
  };
  tick();
  setInterval(tick, 1000);
}
