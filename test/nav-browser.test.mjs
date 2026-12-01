/**
 * Top-bar regression (headless Chrome): the grouped nav must never collide with the SAMPLE pill, clock, account chip or
 * settings gear at 1440, 1280, 1024, tablet and phone widths, signed out and signed in, on every page that renders it.
 * Also covers dropdown keyboard/outside-click behavior, active-state highlighting and the strict-CSP pages (no violations).
 * Skipped when no Chrome is installed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serveNav } from './helpers/nav-server.mjs';

let puppeteer = null, chrome = '';
try { puppeteer = (await import('puppeteer')).default; chrome = puppeteer.executablePath(); } catch { /* not installed */ }
const haveChrome = !!chrome && fs.existsSync(chrome);
const skip = haveChrome ? false : 'Chrome not installed (PUPPETEER_SKIP_DOWNLOAD)';

const PAGES = ['/play', '/cockpit?demo=1', '/cockpit/logbook?demo=1', '/cockpit/import?demo=1', '/cockpit/handoff?demo=1',
  '/cockpit/training?demo=1', '/cockpit/countdown?demo=1', '/cockpit/brief?demo=1', '/cockpit/settings?demo=1'];
const VIEWPORTS = [[1440, 900], [1280, 800], [1024, 768], [768, 1024], [375, 812], [360, 740]];

/** Runs in the page: rects of every nav-main control and every nav-r control (visible only). */
function measure() {
  const box = (el) => { const r = el.getBoundingClientRect(); return { t: (el.textContent || '').trim().slice(0, 24) || el.className, l: r.left, r: r.right, tp: r.top, b: r.bottom, w: r.width, h: r.height }; };
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const main = [...document.querySelectorAll('.nav-main > a, .nav-main > details > summary')].filter(vis).map(box);
  const right = [...document.querySelectorAll('.nav-r > *')].filter(vis).map(box);
  const brand = [...document.querySelectorAll('nav.top .brand')].filter(vis).map(box);
  return { main, right, brand, vw: window.innerWidth, scrollW: document.querySelector('nav.top').scrollWidth, navW: document.querySelector('nav.top').clientWidth };
}
const hit = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.tp < b.b - 0.5 && b.tp < a.b - 0.5;

test('nav bounding boxes never overlap and never leave the viewport (all widths, signed out + in, all pages)', { skip, timeout: 240000 }, async () => {
  const out = await serveNav({ signedIn: false }); const inn = await serveNav({ signedIn: true });
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const failures = []; let checks = 0;
  try {
    for (const [srv, who] of [[out, 'signed-out'], [inn, 'signed-in']]) {
      const page = await browser.newPage();
      for (const [w, h] of VIEWPORTS) {
        await page.setViewport({ width: w, height: h });
        for (const p of PAGES) {
          const url = srv.base + (who === 'signed-in' ? p.replace('?demo=1', '') : p);
          await page.goto(url, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('nav.top .nav-r');
          const m = await page.evaluate(measure);
          const all = [...m.main, ...m.right, ...m.brand];
          assert.ok(m.main.length >= 4 && m.right.length >= 2, `nav rendered: ${who} ${w} ${p}`);
          for (let i = 0; i < all.length; i++) {
            checks++;
            const a = all[i];
            if (a.l < -0.5 || a.r > m.vw + 0.5) failures.push(`${who} ${w}x${h} ${p}: "${a.t}" outside viewport (${a.l | 0}..${a.r | 0} of ${m.vw})`);
            for (let j = i + 1; j < all.length; j++) if (hit(a, all[j])) failures.push(`${who} ${w}x${h} ${p}: "${a.t}" overlaps "${all[j].t}"`);
          }
          // desktop: nav row stays on one line and keeps breathing room before the status cluster
          if (w >= 1024) {
            const lastMain = Math.max(...m.main.map((x) => x.r)), firstRight = Math.min(...m.right.map((x) => x.l));
            if (firstRight - lastMain < 24) failures.push(`${who} ${w}x${h} ${p}: only ${(firstRight - lastMain) | 0}px between nav and status cluster`);
            if (Math.max(...m.main.map((x) => x.tp)) - Math.min(...m.main.map((x) => x.tp)) > 4) failures.push(`${who} ${w}x${h} ${p}: nav wrapped at desktop width`);
          }
          if (m.scrollW > m.navW + 1) failures.push(`${who} ${w}x${h} ${p}: nav overflows its bar (${m.scrollW} > ${m.navW})`);
        }
      }
      await page.close();
    }
  } finally { await browser.close(); await out.close(); await inn.close(); }
  assert.deepEqual(failures, []);
  console.log(`# nav overlap check: ${checks} element checks, ${failures.length} overlaps`);
});

test('dropdowns: click opens one at a time, Esc and outside-click close, menus stay on-screen, active page + parent highlighted, no CSP errors', { skip, timeout: 120000 }, async () => {
  const s = await serveNav();
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  try {
    for (const [w, h] of [[1280, 800], [375, 812]]) {
      const page = await browser.newPage(); await page.setViewport({ width: w, height: h });
      const problems = [];
      page.on('pageerror', (e) => problems.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) problems.push(m.text()); });
      await page.goto(`${s.base}/play?demo=1`, { waitUntil: 'networkidle0' });
      const openCount = () => page.evaluate(() => document.querySelectorAll('details[data-nav-group][open]').length);
      assert.equal(await openCount(), 0);
      const sums = await page.$$('details[data-nav-group] > summary');
      assert.equal(sums.length, 3);
      await sums[0].click(); assert.equal(await openCount(), 1);
      await sums[1].click(); assert.equal(await openCount(), 1, 'opening another closes the first');
      const menu = await page.evaluate(() => { const r = document.querySelector('details[open] .nav-menu').getBoundingClientRect(); return { l: r.left, r: r.right, vw: innerWidth }; });
      assert.ok(menu.l >= 0 && menu.r <= menu.vw, `menu on-screen at ${w}`);
      await page.keyboard.press('Escape'); assert.equal(await openCount(), 0, 'Esc closes');
      assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'SUMMARY', 'Esc returns focus to the trigger');
      await sums[2].click(); assert.equal(await openCount(), 1);
      await page.mouse.click(w / 2, h - 20); assert.equal(await openCount(), 0, 'outside click closes');
      await sums[0].focus(); await page.keyboard.press('ArrowDown');
      assert.equal(await openCount(), 1, 'ArrowDown opens'); assert.equal(await page.evaluate(() => document.activeElement?.closest('.nav-menu') ? 1 : 0), 1, 'and focuses the first item');
      await page.keyboard.press('Escape');
      assert.deepEqual(problems, [], 'no console/CSP errors on the strict-CSP /play page');
      // active state: current page highlighted inside its group, and the group trigger itself is highlighted
      await page.goto(`${s.base}/cockpit/countdown?demo=1`, { waitUntil: 'domcontentloaded' });
      const act = await page.evaluate(() => ({
        group: document.querySelector('details.nav-group.on > summary')?.textContent.trim(),
        item: document.querySelector('.nav-menu a.on')?.textContent.trim(),
        cur: document.querySelector('.nav-menu a.on')?.getAttribute('aria-current'),
        others: document.querySelectorAll('.nav-link.on, .nav-play.on').length,
      }));
      assert.deepEqual(act, { group: 'Training', item: 'Checkride Countdown', cur: 'page', others: 0 });
      await page.close();
    }
  } finally { await browser.close(); await s.close(); }
});
