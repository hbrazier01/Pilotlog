/**
 * Find-a-CFI preview pages: GET /cfi (directory, filter + match, share-my-record) and GET /cfi/:id (instructor profile,
 * request card, instructor-side request inbox). Behind PILOTLOG_ENABLE_CFI_PREVIEW (off by default) and not in the nav.
 *
 * Strict CSP like Logbook Import: static markup, one external stylesheet (/cfi/chrome.css) and external modules
 * (/js/cfi/*.js); no inline <script>/<style>, style="" or on*= handlers. Data reaches the browser through a JSON island
 * (<script type="application/json">, not executable). The browser renders with textContent / DOM nodes only.
 *
 * PROTOTYPE: instructors are fictional, nothing is sent anywhere, no payments, and the Midnight proof is a labeled stub.
 */
import crypto from 'node:crypto';
import { renderNav, chromeCss, demoQ } from '../cockpit/chrome.mjs';
import { FAVICON_LINKS } from '../cockpit/favicon.mjs';
import { jsonIsland } from '../handoff/handoffPage.mjs';
import { DAYS, BLOCKS, AIRCRAFT_TYPES, GOALS, RATINGS, windowKey, windowLabel, typeLabel, goalLabel, matchCfis, scoreCfi, normalizeQuery } from '../../../../public/js/cfi/match.js';
import { SHARE_FIELDS, DEFAULT_SHARE, PROOF_STUB_LABEL, pickShared, fieldText } from '../../../../public/js/cfi/share.js';
import { DIRECTORY_NOTE } from './directory.mjs';

export const CFI_CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

export const CFI_HEADERS = Object.freeze({
  'Content-Security-Policy': CFI_CSP,
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  // Same as /cockpit/wb (PR #46): preview pages are never indexed.
  'X-Robots-Tag': 'noindex, nofollow',
});

export const SAMPLE_WINDOWS = Object.freeze(['wed-eve', 'sat-am', 'sun-am']);

/** Starting filter: the student's own home airport / aircraft from Settings; SAMPLE gets a fixed sample query. */
export function defaultQuery(ctx = {}) {
  if (ctx.demo) return normalizeQuery({ airport: 'KAPA', aircraft: 'C172', goal: 'ppl', windows: [...SAMPLE_WINDOWS] });
  const s = ctx.settings || {};
  const label = String(s.aircraftLabel || '').toUpperCase().replace(/[\s-]+/g, '');
  const type = label ? AIRCRAFT_TYPES.find((t) => label.startsWith(t.id.replace('-', ''))) : null;
  return normalizeQuery({ airport: s.homeAirport || '', aircraft: type ? type.id : '', goal: 'ppl', windows: [] });
}

/** Opaque per-student browser-storage scope (never the raw id). */
export function cfiStorageScope(ctx = {}) {
  const account = ctx.user?.account;
  if (ctx.demo || (account && !account.signedIn)) return 'sample';
  if (account?.studentId) return 's' + crypto.createHash('sha256').update('pilotlog.cfi:' + account.studentId).digest('hex').slice(0, 20);
  return 'local';
}

export function cfiCss() {
  return `
.cf-head{padding:20px 22px;margin-bottom:14px;position:relative;overflow:hidden}
.cf-head:after{content:"";position:absolute;right:-40px;top:-40px;width:220px;height:220px;border-radius:50%;border:1px dashed rgba(34,211,238,.25);box-shadow:0 0 0 30px rgba(34,211,238,.03),0 0 0 60px rgba(34,211,238,.02);pointer-events:none}
.cf-title{font:800 28px/1.05 var(--mono);letter-spacing:.12em;margin:6px 0 6px}
.cf-lead{max-width:76ch;color:var(--dim);font-size:13px}
.cf-flag{display:flex;gap:10px;align-items:flex-start;margin-top:10px;padding:9px 11px;border-radius:10px;font:600 11px/1.45 var(--mono)}
.cf-flag.mg{background:rgba(244,114,208,.07);border:1px solid rgba(244,114,208,.35);color:#fbcfe8}
.cf-flag.am{background:rgba(251,191,36,.08);border:1px solid rgba(251,191,36,.4);color:#fde68a}
.cf-flag.gr{background:rgba(52,245,160,.07);border:1px solid rgba(52,245,160,.4);color:#bbf7d0}
.cf-flag i{font-style:normal;font-weight:900}
.cf-back{display:inline-block;margin-top:10px;font:600 11px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}
.cf-back:hover{color:var(--cy)}
.cf-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,.95fr);gap:14px;align-items:start;margin-top:14px}
.cf-col{display:grid;gap:14px;min-width:0}
.cf-sec{padding:18px 18px 16px;min-width:0}
.cf-sec h2{font:800 13px var(--mono);letter-spacing:.18em;text-transform:uppercase;margin:4px 0 12px;display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px}
.cf-sec h2 .num{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:6px;background:rgba(34,211,238,.12);border:1px solid rgba(34,211,238,.45);color:var(--cy);font-size:11px}
.cf-hint{font-size:12px;color:var(--dim);margin-top:8px;max-width:64ch}
.cf-form{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.cf-form label,.cf-lbl{display:block;font:600 9px var(--mono);letter-spacing:.16em;color:var(--dim);text-transform:uppercase;margin-bottom:6px}
.cf-wklbl{margin-top:14px}
.cf-form input,.cf-form select{width:100%;background:rgba(0,0,0,.35);border:1px solid var(--line);border-radius:10px;color:var(--txt);padding:9px 10px;font:600 13px var(--mono)}
.cf-form input:focus,.cf-form select:focus{outline:2px solid rgba(34,211,238,.55);outline-offset:1px}
table.cf-wk{border-collapse:separate;border-spacing:4px;margin-top:4px;width:100%;max-width:520px}
table.cf-wk th{font:600 9px var(--mono);letter-spacing:.12em;color:var(--dim);text-transform:uppercase;text-align:center;padding:2px}
table.cf-wk th[scope=row]{text-align:left;white-space:nowrap}
table.cf-wk td{text-align:center}
table.cf-wk label{display:grid;place-items:center;min-height:34px;border:1px solid var(--line);border-radius:8px;background:rgba(0,0,0,.25);cursor:pointer}
table.cf-wk input{width:16px;height:16px;accent-color:var(--cy)}
table.cf-wk td.on span{display:grid;place-items:center;min-height:30px;border-radius:8px;background:rgba(52,245,160,.12);border:1px solid rgba(52,245,160,.45);color:var(--gr);font:800 12px var(--mono)}
table.cf-wk td.off span{display:grid;place-items:center;min-height:30px;border-radius:8px;border:1px dashed var(--line);color:var(--dim);font:600 11px var(--mono)}
table.cf-wk td.both span{background:rgba(34,211,238,.16);border-color:rgba(34,211,238,.6);color:var(--cy)}
.cf-act{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center}
.cf-msg{font:700 11px var(--mono);color:var(--gr);min-height:1.2em}
.cf-count{font:600 11px var(--mono);color:var(--dim);letter-spacing:.06em;text-transform:none}
.cf-list{display:grid;gap:10px;list-style:none}
.cf-card{border:1px solid var(--line);border-radius:14px;background:rgba(0,0,0,.26);padding:14px;display:grid;gap:8px;min-width:0}
.cf-card.no{opacity:.62}
.cf-top{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.cf-who{display:flex;gap:12px;align-items:center;min-width:0}
.cf-av{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,rgba(34,211,238,.25),rgba(244,114,208,.2));border:1px solid rgba(34,211,238,.45);font:800 15px var(--mono);color:var(--txt);flex:none}
.cf-name{font:800 15px var(--mono);letter-spacing:.04em}
.cf-sub{font:600 11px var(--mono);color:var(--dim)}
.cf-badges{display:flex;gap:6px;flex-wrap:wrap}
.cf-b{font:800 9px var(--mono);letter-spacing:.12em;padding:3px 8px;border-radius:999px;border:1px solid rgba(34,211,238,.45);color:var(--cy);background:rgba(34,211,238,.08)}
.cf-b.s{border-color:rgba(251,191,36,.45);color:var(--am);background:rgba(251,191,36,.08)}
.cf-score{display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:center}
.cf-pct{font:800 20px var(--mono);color:var(--cy);min-width:3.2em;text-shadow:0 0 14px rgba(34,211,238,.35)}
.cf-card.no .cf-pct{color:var(--dim);text-shadow:none}
progress.cf-bar{appearance:none;-webkit-appearance:none;width:100%;height:8px;border:0;border-radius:999px;background:rgba(255,255,255,.07);overflow:hidden}
progress.cf-bar::-webkit-progress-bar{background:rgba(255,255,255,.07);border-radius:999px}
progress.cf-bar::-webkit-progress-value{background:linear-gradient(90deg,var(--cy),var(--gr));border-radius:999px}
progress.cf-bar::-moz-progress-bar{background:linear-gradient(90deg,var(--cy),var(--gr));border-radius:999px}
ul.cf-why{list-style:none;display:grid;gap:3px;font:600 11px/1.45 var(--mono)}
ul.cf-why li{display:grid;grid-template-columns:3.2em 1fr;gap:8px;color:var(--txt)}
ul.cf-why li b{color:var(--gr);text-align:right}
ul.cf-why li.x{color:var(--dim)}ul.cf-why li.x b{color:var(--dim)}
ul.cf-why li.bl{color:#fca5a5}ul.cf-why li.bl b{color:#fca5a5}
.cf-meta{display:flex;gap:6px 14px;flex-wrap:wrap;font:600 11px var(--mono);color:var(--dim)}
.cf-meta b{color:var(--txt)}
.cf-fields{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:6px}
.cf-fields label{display:flex;gap:8px;align-items:center;padding:7px 9px;border:1px solid var(--line);border-radius:10px;background:rgba(0,0,0,.22);font-size:12px;cursor:pointer}
.cf-fields input{width:16px;height:16px;accent-color:var(--gr);flex:none}
.cf-share{margin-top:12px;border:1px solid rgba(52,245,160,.4);border-radius:14px;background:linear-gradient(160deg,rgba(52,245,160,.06),rgba(34,211,238,.04));padding:14px}
.cf-share h3,.cf-req h3{font:800 11px var(--mono);letter-spacing:.18em;text-transform:uppercase;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}
dl.cf-dl{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px 14px;font-size:12px}
dl.cf-dl dt{color:var(--dim)}
dl.cf-dl dd{font:700 12px var(--mono);text-align:right;font-variant-numeric:tabular-nums}
dl.cf-dl dd.wide{grid-column:1/-1;text-align:left;font-weight:600;color:var(--txt);margin-top:-3px}
.cf-proof{margin-top:10px;padding:8px 10px;border:1px dashed rgba(244,114,208,.45);border-radius:10px;font:600 10px/1.5 var(--mono);color:#fbcfe8;overflow-wrap:anywhere}
.cf-empty{font:600 12px var(--mono);color:var(--dim);padding:10px 0}
.cf-req{border:1px solid rgba(34,211,238,.45);border-radius:14px;background:rgba(34,211,238,.05);padding:14px;display:grid;gap:8px;min-width:0}
.cf-req .cf-sub{overflow-wrap:anywhere}
.cf-req .cf-share{margin-top:0}
.cf-prof{display:grid;gap:12px}
.cf-prof p{font-size:13px;max-width:70ch}
ul.cf-tags{list-style:none;display:flex;gap:6px;flex-wrap:wrap}
ul.cf-tags li{font:600 11px var(--mono);padding:4px 9px;border-radius:8px;border:1px solid var(--line);background:rgba(0,0,0,.22)}
textarea.cf-note{width:100%;min-height:64px;margin-top:2px;background:rgba(0,0,0,.35);border:1px solid var(--line);border-radius:10px;color:var(--txt);padding:9px 10px;font:13px/1.4 -apple-system,BlinkMacSystemFont,'Inter',sans-serif;resize:vertical}
label.cf-lbl{margin-top:12px}
[hidden]{display:none!important}
.cf-tabs{display:flex;gap:6px;margin-top:14px;border-bottom:1px solid var(--line)}
.cf-tab{font:800 12px var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--dim);padding:10px 14px;border:1px solid transparent;border-bottom:0;border-radius:10px 10px 0 0}
.cf-tab.on{color:var(--cy);background:rgba(34,211,238,.08);border-color:rgba(34,211,238,.4)}
.cf-as{min-width:180px}.cf-as select{width:100%;background:rgba(0,0,0,.35);border:1px solid var(--line);border-radius:10px;color:var(--txt);padding:8px 10px;font:600 12px var(--mono)}
.cf-pgrid{grid-template-columns:minmax(0,1.45fr) minmax(0,.85fr)}
.cf-stabs,.cf-seg{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}
.cf-stab,.cf-segb{font:700 11px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--dim);background:rgba(0,0,0,.25);border:1px solid var(--line);border-radius:999px;padding:7px 12px;cursor:pointer}
.cf-stab.on,.cf-segb.on{color:#06281c;background:var(--cy);border-color:var(--cy)}
.cf-n{display:inline-block;min-width:1.4em;margin-left:4px;padding:0 5px;border-radius:999px;background:rgba(255,255,255,.12);font-size:10px}
.cf-stab.on .cf-n{background:rgba(0,0,0,.18)}
.cf-pl{border-left:3px solid rgba(251,191,36,.6)}
.cf-pl.accepted{border-left-color:var(--gr)}.cf-pl.declined{border-left-color:rgba(248,113,113,.6);opacity:.75}
.cf-pl .cf-share{margin-top:0}
.cf-st{font:800 9px var(--mono);letter-spacing:.12em;padding:3px 8px;border-radius:999px;text-transform:uppercase}
.cf-st.pending{background:rgba(251,191,36,.15);color:var(--am);border:1px solid rgba(251,191,36,.45)}
.cf-st.accepted{background:rgba(52,245,160,.15);color:var(--gr);border:1px solid rgba(52,245,160,.45)}
.cf-st.declined{background:rgba(248,113,113,.12);color:#fca5a5;border:1px solid rgba(248,113,113,.45)}
.cf-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}
.cf-box{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:rgba(0,0,0,.2);min-width:0}
.cf-box h4{font:700 9px var(--mono);letter-spacing:.16em;text-transform:uppercase;color:var(--dim);margin-bottom:6px}
.cf-est{font:600 11px/1.45 var(--mono);color:var(--dim)}
.btn.ok{border-color:rgba(52,245,160,.5);color:var(--gr);background:rgba(52,245,160,.08)}
.btn.no{border-color:rgba(248,113,113,.5);color:#fca5a5;background:rgba(248,113,113,.06)}
.cf-big{font:800 40px/1.1 var(--mono);color:var(--cy);text-shadow:0 0 18px rgba(34,211,238,.35);margin-top:4px}
.cf-big small{font-size:14px;color:var(--dim);text-shadow:none;margin-left:6px}
ul.cf-prows{list-style:none;display:grid;gap:6px;margin-top:10px}
ul.cf-prows li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:rgba(0,0,0,.2);font:600 11px/1.45 var(--mono)}
ul.cf-prows li b{color:var(--txt)}ul.cf-prows li .h{color:var(--cy);font-weight:800;text-align:right}
ul.cf-prows li .t{grid-column:1/-1;color:var(--dim)}
.cf-edit .cf-form{grid-template-columns:repeat(3,minmax(0,1fr))}
@media(max-width:980px){.cf-pgrid{grid-template-columns:1fr}.cf-edit .cf-form{grid-template-columns:1fr 1fr}}
@media(max-width:620px){.cf-two{grid-template-columns:1fr}.cf-edit .cf-form{grid-template-columns:1fr}}
@media(max-width:980px){.cf-grid{grid-template-columns:1fr}.cf-form{grid-template-columns:1fr 1fr}}
@media(max-width:520px){.cf-title{font-size:22px}.cf-form{grid-template-columns:1fr 1fr}table.cf-wk{border-spacing:2px}table.cf-wk th{font-size:8px;letter-spacing:.04em}.cf-sec{padding:14px 12px}.cf-head{padding:16px 14px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
}

/** The one stylesheet for both pages: shared cockpit chrome + CFI styles (served from /cfi/chrome.css). */
export const cfiStylesheet = () => chromeCss() + cfiCss();

const badge = (esc, t, cls = '') => '<span class="cf-b' + (cls ? ' ' + cls : '') + '">' + esc(t) + '</span>';
const money = (v) => '$' + Number(v || 0).toFixed(0) + '/hr';

function head(esc, title, ctx = {}) {
  // Flag off: only ?demo=1 is served, so the stylesheet link must carry ?demo=1 too.
  const css = '/cfi/chrome.css' + (ctx.demoOnly ? '?demo=1' : '');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<meta name="theme-color" content="#03060f">\n<meta name="robots" content="noindex,nofollow">\n<title>' + esc(title) + ' — PilotLog</title>\n' + FAVICON_LINKS + '\n<link rel="stylesheet" href="' + css + '">\n</head><body>\n<div class="page">\n';
}

function prototypeFlags(esc, ctx) {
  const signedIn = !!ctx.user?.account?.signedIn;
  const sample = ctx.demo
    ? '<div class="cf-flag am" role="note"><i>!</i><span><b>SAMPLE</b> student record' + (ctx.demoOnly ? ' (demo only). Everything on this page is fictional sample data.'
      : '. ' + (ctx.user?.account ? '<a href="/signin">Sign in</a> to build the card from your own logbook.' : 'Open without ?demo=1 to use your own logbook.')) + '</span></div>'
    : '<div class="cf-flag gr" role="note"><i>✓</i><span>Your record card is built from ' + (signedIn ? 'your own' : 'this') + ' PilotLog logbook. Only the fields you tick are put on the card.</span></div>';
  return '<div class="cf-flag mg" role="note"><i>!</i><span><b>PROTOTYPE PREVIEW.</b> ' + esc(DIRECTORY_NOTE) + ' Requests stay in this browser tab: nothing is sent to anyone, there are no payments, and any Midnight proof shown is a labeled stub. Not an FAA verification of any instructor, rating or record.</span></div>' + sample;
}

export function renderMatchCard(esc, cfi, match, qs = '', { link = true } = {}) {
  const reasons = match.reasons.map((r) => '<li class="' + (r.ok ? '' : 'x') + '"><b>+' + r.points + '</b><span>' + esc(r.text) + '</span></li>').join('')
    + match.blockers.map((b) => '<li class="bl"><b>✕</b><span>' + esc(b) + '</span></li>').join('');
  return '<li class="cf-card' + (match.eligible ? '' : ' no') + '" data-cfi="' + esc(cfi.id) + '">'
    + '<div class="cf-top"><div class="cf-who"><span class="cf-av" aria-hidden="true">' + esc(cfi.initials) + '</span><div><div class="cf-name">' + esc(cfi.name) + '</div>'
    + '<div class="cf-sub">' + esc(cfi.homeAirport) + (cfi.airports.length ? ' · also ' + esc(cfi.airports.join(', ')) : '') + ' · ' + esc(money(cfi.rate)) + ' (sample)</div></div></div>'
    + '<div class="cf-badges">' + cfi.ratings.map((r) => badge(esc, r)).join('') + badge(esc, 'SAMPLE', 's') + '</div></div>'
    + '<div class="cf-score"><span class="cf-pct">' + (match.max ? match.pct + '%' : '—') + '</span><progress class="cf-bar" max="100" value="' + match.pct + '" aria-label="Match score ' + match.pct + ' percent"></progress></div>'
    + '<div class="cf-sub">' + (match.max ? match.score + ' of ' + match.max + ' points for the criteria you set' : 'Set a filter to score this instructor') + '</div>'
    + '<ul class="cf-why">' + reasons + '</ul>'
    + '<div class="cf-meta"><span>Aircraft <b>' + esc(cfi.aircraft.map(typeLabel).join(', ')) + '</b></span><span>Focus <b>' + esc(cfi.focus.map(goalLabel).join(', ')) + '</b></span></div>'
    + (link ? '<div class="cf-act"><a class="btn" href="/cfi/' + esc(cfi.id) + esc(qs) + '">View profile →</a></div>' : '') + '</li>';
}

export function renderShareCard(esc, card) {
  const rows = card.shared.map((id) => {
    const f = card.fields[id];
    if (Array.isArray(f.items) && f.items.length) return '<dt>' + esc(f.label) + '</dt>' + f.items.map((i) => '<dd class="wide">› ' + esc(i.text) + '</dd>').join('');
    const wide = id === 'milestones' || id === 'currency90' || id === 'provenance';
    return '<dt>' + esc(f.label) + '</dt><dd' + (wide ? ' class="wide"' : '') + '>' + esc(fieldText(f)) + '</dd>';
  }).join('');
  return '<h3><span>Record card' + (card.sample ? ' · SAMPLE' : '') + '</span><span class="dim">as of ' + esc(card.asOf) + '</span></h3>'
    + (rows ? '<dl class="cf-dl">' + rows + '</dl>' : '<p class="cf-empty">No fields selected. The instructor would see only your request.</p>')
    + '<div class="cf-proof">' + esc(PROOF_STUB_LABEL) + '. A real version would let the instructor check these values against your signed logbook without seeing anything you left unticked.</div>';
}

function weekTable(esc, { mode, cfi = null, selected = [] }) {
  const sel = new Set(selected);
  const headRow = '<tr><th></th>' + DAYS.map((d) => '<th scope="col">' + esc(d.label) + '</th>').join('') + '</tr>';
  const rows = BLOCKS.map((b) => '<tr><th scope="row">' + esc(b.label) + '<br><span class="dim">' + esc(b.range) + '</span></th>' + DAYS.map((d) => {
    const k = windowKey(d.id, b.id);
    if (mode === 'pick') return '<td><label title="' + esc(windowLabel(k)) + '"><input type="checkbox" data-window="' + k + '"' + (sel.has(k) ? ' checked' : '') + ' aria-label="' + esc(windowLabel(k)) + '"></label></td>';
    const on = cfi.windows.includes(k);
    return '<td class="' + (on ? 'on' : 'off') + '" data-cell="' + k + '"><span>' + (on ? '✓' : '·') + '</span></td>';
  }).join('') + '</tr>').join('');
  return '<table class="cf-wk" aria-label="' + (mode === 'pick' ? 'Your availability' : 'Listed availability') + '"><thead>' + headRow + '</thead><tbody>' + rows + '</tbody></table>';
}

function island(ctx, extra) {
  return '<script type="application/json" id="cfiData">' + jsonIsland({ demo: !!ctx.demo, scope: cfiStorageScope(ctx), ...extra }) + '<\/script>';
}

function nav(esc, ctx) {
  return renderNav(esc, { active: 'cfi', demo: ctx.demo, user: ctx.user, timeZone: ctx.settings?.timeZone || '' });
}

export function renderCfiListPage(esc, { ctx = {}, instructors = [], summary, query } = {}) {
  const q = query || defaultQuery(ctx);
  const dq = demoQ(ctx.demo, ctx.user);
  const ranked = matchCfis(instructors, q);
  const card = pickShared(summary, DEFAULT_SHARE);
  const opt = (list, cur, any) => '<option value="">' + esc(any) + '</option>' + list.map((x) => '<option value="' + esc(x.id) + '"' + (x.id === cur ? ' selected' : '') + '>' + esc(x.label) + '</option>').join('');
  return head(esc, 'Find a CFI (preview)', ctx) + nav(esc, ctx)
    + '\n<header class="glass cf-head"><div class="eyebrow">Network · Preview</div><h1 class="cf-title">FIND A CFI</h1>'
    + '<p class="cf-lead">Find an independent flight instructor by airport, aircraft, schedule and goal, then share only the parts of your PilotLog record you choose. You arrange the aircraft separately with its owner. PilotLog is the software in between, not a flight school or club.</p>'
    + prototypeFlags(esc, ctx) + '</header>\n'
    + '<main id="cfi" data-page="list" data-demo="' + (ctx.demo ? '1' : '0') + '" data-q="' + esc(dq) + '">\n'
    + '<section class="glass cf-sec" aria-labelledby="cf-h1"><h2 id="cf-h1"><span class="num">1</span>What you\'re looking for</h2>'
    + '<div class="cf-form">'
    + '<div><label for="cfAirport">Airport (ICAO)</label><input id="cfAirport" maxlength="4" autocomplete="off" spellcheck="false" value="' + esc(q.airport) + '" placeholder="KAPA"></div>'
    + '<div><label for="cfAircraft">Aircraft type</label><select id="cfAircraft">' + opt(AIRCRAFT_TYPES, q.aircraft, 'Any aircraft') + '</select></div>'
    + '<div><label for="cfGoal">Goal</label><select id="cfGoal">' + opt(GOALS, q.goal, 'Any goal') + '</select></div>'
    + '<div><label for="cfRate">Max rate ($/hr)</label><input id="cfRate" type="number" min="0" max="999" step="5" inputmode="numeric" value="' + (q.maxRate || '') + '" placeholder="Any"></div>'
    + '</div><div class="cf-lbl cf-wklbl">When you can fly (tap to toggle)</div>' + weekTable(esc, { mode: 'pick', selected: q.windows })
    + '<div class="cf-act"><button class="btn ghost" id="cfReset" type="button">Reset filters</button><span class="cf-msg" id="cfMsg" role="status" aria-live="polite"></span></div>'
    + '<p class="cf-hint">Score = points earned ÷ points possible for the criteria you set: airport 35 (25 if they also teach there), aircraft 25, schedule 5 per shared window (max 25), goal 15 (8 if they hold the rating but it isn\'t a listed focus). A goal that needs a rating the profile doesn\'t list, or a rate over your max, rules a match out.</p></section>\n'
    + '<div class="cf-grid"><section class="glass cf-sec" aria-labelledby="cf-h2"><h2 id="cf-h2"><span class="num">2</span>Matches <span class="cf-count" id="cfCount">' + ranked.filter((r) => r.match.eligible).length + ' of ' + ranked.length + ' fit</span></h2>'
    + '<ul class="cf-list" id="cfMatches">' + ranked.map((r) => renderMatchCard(esc, r.cfi, r.match, dq)).join('') + '</ul></section>'
    + '<section class="glass cf-sec" aria-labelledby="cf-h3" id="cfShareSec"><h2 id="cf-h3"><span class="num">3</span>Share my record</h2>'
    + '<p class="cf-hint">Selective disclosure: tick what an instructor may see. Unticked fields never go on the card or into a request.</p>'
    + '<div class="cf-fields" id="cfFields">' + SHARE_FIELDS.map((f) => '<label><input type="checkbox" data-share="' + f.id + '"' + (f.def ? ' checked' : '') + '><span>' + esc(f.label) + '</span></label>').join('') + '</div>'
    + '<div class="cf-share" id="cfCard" aria-live="polite">' + renderShareCard(esc, card) + '</div></section></div>\n'
    + '</main>\n' + island(ctx, { page: 'list', instructors, summary, defaults: q }) + '\n</div>\n<script type="module" src="/js/play/clock.js"><\/script>\n<script type="module" src="/js/cfi/cfi.js"><\/script>\n</body></html>';
}

export function renderCfiProfilePage(esc, { ctx = {}, cfi, summary, query } = {}) {
  const q = query || defaultQuery(ctx);
  const dq = demoQ(ctx.demo, ctx.user);
  const m = scoreCfi(cfi, q);
  return head(esc, cfi.name + ' (preview)', ctx) + nav(esc, ctx)
    + '\n<header class="glass cf-head"><div class="eyebrow">Instructor profile · Preview</div>'
    + '<div class="cf-top"><div class="cf-who"><span class="cf-av" aria-hidden="true">' + esc(cfi.initials) + '</span><div><h1 class="cf-title">' + esc(cfi.name.toUpperCase()) + '</h1>'
    + '<div class="cf-sub">Independent instructor · based at ' + esc(cfi.homeAirport) + (cfi.airports.length ? ' · also teaches at ' + esc(cfi.airports.join(', ')) : '') + '</div></div></div>'
    + '<div class="cf-badges">' + cfi.ratings.map((r) => badge(esc, r)).join('') + badge(esc, 'SAMPLE', 's') + '</div></div>'
    + prototypeFlags(esc, ctx)
    + '<a class="cf-back" href="/cfi' + esc(dq) + '">← All instructors</a></header>\n'
    + '<main id="cfi" data-page="profile" data-cfi="' + esc(cfi.id) + '" data-demo="' + (ctx.demo ? '1' : '0') + '">\n<div class="cf-grid"><div class="cf-col">'
    + '<section class="glass cf-sec cf-prof" aria-labelledby="cf-p1"><h2 id="cf-p1"><span class="num">1</span>Profile</h2>'
    + '<p>' + esc(cfi.blurb) + '</p>'
    + '<div class="cf-meta"><span>Listed rate <b>' + esc(money(cfi.rate)) + '</b> (sample; no payments in this preview)</span></div>'
    + '<div><div class="cf-lbl">Ratings (self-listed, not verified)</div><ul class="cf-tags">' + cfi.ratings.map((r) => '<li>' + esc(r) + '</li>').join('') + '</ul></div>'
    + '<div><div class="cf-lbl">Aircraft types</div><ul class="cf-tags">' + cfi.aircraft.map((t) => '<li>' + esc(typeLabel(t)) + '</li>').join('') + '</ul></div>'
    + '<div><div class="cf-lbl">Teaching focus</div><ul class="cf-tags">' + cfi.focus.map((g) => '<li>' + esc(goalLabel(g)) + '</li>').join('') + '</ul></div>'
    + '<div><div class="cf-lbl">Style</div><ul class="cf-tags">' + cfi.style.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ul></div>'
    + '<div><div class="cf-lbl">Availability windows</div>' + weekTable(esc, { mode: 'show', cfi }) + '</div>'
    + '<div class="cf-flag mg" role="note"><i>!</i><span>Verified credentials (Midnight): PROTOTYPE stub. A later version could show a proof that a rating is current without exposing the certificate itself. Nothing on this profile is verified today.</span></div></section>'
    + '<section class="glass cf-sec" aria-labelledby="cf-p2"><h2 id="cf-p2"><span class="num">2</span>Why this match</h2><ul class="cf-list" id="cfWhy">' + renderMatchCard(esc, cfi, m, '', { link: false }) + '</ul>'
    + '<p class="cf-hint">Scored against the filters you set on the Find a CFI page (kept in this tab).</p></section></div>'
    + '<div class="cf-col"><section class="glass cf-sec" aria-labelledby="cf-p3"><h2 id="cf-p3"><span class="num">3</span>Request this instructor</h2>'
    + '<p class="cf-hint">Your request carries your goal, shared windows and the record card below (only the fields you ticked). It is kept in this browser tab only.</p>'
    + '<div class="cf-share" id="cfCard" aria-live="polite">' + renderShareCard(esc, pickShared(summary, DEFAULT_SHARE)) + '</div>'
    + '<label class="cf-lbl" for="cfNote">Note to the instructor (optional)</label><textarea class="cf-note" id="cfNote" maxlength="280" placeholder="e.g. Looking for two lessons a week before my solo cross-country."></textarea>'
    + '<div class="cf-act"><button class="btn" id="cfSend" type="button">Create request card</button><a class="btn ghost" href="/cfi' + esc(dq) + '#cfShareSec">Change shared fields</a><span class="cf-msg" id="cfReqMsg" role="status" aria-live="polite"></span></div></section>'
    + '<section class="glass cf-sec" aria-labelledby="cf-p4"><h2 id="cf-p4"><span class="num">4</span>Instructor side · request inbox</h2>'
    + '<p class="cf-hint">What ' + esc(cfi.name) + ' would see. Preview only: held in this tab\'s session storage, never sent.</p>'
    + '<div id="cfInbox" class="cf-list"><p class="cf-empty">No requests yet.</p></div>'
    + '<div class="cf-act"><a class="btn" href="/cfi/me' + esc(dq) + '">Open student pipeline →</a><button class="btn ghost" id="cfClear" type="button">Clear preview requests</button></div></section></div></div>\n'
    + '</main>\n' + island(ctx, { page: 'profile', instructor: cfi, summary, defaults: q }) + '\n</div>\n<script type="module" src="/js/play/clock.js"><\/script>\n<script type="module" src="/js/cfi/cfi.js"><\/script>\n</body></html>';
}

export function renderCfiNotFound(esc, ctx = {}) {
  return head(esc, 'Instructor not found', ctx) + nav(esc, ctx)
    + '<header class="glass cf-head"><div class="eyebrow">Find a CFI · Preview</div><h1 class="cf-title">NOT FOUND</h1><p class="cf-lead">No preview instructor has that id.</p>'
    + '<a class="cf-back" href="/cfi' + esc(demoQ(ctx.demo, ctx.user)) + '">← All instructors</a></header></div>\n<script type="module" src="/js/play/clock.js"><\/script>\n</body></html>';
}

// ── Instructor landing view: GET /cfi/me (student pipeline first, profile editing second) ──

function cfiTabs(esc, active, dq) {
  const tab = (id, label) => '<a class="cf-tab' + (id === active ? ' on' : '') + '" role="tab" id="cf-tab-' + id + '" href="' + (id === 'profile' ? '#profile' : '#pipeline')
    + '" data-tab="' + id + '" aria-selected="' + (id === active ? 'true' : 'false') + '" aria-controls="cf-panel-' + id + '">' + esc(label) + '</a>';
  return '<div class="cf-tabs" role="tablist" aria-label="Instructor view">' + tab('pipeline', 'Student pipeline') + tab('profile', 'Profile') + '</div>';
}

function statusTabs() {
  return '<div class="cf-stabs" role="tablist" aria-label="Request status" id="cfStatusTabs">'
    + [['pending', 'Pending'], ['accepted', 'Accepted'], ['declined', 'Declined'], ['all', 'All']].map(([id, l], i) =>
      '<button type="button" class="cf-stab' + (i === 0 ? ' on' : '') + '" role="tab" data-status="' + id + '" aria-selected="' + (i === 0 ? 'true' : 'false') + '">'
      + l + ' <span class="cf-n" data-count="' + id + '">0</span></button>').join('')
    + '</div>';
}

function editForm(esc, cfi) {
  const checks = (name, list, on) => '<div class="cf-fields">' + list.map((x) => '<label><input type="checkbox" data-edit-' + name + '="' + esc(x.id) + '"'
    + (on.includes(x.id) ? ' checked' : '') + '><span>' + esc(x.label) + '</span></label>').join('') + '</div>';
  const wk = '<table class="cf-wk" aria-label="Your availability"><thead><tr><th></th>' + DAYS.map((d) => '<th scope="col">' + esc(d.label) + '</th>').join('') + '</tr></thead><tbody>'
    + BLOCKS.map((b) => '<tr><th scope="row">' + esc(b.label) + '<br><span class="dim">' + esc(b.range) + '</span></th>' + DAYS.map((d) => {
      const k = windowKey(d.id, b.id);
      return '<td><label title="' + esc(windowLabel(k)) + '"><input type="checkbox" data-edit-window="' + k + '"' + (cfi.windows.includes(k) ? ' checked' : '') + ' aria-label="' + esc(windowLabel(k)) + '"></label></td>';
    }).join('') + '</tr>').join('') + '</tbody></table>';
  return '<form class="cf-edit" id="cfEdit" novalidate>'
    + '<div class="cf-form">'
    + '<div><label for="cfERate">Listed rate ($/hr)</label><input id="cfERate" type="number" min="0" max="999" step="5" inputmode="numeric" value="' + esc(String(cfi.rate)) + '"></div>'
    + '<div><label for="cfEHome">Home airport (ICAO)</label><input id="cfEHome" maxlength="4" autocomplete="off" spellcheck="false" value="' + esc(cfi.homeAirport) + '"></div>'
    + '<div><label for="cfEAlso">Also teach at (comma-separated)</label><input id="cfEAlso" maxlength="40" autocomplete="off" spellcheck="false" value="' + esc(cfi.airports.join(', ')) + '"></div>'
    + '</div>'
    + '<label class="cf-lbl" for="cfEBlurb">About you</label><textarea class="cf-note" id="cfEBlurb" maxlength="280">' + esc(cfi.blurb) + '</textarea>'
    + '<div class="cf-lbl cf-wklbl">Ratings (self-listed)</div>' + checks('rating', RATINGS.map((r) => ({ id: r, label: r })), cfi.ratings)
    + '<div class="cf-lbl cf-wklbl">Aircraft types</div>' + checks('aircraft', AIRCRAFT_TYPES, cfi.aircraft)
    + '<div class="cf-lbl cf-wklbl">Teaching focus</div>' + checks('focus', GOALS, cfi.focus)
    + '<div class="cf-lbl cf-wklbl">Availability windows</div>' + wk
    + '<div class="cf-act"><button class="btn" type="submit" id="cfESave">Save in this tab</button><button class="btn ghost" type="button" id="cfEReset">Reset to sample profile</button>'
    + '<span class="cf-msg" id="cfEMsg" role="status" aria-live="polite"></span></div>'
    + '<p class="cf-hint">Preview only: edits stay in this browser tab (session storage) and never change the shared directory or anything on a server.</p></form>';
}

export function renderCfiMePage(esc, { ctx = {}, cfi, instructors = [] } = {}) {
  const dq = demoQ(ctx.demo, ctx.user);
  const asOpt = instructors.map((c) => '<option value="' + esc(c.id) + '"' + (c.id === cfi.id ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('');
  return head(esc, 'Instructor view · Student pipeline (preview)', ctx) + nav(esc, ctx)
    + '\n<header class="glass cf-head"><div class="eyebrow">Instructor view · Preview</div>'
    + '<div class="cf-top"><div class="cf-who"><span class="cf-av" aria-hidden="true">' + esc(cfi.initials) + '</span><div><h1 class="cf-title">STUDENT PIPELINE</h1>'
    + '<div class="cf-sub">Viewing as <b id="cfAsName">' + esc(cfi.name) + '</b> · independent instructor · based at <span id="cfAsHome">' + esc(cfi.homeAirport) + '</span></div></div></div>'
    + '<div class="cf-as"><label class="cf-lbl" for="cfAs">Preview as</label><select id="cfAs">' + asOpt + '</select></div></div>'
    + '<div class="cf-flag mg" role="note"><i>!</i><span><b>PROTOTYPE PREVIEW.</b> CFIs join a PilotLog school network to reach students. This is the instructor\'s landing view: incoming student requests first, profile second. '
    + 'Students and instructors here are fictional. Accept / Decline only change this tab; nothing is sent to anyone, and there are no payments. Not an FAA verification of any instructor, rating or record.' + (ctx.demoOnly ? ' <b>Demo only:</b> everything on this page is fictional sample data.' : '') + '</span></div>'
    + cfiTabs(esc, 'pipeline', dq) + '</header>\n'
    + '<main id="cfi" data-page="me" data-cfi="' + esc(cfi.id) + '" data-demo="' + (ctx.demo ? '1' : '0') + '">\n'
    + '<div id="cf-panel-pipeline" role="tabpanel" aria-labelledby="cf-tab-pipeline" data-panel="pipeline">'
    + '<div class="cf-grid cf-pgrid"><section class="glass cf-sec" aria-labelledby="cf-m1"><h2 id="cf-m1"><span class="num">1</span>Student requests</h2>'
    + statusTabs()
    + '<ul class="cf-list" id="cfPipeline"><li class="cf-empty">Loading pipeline…</li></ul></section>'
    + '<div class="cf-col"><section class="glass cf-sec" aria-labelledby="cf-m2" id="cfProjection"><h2 id="cf-m2"><span class="num">2</span>Projected monthly hours <span class="cf-b s">ESTIMATE</span></h2>'
    + '<div class="cf-seg" role="group" aria-label="Which students to count"><button type="button" class="cf-segb on" data-group="pending+accepted" aria-pressed="true">Pending + accepted</button>'
    + '<button type="button" class="cf-segb" data-group="accepted" aria-pressed="false">Accepted only</button></div>'
    + '<div class="cf-big" id="cfProjTotal">—</div><div class="cf-sub" id="cfProjSub"></div>'
    + '<ul class="cf-prows" id="cfProjRows"></ul>'
    + '<p class="cf-hint" id="cfAssumption"></p></section></div></div></div>\n'
    + '<div id="cf-panel-profile" role="tabpanel" aria-labelledby="cf-tab-profile" data-panel="profile" hidden>'
    + '<div class="cf-grid"><section class="glass cf-sec" aria-labelledby="cf-m3"><h2 id="cf-m3"><span class="num">3</span>Edit profile</h2>' + editForm(esc, cfi) + '</section>'
    + '<section class="glass cf-sec cf-prof" aria-labelledby="cf-m4"><h2 id="cf-m4"><span class="num">4</span>How students see you</h2><div id="cfPreview"></div>'
    + '<div class="cf-flag mg" role="note"><i>!</i><span>Verified credentials (Midnight): PROTOTYPE stub. Nothing on this profile is verified today.</span></div></section></div></div>\n'
    + '</main>\n' + island(ctx, { page: 'me', instructor: cfi, instructors }) + '\n</div>\n<script type="module" src="/js/play/clock.js"><\/script>\n<script type="module" src="/js/cfi/me.js"><\/script>\n</body></html>';
}
