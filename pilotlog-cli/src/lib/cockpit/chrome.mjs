/** Shared glass-cockpit chrome: nav, tokens, shell HTML helpers. */
import { FAVICON_LINKS } from './favicon.mjs';
import { createHash } from 'node:crypto';
import { conditionsCss } from '../weather/conditions.mjs';
import { snapshotBackupEnabled } from '../snapshots/flag.mjs';

export const COCKPIT_NAV = [
  { href: '/cockpit', id: 'dashboard', label: 'Dashboard' },
  { href: '/cockpit/brief', id: 'brief', label: 'Brief' },
  { href: '/cockpit/replay', id: 'replay', label: 'Replay' },
  { href: '/cockpit/radio', id: 'radio', label: 'Radio' },
  { href: '/cockpit/logbook', id: 'logbook', label: 'Logbook' },
  { href: '/cockpit/debrief', id: 'debrief', label: 'Debrief' },
  { href: '/cockpit/training', id: 'training', label: 'Training' },
  { href: '/cockpit/countdown', id: 'countdown', label: 'Countdown' },
  { href: '/cockpit/acs', id: 'acs', label: 'ACS' },
  { href: '/cockpit/resources', id: 'resources', label: 'Resources' },
  { href: '/cockpit/settings', id: 'settings', label: 'Settings' },
];

/**
 * Grouped top bar (5 items + a gear). Every COCKPIT_NAV route, plus Import, Club Switch Packet and Ramp Mode, is
 * reachable from here. `demo: false` marks links that must not carry ?demo=1 (the Ramp PWA ignores it).
 */
export const NAV_GROUPS = [
  { id: 'dashboard', label: 'Dashboard', href: '/cockpit' },
  { id: 'logbook-group', label: 'Logbook', items: [
    { id: 'logbook', label: 'Logbook', href: '/cockpit/logbook' },
    { id: 'debrief', label: 'Debrief', href: '/cockpit/debrief' },
    { id: 'import', label: 'Import CSV', href: '/cockpit/import' },
    { id: 'handoff', label: 'Club Switch Packet', href: '/cockpit/handoff' },
    { id: 'ramp', label: 'Ramp Mode', href: '/ramp/', demo: false },
  ] },
  { id: 'fly-group', label: 'Fly', items: [
    { id: 'brief', label: 'Pre-Lesson Brief', href: '/cockpit/brief' },
    { id: 'replay', label: 'Replay', href: '/cockpit/replay' },
    { id: 'radio', label: 'Radio', href: '/cockpit/radio' },
  ] },
  { id: 'training-group', label: 'Training', items: [
    { id: 'training', label: 'Training', href: '/cockpit/training' },
    { id: 'countdown', label: 'Checkride Countdown', href: '/cockpit/countdown' },
    { id: 'acs', label: 'ACS', href: '/cockpit/acs' },
    { id: 'resources', label: 'Resources', href: '/cockpit/resources' },
  ] },
];
/** Backups (tamper-evident logbook snapshots) sits under Logbook, right after Import CSV, only when its flag is on. */
export const NAV_BACKUPS = { id: 'backups', label: 'Backups', href: '/backups', demo: false };
export function navGroups(env = process.env) {
  if (!snapshotBackupEnabled(env)) return NAV_GROUPS;
  return NAV_GROUPS.map((g) => {
    if (g.id !== 'logbook-group') return g;
    const items = [...g.items];
    const at = items.findIndex((n) => n.id === 'import');
    items.splice(at < 0 ? items.length : at + 1, 0, NAV_BACKUPS);
    return { ...g, items };
  });
}
export const NAV_SETTINGS = { id: 'settings', label: 'Settings', href: '/cockpit/settings' };

/** Query appended to cockpit links only on the signed-out sample-data path. A session never carries ?demo=1. */
export function demoQ(demo, user = null) {
  if (!demo || user?.account?.signedIn) return '';
  return '?demo=1';
}

export function chromeCss() {
  return `:root{--bg:#03060f;--panel:rgba(14,22,40,.72);--line:rgba(120,160,255,.14);--txt:#e6edf7;--dim:#7d8aa5;--cy:#22d3ee;--gr:#34f5a0;--mg:#f472d0;--am:#fbbf24;--mono:ui-monospace,'SF Mono','JetBrains Mono',Menlo,Consolas,monospace}
*{box-sizing:border-box;margin:0;padding:0}
body{background:radial-gradient(1400px 700px at 50% -220px,#0c1a3a 0,transparent 55%),radial-gradient(900px 500px at 100% 100%,#1a0b2e66,transparent),var(--bg);color:var(--txt);font:14px/1.45 -apple-system,BlinkMacSystemFont,'Inter','Segoe UI',sans-serif;min-height:100vh;-webkit-font-smoothing:antialiased}
body:before{content:"";position:fixed;inset:0;pointer-events:none;background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:48px 48px;mask-image:radial-gradient(ellipse at 50% 15%,#000 0,transparent 72%);opacity:.3}
a{color:var(--cy);text-decoration:none}
.mono{font-family:var(--mono);font-variant-numeric:tabular-nums}.dim{color:var(--dim)}.c{color:var(--cy)}.ok{color:var(--gr)}.am{color:var(--am)}.mg{color:var(--mg)}
.page{position:relative;max-width:1280px;margin:0 auto;padding:16px 18px 48px}
${navCss()}
a.play-back{display:inline-block;margin-top:10px;font:600 11px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}
a.play-back:hover{color:var(--cy)}
.live{display:inline-flex;align-items:center;gap:6px;color:var(--gr)}.live:before{content:"";width:7px;height:7px;border-radius:50%;background:var(--gr);box-shadow:0 0 8px var(--gr);animation:blink 1.6s infinite}
@keyframes blink{50%{opacity:.35}}
.demo{color:var(--mg);border:1px solid rgba(244,114,208,.45);padding:3px 8px;border-radius:999px}
.userchip{display:inline-flex;align-items:center;gap:8px;padding:4px 10px 4px 4px;border-radius:999px;border:1px solid var(--line);background:rgba(255,255,255,.03)}
.userchip .av{width:26px;height:26px;border-radius:50%;background:linear-gradient(135deg,#0891b2,#f472d0);display:grid;place-items:center;font:700 10px var(--mono);color:#031018}
.userchip .nm{font:600 10px var(--mono);letter-spacing:.08em;color:var(--txt);line-height:1.2}
.userchip .role{font:600 8px var(--mono);letter-spacing:.12em;color:var(--dim)}
.glass{background:var(--panel);border:1px solid var(--line);border-radius:20px;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 1px 0 rgba(255,255,255,.04) inset,0 24px 60px -32px #000}
.eyebrow{font:600 10px var(--mono);letter-spacing:.2em;text-transform:uppercase;color:var(--dim)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;background:linear-gradient(180deg,#14324a,#0c2234);color:var(--cy);border:1px solid rgba(34,211,238,.45);border-radius:10px;padding:10px 14px;font:600 12px inherit;cursor:pointer;letter-spacing:.04em}
.btn:hover{box-shadow:0 0 18px rgba(34,211,238,.25)}.btn.sm{padding:6px 10px;font-size:11px}
.btn:disabled{opacity:.4;cursor:not-allowed}
.btn.ghost{background:transparent;color:var(--dim);border-style:dashed}
input,select,textarea{background:rgba(3,6,15,.7);color:var(--txt);border:1px solid #26314a;border-radius:8px;padding:8px 10px;font:12px var(--mono);width:100%}
input:focus,select:focus,textarea:focus{outline:none;border-color:var(--cy);box-shadow:0 0 0 3px rgba(34,211,238,.15)}
table.grid{width:100%;border-collapse:collapse;font-size:13px}
table.grid th{text-align:left;font:600 10px var(--mono);letter-spacing:.14em;color:var(--dim);padding:8px 6px;border-bottom:1px solid var(--line)}
table.grid td{padding:10px 6px;border-bottom:1px solid rgba(255,255,255,.05);vertical-align:top}
.pill{font:700 8px var(--mono);letter-spacing:.1em;padding:2px 7px;border-radius:999px;display:inline-block}
.pill.go{background:var(--gr);color:#06281c}.pill.caut{background:var(--am);color:#1a1200}.pill.nogo{background:#fb7185;color:#1a0505}
.pill.ok{background:var(--gr);color:#06281c}.pill.warn{background:var(--am);color:#1a1200}.pill.dim{background:rgba(255,255,255,.08);color:var(--dim)}
${accountCss()}
@media(max-width:720px){.page{padding:12px 10px 40px}.userchip .role,.nav-r .clock{display:none}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
}

/** Top bar: brand | grouped nav (min-width:0, wraps to its own row when narrow) | status cluster (never shrinks). */
export function navCss() {
  return `nav.top{position:relative;display:flex;align-items:center;gap:6px 14px;margin-bottom:18px;padding:6px 0 10px;border-bottom:1px solid var(--line)}
nav.top .brand{flex:0 0 auto;font-family:var(--mono);font-size:12px;letter-spacing:.22em;color:var(--cy);white-space:nowrap;display:flex;align-items:center;gap:8px}
nav.top a.brand{text-decoration:none}nav.top a.brand:hover{color:var(--txt)}nav.top a.brand:focus-visible{outline:2px solid var(--cy);outline-offset:3px;border-radius:6px}
nav.top .brand:before{content:"";width:18px;height:18px;background:conic-gradient(from 210deg,var(--cy),var(--mg),var(--am),var(--cy));border-radius:50%;box-shadow:0 0 12px rgba(34,211,238,.5)}
.nav-main{flex:1 1 auto;min-width:0;display:flex;align-items:center;flex-wrap:wrap;gap:2px 4px}
.nav-link,.nav-sum,.nav-play,.nav-gear{display:inline-flex;align-items:center;gap:6px;color:var(--dim);font-size:11px;letter-spacing:.1em;text-transform:uppercase;padding:7px 12px;border-radius:999px;white-space:nowrap;border-bottom:2px solid transparent;cursor:pointer;background:none;border-top:0;border-left:0;border-right:0;font-family:inherit}
.nav-link:hover,.nav-sum:hover,.nav-gear:hover{color:var(--txt);background:rgba(255,255,255,.05)}
.nav-link.on,.nav-group.on>.nav-sum,.nav-gear.on{color:var(--txt);background:rgba(34,211,238,.1);box-shadow:inset 0 0 0 1px rgba(34,211,238,.4);border-bottom-color:var(--cy)}
.nav-group{position:relative}
.nav-sum{list-style:none;user-select:none}
.nav-sum::-webkit-details-marker{display:none}
.nav-sum::after{content:"";width:5px;height:5px;margin:-3px 0 0 2px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg);transition:transform .15s}
.nav-group[open]>.nav-sum{color:var(--txt);background:rgba(255,255,255,.06)}
.nav-group[open]>.nav-sum::after{transform:rotate(225deg);margin-top:3px}
.nav-sum:focus-visible,.nav-link:focus-visible,.nav-play:focus-visible,.nav-gear:focus-visible,.nav-menu a:focus-visible{outline:2px solid var(--cy);outline-offset:2px}
.nav-menu{position:absolute;z-index:50;top:calc(100% + 8px);left:0;min-width:220px;display:flex;flex-direction:column;gap:2px;padding:6px;border-radius:14px;border:1px solid var(--line);background:rgba(8,14,28,.97);box-shadow:0 18px 48px -12px #000,0 1px 0 rgba(255,255,255,.04) inset;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
.nav-menu a{display:block;padding:9px 12px;border-radius:9px;color:var(--dim);font-size:11px;letter-spacing:.1em;text-transform:uppercase;white-space:nowrap}
.nav-menu a:hover{color:var(--txt);background:rgba(255,255,255,.06)}
.nav-menu a.on{color:var(--txt);background:rgba(34,211,238,.12);box-shadow:inset 2px 0 0 var(--cy)}
.nav-play{margin-left:6px;letter-spacing:.16em;border:1px solid rgba(251,191,36,.28)}
.nav-play:hover{color:var(--am);border-color:rgba(251,191,36,.45)}
.nav-play.on{color:var(--am);background:rgba(251,191,36,.1);box-shadow:inset 0 0 0 1px rgba(251,191,36,.45);border-bottom-color:var(--am)}
.nav-r{flex:0 0 auto;margin-left:auto;display:flex;align-items:center;gap:10px;font:600 10px var(--mono);letter-spacing:.1em;color:var(--dim);white-space:nowrap}
.nav-gear{padding:0;width:30px;height:30px;justify-content:center;font-size:15px;letter-spacing:0;border:1px solid var(--line);border-radius:50%}
@media(max-width:860px){nav.top{flex-wrap:wrap}.nav-r{order:2}.nav-main{order:3;flex:1 0 100%;margin-top:4px}.nav-group{position:static}.nav-menu{left:0;right:0;min-width:0}}
@media(max-width:420px){.nav-main{gap:0}.nav-link,.nav-sum,.nav-play{padding:7px 8px;letter-spacing:.04em;font-size:10px}.nav-sum::after{margin-left:0}.nav-play{margin-left:0}nav.top .brand{letter-spacing:.14em}}`;
}

/** Accounts v2 sign-in chip + SAMPLE banner styles (ported from PR #11; also used by cockpitView's stylesheet). */
export function accountCss() {
  return `.acct{display:inline-flex;align-items:center;gap:7px;padding:5px 6px 5px 11px;border-radius:999px;border:1px solid rgba(34,211,238,.35);background:linear-gradient(180deg,rgba(20,50,74,.55),rgba(12,34,52,.4));font:600 10px var(--mono);letter-spacing:.08em;color:var(--txt);white-space:nowrap}
.acct .dot{width:7px;height:7px;border-radius:50%;background:var(--gr);box-shadow:0 0 8px var(--gr)}
.acct a,.acct button{font:600 9px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--dim);background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:999px;padding:4px 8px;cursor:pointer;text-decoration:none}
.acct a:hover,.acct button:hover{color:var(--txt);border-color:rgba(34,211,238,.5)}
.acct.out{padding:0;border:0;background:none}
.acct.out a{color:#031018;background:linear-gradient(90deg,var(--cy),#7ff3ff);border:0;padding:7px 13px;font-size:10px;box-shadow:0 0 16px rgba(34,211,238,.35)}
.signin-banner{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:-4px 0 14px;padding:10px 14px;border-radius:14px;border:1px solid rgba(34,211,238,.3);background:linear-gradient(90deg,rgba(34,211,238,.12),rgba(244,114,208,.06));font:600 12px/1.4 var(--mono);color:var(--txt)}
.signin-banner b{color:var(--cy)}.signin-banner a{color:var(--cy)}
@media(max-width:1440px){.nav-r:has(.acct) .userchip{display:none}}
@media(max-width:1000px){.nav-r:has(.acct) .clock{display:none}}
@media(max-width:720px){.nav-r:has(.acct) .live{display:none}.signin-banner{font-size:11px;padding:9px 12px}}`;
}

/** Sign-in chip. `account` undefined = legacy (flag off) pages: no chip, output byte-identical to before. */
export function renderAccountChip(esc, account) {
  if (!account) return '';
  if (!account.signedIn) return '<span class="acct out" id="acct"><a href="/signin">Sign in</a></span>';
  return '<span class="acct" id="acct" title="Signed in"><span class="dot"></span><a href="/account">Account</a>' +
    '<button type="button" data-acct="signout">Sign out</button></span><script type="module" src="/js/accounts.js"></script>';
}

export function renderNav(esc, { active, demo = false, user = null, timeZone = '', env = process.env } = {}) {
  const signedIn = !!user?.account?.signedIn;
  const showDemo = !!demo && !signedIn;
  const q = demoQ(showDemo, user);
  const hrefFor = (item) => {
    const base = item.href === '/cockpit' ? `/cockpit${q}` : item.demo === false ? item.href : `${item.href}${q}`;
    return esc(base);
  };
  const itemHtml = (n) => `<a${n.id === active ? ' class="on"' : ''} href="${hrefFor(n)}"${n.id === active ? ' aria-current="page"' : ''} role="menuitem">${esc(n.label)}</a>`;
  const groups = navGroups(env).map((g) => {
    if (!g.items) {
      return `<a class="nav-link${g.id === active ? ' on' : ''}" href="${hrefFor(g)}"${g.id === active ? ' aria-current="page"' : ''}>${esc(g.label)}</a>`;
    }
    const on = g.items.some((n) => n.id === active);
    return `<details class="nav-group${on ? ' on' : ''}" data-nav-group>
      <summary class="nav-sum" aria-haspopup="menu">${esc(g.label)}</summary>
      <div class="nav-menu" role="menu" aria-label="${esc(g.label)}">${g.items.map(itemHtml).join('')}</div>
    </details>`;
  }).join('\n    ');
  const playCls = 'nav-play' + (active === 'play' ? ' on' : '');
  const gearCls = 'nav-gear' + (active === NAV_SETTINGS.id ? ' on' : '');
  const u = user || (showDemo
    ? { name: 'JORDAN P.', role: 'PRIVATE PILOT STUDENT', initials: 'JP', sample: true }
    : { name: 'PILOT', role: 'PRIVATE PILOT STUDENT', initials: 'P', sample: false });
  return `<nav class="top">
  <a class="brand" href="${esc(`/cockpit${q}`)}" aria-label="PilotLog home">PILOTLOG</a>
  <div class="nav-main">
    ${groups}
    <a class="${playCls}" href="/play${q}" data-play-link>Play</a>
  </div>
  <div class="nav-r">
    ${showDemo ? '<span class="demo">SAMPLE</span>' : '<span class="live">LIVE</span>'}
    <span class="clock" id="clock" data-tz="${esc(timeZone || '')}">—</span>
    <div class="userchip" title="${esc(u.sample ? 'Sample pilot identity' : u.name)}">
      <span class="av">${esc(u.initials || 'JP')}</span>
      <span><span class="nm">${esc(u.name)}</span><br><span class="role">${esc(u.role)}</span></span>
    </div>${u.account ? `
    ${renderAccountChip(esc, u.account)}` : ''}
    <a class="${gearCls}" href="${hrefFor(NAV_SETTINGS)}" aria-label="Settings" title="Settings"${active === NAV_SETTINGS.id ? ' aria-current="page"' : ''}>&#9881;&#xFE0E;</a>
  </div>
</nav><script type="module" src="/js/nav.js"></script>${u.account && !u.account.signedIn ? `
<div class="signin-banner" role="note"><span>You're viewing <b>SAMPLE</b> data.</span><span class="dim"><a href="/signin">Sign in</a> with email or a passkey to see and save your own logbook, settings and replays.</span></div>` : ''}`;
}

export function clockScript() {
  return `(function(){const c=document.getElementById('clock');if(!c)return;
const tz=c.dataset.tz||undefined;
function tick(){try{const parts=new Intl.DateTimeFormat('en-US',{timeZone:tz,hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZoneName:'short'}).formatToParts(new Date());
const g=(t)=>(parts.find(p=>p.type===t)||{}).value||'';c.textContent=g('hour')+':'+g('minute')+':'+g('second')+' '+g('timeZoneName');}
catch{c.textContent=new Date().toISOString().slice(11,19)+' Z';}}
tick();setInterval(tick,1000);})();`;
}

/**
 * Page-CSS registry. Strict CSP means no inline <style>: the shared shell stylesheet and each page's own stylesheet are
 * served from /cockpit/assets/<name>.css (content-hashed ?v= for cache busting). Pages register their CSS at import time.
 */
const PAGE_CSS = new Map();
export function registerPageCss(name, build) {
  PAGE_CSS.set(name, { build, text: null, ver: '' });
}
function pageCssEntry(name) {
  const e = PAGE_CSS.get(name);
  if (!e) throw new Error('unknown page css: ' + name);
  if (e.text === null) { e.text = e.build(); e.ver = createHash('sha1').update(e.text).digest('hex').slice(0, 10); }
  return e;
}
export function pageCssText(name) { return PAGE_CSS.has(name) ? pageCssEntry(name).text : null; }
export function pageCssHref(name) { return '/cockpit/assets/' + name + '.css?v=' + pageCssEntry(name).ver; }
export function pageCssLinks(names = []) {
  return ['shell', ...names].map((n) => '<link rel="stylesheet" href="' + pageCssHref(n) + '">').join('\n');
}
registerPageCss('shell', () => chromeCss() + conditionsCss());
/** Small static helper stylesheet for server-rendered markup that used to carry static style="" attributes. */
export const UTILITY_CSS_HREF = '/js/cockpit/utility.css';
/** Applies data-st="prop:value;..." through the CSSOM (allowed by style-src 'self'; style="" attributes are not). */
export const DYNSTYLE_SRC = '/js/cockpit/dynstyle.js';

export function shellStart({ title, active, demo, escapeHtml: esc, user, timeZone = '', css = [] }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#03060f">
<title>${esc(title)} — PilotLog</title>
${FAVICON_LINKS}
${pageCssLinks(css)}
<link rel="stylesheet" href="${UTILITY_CSS_HREF}">
</head><body>
<div class="page">
${renderNav(esc, { active, demo, user, timeZone })}`;
}

/** Page tail: no inline script. Extra page code is an external module ('/js/...'), data goes through <script type="application/json">. */
export function shellEnd({ scripts = [] } = {}) {
  return `</div>
<script src="${DYNSTYLE_SRC}"></script>
<script type="module" src="/js/play/clock.js"></script>${scripts.map((u) => '\n<script type="module" src="' + u + '"></script>').join('')}
</body></html>`;
}
