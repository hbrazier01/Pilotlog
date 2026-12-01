/** Grouped top bar: structure, route coverage, ?demo=1 preservation, active state, CSP hygiene, layout guards. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COCKPIT_NAV, NAV_GROUPS, NAV_SETTINGS, renderNav, chromeCss, navCss } from '../pilotlog-cli/src/lib/cockpit/chrome.mjs';
import { serveNav } from './helpers/nav-server.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SIGNED_IN = { name: 'S', initials: 'S', role: 'R', account: { signedIn: true } };
const hrefs = (html) => [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((m) => m[1]);

test('main bar has 5 top-level items (Dashboard, Logbook, Fly, Training, Play) plus a settings gear', () => {
  const html = renderNav(esc, { active: 'dashboard', demo: true });
  const main = html.split('<div class="nav-main">')[1].split('<div class="nav-r">')[0];
  const tops = [...main.matchAll(/<a class="nav-link[^"]*"[^>]*>([^<]+)<\/a>|<summary class="nav-sum"[^>]*>([^<]+)<\/summary>|<a class="nav-play[^"]*"[^>]*>([^<]+)<\/a>/g)].map((m) => m[1] || m[2] || m[3]);
  assert.deepEqual(tops, ['Dashboard', 'Logbook', 'Fly', 'Training', 'Play']);
  assert.match(html, /class="nav-gear" href="\/cockpit\/settings\?demo=1" aria-label="Settings"/);
  assert.deepEqual(NAV_GROUPS.map((g) => g.label), ['Dashboard', 'Logbook', 'Fly', 'Training']);
  assert.deepEqual(NAV_GROUPS.find((g) => g.label === 'Logbook').items.map((i) => i.label), ['Logbook', 'Debrief', 'Import CSV', 'Club Switch Packet', 'Ramp Mode']);
  assert.deepEqual(NAV_GROUPS.find((g) => g.label === 'Fly').items.map((i) => i.label), ['Pre-Lesson Brief', 'Flight Plan', 'Replay', 'Radio']);
  assert.deepEqual(NAV_GROUPS.find((g) => g.label === 'Training').items.map((i) => i.label), ['Training', 'Checkride Countdown', 'ACS', 'Resources']);
});

test('every existing route stays reachable from the grouped nav (plus Import, Club Switch Packet, Ramp Mode, Play)', () => {
  const reachable = new Set([NAV_SETTINGS.href, ...NAV_GROUPS.flatMap((g) => (g.items ? g.items.map((i) => i.href) : [g.href]))]);
  for (const n of COCKPIT_NAV) assert.ok(reachable.has(n.href), `${n.href} reachable`);
  for (const h of ['/cockpit/import', '/cockpit/handoff', '/ramp/']) assert.ok(reachable.has(h), h);
  assert.ok(hrefs(renderNav(esc, { active: 'x', demo: true })).includes('/play?demo=1'));
});

test('?demo=1 is on every cockpit/play link when signed out in demo mode, and on none once signed in', () => {
  const demo = hrefs(renderNav(esc, { active: 'brief', demo: true })).filter((h) => h !== '/signin');
  assert.ok(demo.length >= 14, `links: ${demo.length}`);
  for (const h of demo) assert.ok(h === '/ramp/' || h.endsWith('?demo=1'), `${h} keeps demo`);
  const live = hrefs(renderNav(esc, { active: 'brief', demo: true, user: SIGNED_IN }));
  for (const h of live) assert.ok(!h.includes('demo=1'), `${h} has no demo query when signed in`);
  assert.ok(!hrefs(renderNav(esc, { active: 'brief' })).some((h) => h.includes('demo=1')));
});

test('active state: current item is highlighted with aria-current and its parent group is marked on', () => {
  for (const g of NAV_GROUPS) for (const item of g.items || [g]) {
    const html = renderNav(esc, { active: item.id, demo: true });
    assert.equal((html.match(/aria-current="page"/g) || []).length, 1, `${item.id}: exactly one current page`);
    if (g.items) assert.match(html, new RegExp(`<details class="nav-group on" data-nav-group>\\s*<summary class="nav-sum"[^>]*>${g.label}<`), `${item.id}: ${g.label} group on`);
    assert.equal((html.match(/class="nav-group on"/g) || []).length, g.items ? 1 : 0);
  }
  assert.match(renderNav(esc, { active: 'settings' }), /class="nav-gear on"[^>]*aria-current="page"|class="nav-gear on" href[^>]*aria-current="page"/);
  assert.match(renderNav(esc, { active: 'play' }), /class="nav-play on"/);
  assert.equal((renderNav(esc, { active: 'play' }).match(/class="nav-group on"/g) || []).length, 0);
});

test('nav markup is CSP-clean: no inline script, style, style= or on*= handlers; dropdowns are native <details>', () => {
  const html = renderNav(esc, { active: 'logbook', demo: true });
  assert.ok(!/<style\b/i.test(html) && !/\sstyle=/i.test(html) && !/\son[a-z]+=/i.test(html));
  for (const [, attrs] of html.matchAll(/<script\b([^>]*)>/g)) assert.match(attrs, /\bsrc="\/js\/nav\.js"/);
  assert.equal((html.match(/<details /g) || []).length, 3);
  assert.equal((html.match(/<summary /g) || []).length, 3);
});

test('layout guards: nav column can shrink, status cluster cannot, no horizontal scroller', () => {
  const css = navCss();
  assert.match(css, /\.nav-main\{[^}]*min-width:0/);
  assert.match(css, /\.nav-r\{[^}]*flex:0 0 auto/);
  assert.match(css, /nav\.top \.brand\{[^}]*flex:0 0 auto/);
  assert.ok(!/overflow-x:auto/.test(css), 'dropdowns would clip inside a scroller');
  assert.ok(!/position:sticky/.test(chromeCss()), 'no sticky account cluster painting over nav items');
  assert.match(css, /max-width:860px\).*\.nav-main\{order:3;flex:1 0 100%/, 'collapses to its own row on narrow screens');
});

test('/js/nav.js is served and handles Escape, outside click and one-open-at-a-time', async () => {
  const src = fs.readFileSync('public/js/nav.js', 'utf8');
  assert.match(src, /'Escape'/); assert.match(src, /document\.addEventListener\('click'/); assert.match(src, /closeAll\(g\)/);
  const s = await serveNav();
  try {
    const r = await fetch(s.base + '/js/nav.js'); assert.equal(r.status, 200);
    for (const p of ['/play', '/cockpit?demo=1', '/cockpit/training?demo=1', '/cockpit/import?demo=1', '/cockpit/handoff?demo=1', '/cockpit/logbook?demo=1']) {
      const h = await (await fetch(s.base + p)).text();
      assert.match(h, /<script type="module" src="\/js\/nav\.js"><\/script>/, p);
      assert.match(h, /<details class="nav-group/, p);
    }
    // Dashboard and Training bodies stay free of arcade buttons
    for (const p of ['/cockpit?demo=1', '/cockpit/training?demo=1']) {
      const body = (await (await fetch(s.base + p)).text()).replace(/<nav class="top">[\s\S]*?<\/nav>/, '');
      assert.ok(!/data-play-|Launch Pattern Work|Launch Ramp Rush|href="\/play/.test(body), `${p} body has no arcade buttons`);
    }
  } finally { await s.close(); }
});
