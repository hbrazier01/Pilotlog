/**
 * Play hub: /play, /play/pattern-work, /play/ramp-rush, Amber Vector card, legacy /cockpit redirects,
 * strict CSP, Play nav link, 3-card grid layout, and no arcade buttons on Dashboard or Training.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { renderPlayHub, PLAY_CSP, PLAY_HEADERS } from '../pilotlog-cli/src/lib/play/playPage.mjs';
import { COCKPIT_NAV, renderNav } from '../pilotlog-cli/src/lib/cockpit/chrome.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function serve(dataDir) {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => srv.close(r)) };
}

function isArcadeButton(html) {
  return /data-pattern-link|data-ramp-rush-link|data-play-amber|Pattern Work trainer|RAMP RUSH · LINE-SERVICE GAME|Launch Amber Vector|ambervector\.digitalaviationpool\.com|\/cockpit\/pattern|\/cockpit\/ramp-rush/.test(html);
}

test('page markup: strict-CSP friendly (no inline script/style/handlers) and frames games as arcade', () => {
  const html = renderPlayHub(esc, { demo: true, user: { name: 'X', initials: 'X', role: 'R', account: { signedIn: false } } });
  for (const [, attrs] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    assert.ok(/\bsrc=/.test(attrs) || /type="application\/json"/.test(attrs), `inline executable script: ${attrs}`);
  }
  assert.ok(!/<style\b/i.test(html)); assert.ok(!/\sstyle=/i.test(html)); assert.ok(!/\son[a-z]+=/i.test(html));
  assert.match(html, /<link rel="stylesheet" href="\/js\/play\/play.css">/);
  assert.match(html, /<script type="module" src="\/js\/play\/clock.js">/);
  assert.match(html, /data-play-pattern/); assert.match(html, /data-play-ramp/); assert.match(html, /data-play-amber/);
  assert.match(html, /href="\/play\/pattern-work\?demo=1"/);
  assert.match(html, /href="\/play\/ramp-rush\?demo=1"/);
  assert.match(html, /AMBER VECTOR/);
  assert.match(html, /One-tap flight path/);
  assert.match(html, /One tap is all you get/);
  assert.match(html, /href="https:\/\/ambervector\.digitalaviationpool\.com"/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /Launch Amber Vector ↗/);
  assert.match(html, /href="\/cockpit\?demo=1"/);
  assert.match(html, /Aviation mini-games/);
  assert.match(html, /Not flight training/);
  assert.ok(!/certification syllabus|Training syllabus/i.test(html));
});

test('renderNav adds a subtle Play link without changing COCKPIT_NAV', () => {
  assert.deepEqual(
    COCKPIT_NAV.map((n) => n.label),
    ['Dashboard', 'Brief', 'Replay', 'Radio', 'Flight Plan', 'Logbook', 'Debrief', 'Training', 'Countdown', 'ACS', 'Resources', 'Settings']
  );
  assert.ok(!COCKPIT_NAV.some((n) => n.id === 'play' || /\/play/.test(n.href)));
  const nav = renderNav(esc, { active: 'dashboard', demo: true });
  assert.match(nav, /href="\/play\?demo=1" data-play-link/);
  assert.doesNotMatch(nav, /class="nav-play on"/);
  const on = renderNav(esc, { active: 'play' });
  assert.match(on, /class="nav-play on"/);
  assert.match(on, /href="\/play" data-play-link/);
  const live = renderNav(esc, { active: 'logbook', demo: true, user: { name: 'J', initials: 'J', role: 'R', account: { signedIn: true } } });
  assert.match(live, /href="\/play" data-play-link/);
  assert.doesNotMatch(live, /href="\/play\?demo=1"/);
});

test('GET /play, /play/pattern-work, /play/ramp-rush: 200, strict CSP, assets; Dashboard and Training stay clean; legacy routes redirect', async () => {
  const s = await serve(fs.mkdtempSync(path.join(os.tmpdir(), 'pl-play-')));
  try {
    assert.match(PLAY_CSP, /script-src 'self'(;|$)/); assert.match(PLAY_CSP, /style-src 'self'(;|$)/);
    assert.ok(!/unsafe-inline|unsafe-eval/.test(PLAY_CSP));
    assert.match(PLAY_CSP, /frame-ancestors 'none'/); assert.match(PLAY_CSP, /object-src 'none'/);

    let r = await fetch(s.base + '/play');
    assert.equal(r.status, 200);
    for (const [k, v] of Object.entries(PLAY_HEADERS)) assert.equal(r.headers.get(k), v, k);
    let html = await r.text();
    assert.match(html, />PLAY</); assert.match(html, /PATTERN WORK/); assert.match(html, /RAMP RUSH/); assert.match(html, /AMBER VECTOR/);
    assert.match(html, /data-play-pattern/); assert.match(html, /data-play-ramp/); assert.match(html, /data-play-amber/);
    assert.match(html, /href="https:\/\/ambervector\.digitalaviationpool\.com"/);
    assert.match(html, /target="_blank"/);
    assert.match(html, /rel="noopener noreferrer"/);
    assert.match(html, /Launch Amber Vector ↗/);
    assert.match(html, /href="\/play" data-play-link/);
    assert.ok(!/\sstyle=/.test(html));

    const css = await (await fetch(s.base + '/js/play/play.css')).text();
    assert.match(css, /\.play-grid\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
    assert.match(css, /@media\(max-width:1024px\)/);
    assert.match(css, /@media\(max-width:720px\)\{[\s\S]*?\.play-grid\{grid-template-columns:1fr\}/);

    r = await fetch(s.base + '/play?demo=1');
    assert.equal(r.status, 200);
    html = await r.text();
    assert.match(html, /href="\/play\/pattern-work\?demo=1"/);
    assert.match(html, /href="\/play\/ramp-rush\?demo=1"/);

    r = await fetch(s.base + '/play/pattern-work');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-security-policy'), PLAY_CSP);
    assert.match(await r.text(), /PATTERN WORK/);

    r = await fetch(s.base + '/play/ramp-rush');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-security-policy'), PLAY_CSP);
    assert.match(await r.text(), /RAMP RUSH/);

    r = await fetch(s.base + '/play/chrome.css');
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/css/);
    r = await fetch(s.base + '/js/play/play.css');
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/css/);
    r = await fetch(s.base + '/js/play/clock.js');
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /javascript/);

    r = await fetch(s.base + '/cockpit');
    html = await r.text();
    assert.equal(r.status, 200);
    assert.ok(!isArcadeButton(html), 'Dashboard must not have arcade launch buttons');
    assert.match(html, /href="\/play" data-play-link/);
    assert.doesNotMatch(html, /data-ramp-rush-link|RAMP RUSH · LINE-SERVICE GAME/);

    r = await fetch(s.base + '/cockpit?demo=1');
    html = await r.text();
    assert.ok(!isArcadeButton(html), 'Dashboard demo must not have arcade launch buttons');
    assert.match(html, /href="\/play\?demo=1" data-play-link/);

    r = await fetch(s.base + '/cockpit/training');
    html = await r.text();
    assert.equal(r.status, 200);
    assert.ok(!isArcadeButton(html), 'Training must not have arcade launch buttons');
    assert.match(html, /Lesson plan/);
    assert.match(html, /href="\/play" data-play-link/);
    assert.doesNotMatch(html, /data-pattern-link|Pattern Work trainer/);

    r = await fetch(s.base + '/cockpit/training?demo=1');
    html = await r.text();
    assert.ok(!isArcadeButton(html), 'Training demo must not have arcade launch buttons');
    assert.match(html, /href="\/play\?demo=1" data-play-link/);

    for (const [from, to] of [
      ['/cockpit/pattern', '/play/pattern-work'],
      ['/cockpit/pattern-work', '/play/pattern-work'],
      ['/cockpit/ramp-rush', '/play/ramp-rush'],
      ['/cockpit/pattern?demo=1', '/play/pattern-work?demo=1'],
      ['/cockpit/pattern-work?demo=1', '/play/pattern-work?demo=1'],
      ['/cockpit/ramp-rush?demo=1', '/play/ramp-rush?demo=1'],
    ]) {
      r = await fetch(s.base + from, { redirect: 'manual' });
      assert.equal(r.status, 302, from);
      assert.equal(r.headers.get('location'), to, from);
    }
  } finally { await s.close(); }
});


test('play grid is 3 columns on desktop/laptop and stacks to one column on mobile', () => {
  const css = fs.readFileSync('public/js/play/play.css', 'utf8');
  assert.match(css, /\.play-grid\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css, /@media\(max-width:1024px\)/, 'laptop-width card tightening');
  assert.match(css, /@media\(max-width:720px\)\{[\s\S]*?\.play-grid\{grid-template-columns:1fr\}/, 'mobile stacks to a single column (covers 375px)');
  assert.ok(!/grid-template-columns:repeat\(2,/.test(css), 'no leftover 2-column hub grid');
});

test('public-repo clean: no personal names, employer/club names, or real tail numbers in Play hub files', () => {
  const files = [
    'pilotlog-cli/src/lib/play/playPage.mjs', 'public/js/play/play.css', 'public/js/play/clock.js',
    'docs/play/README.md', 'test/play-hub.test.mjs',
  ];
  const banned = new RegExp(['hol' + 'land', 'bra' + 'zier', 'jet' + 'center', 'as' + 'pen', 'centen' + 'nial', 'K' + 'APA', 'K' + 'CFO', 'N27' + '2DS', 'N50' + '5JF', 'N64' + '8DS', 'N66' + '0PS', 'gis' + 'elle', 'hai' + 'lee', 'phil' + 'lip'].join('|'), 'i');
  for (const f of files) assert.ok(!banned.test(fs.readFileSync(f, 'utf8')), f);
});
