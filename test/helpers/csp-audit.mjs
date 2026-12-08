/**
 * Headless-Chrome CSP audit helper: loads a page and returns every securitypolicyviolation event, console error,
 * uncaught page error and failed same-origin request.
 */
export async function auditPage(browser, url, { width = 1280, height = 800, settleMs = 800, interact = null } = {}) {
  const page = await browser.newPage();
  const out = { page, url, status: 0, csp: '', violations: [], consoleErrors: [], pageErrors: [], failed: [] };
  try {
    await page.setViewport({ width, height });
    await page.setCacheEnabled(false); // always a fresh 200, never a 304 revalidation
    await page.evaluateOnNewDocument(() => {
      window.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        window.__cspViolations.push({ directive: e.effectiveDirective, blocked: e.blockedURI, sample: (e.sample || '').slice(0, 80), source: e.sourceFile ? e.sourceFile + ':' + e.lineNumber : '' });
      });
    });
    // Synthetic data only: terrain / imagery tiles are answered locally so no test ever reaches an upstream service.
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==', 'base64');
    await page.setRequestInterception(true);
    page.on('request', (rq) => {
      const u = new URL(rq.url());
      if (u.pathname.startsWith('/api/terrain/')) return rq.respond({ status: 200, contentType: 'image/png', body: PNG });
      if (u.pathname === '/api/imagery/status') return rq.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ enabled: false, attribution: '' }) });
      if (u.pathname.startsWith('/api/imagery/')) return rq.respond({ status: 404, contentType: 'text/plain', body: 'imagery disabled' });
      return rq.continue();
    });
    page.on('console', (m) => {
      const t = m.text();
      if (/Content Security Policy|Refused to/i.test(t)) out.violations.push({ console: t.slice(0, 200) });
      else if (m.type() === 'error') out.consoleErrors.push(t.slice(0, 200));
    });
    page.on('pageerror', (e) => out.pageErrors.push(String(e).slice(0, 200)));
    page.on('requestfailed', (r) => { out.failed.push(r.url().slice(0, 120) + ' ' + (r.failure()?.errorText || '')); });
    const res = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    out.status = res.status();
    out.csp = res.headers()['content-security-policy'] || '';
    if (interact) await interact(page);
    await new Promise((r) => setTimeout(r, settleMs));
    const v = await page.evaluate(() => window.__cspViolations || []);
    out.violations.push(...v);
    out.title = await page.title();
    out.bodyLen = await page.evaluate(() => document.body.innerText.length);
    out.shot = async (file) => page.screenshot({ path: file, fullPage: false });
  } finally { out.close = () => page.close(); }
  return out;
}
