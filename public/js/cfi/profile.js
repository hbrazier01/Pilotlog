// CFI profile editing (preview, second tab on /cfi/me). Pure ES module: validates an edited copy of a fictional
// instructor profile. The edited copy lives in this tab's session storage only; the shared directory is never changed.

import { RATINGS, AIRCRAFT_TYPES, GOALS, isWindowKey, windowLabel } from './match.js';

const TYPE_IDS = new Set(AIRCRAFT_TYPES.map((t) => t.id));
const GOAL_IDS = new Set(GOALS.map((g) => g.id));
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const list = (v) => (Array.isArray(v) ? v : String(v ?? '').split(','));

/** Keep only known values, de-duplicated, in the vocabulary's order. */
function pickFrom(v, vocab) {
  const want = new Set(list(v).map((x) => String(x).trim()));
  return vocab.filter((x) => want.has(x));
}

/**
 * sanitizeProfileEdit(input, base) → { profile, errors }
 * profile = base overlaid with valid edited fields. Invalid fields are left as in base and reported in errors.
 */
export function sanitizeProfileEdit(input = {}, base = {}) {
  const src = input && typeof input === 'object' ? input : {};
  const out = { ...base, ratings: [...(base.ratings || [])], airports: [...(base.airports || [])], aircraft: [...(base.aircraft || [])],
    focus: [...(base.focus || [])], windows: [...(base.windows || [])], style: [...(base.style || [])] };
  const errors = [];
  if (src.rate !== undefined) {
    const r = Number(src.rate);
    if (src.rate === '' || !Number.isFinite(r) || r < 0 || r >= 1000) errors.push('Rate must be a number from 0 to 999.');
    else out.rate = Math.round(r);
  }
  if (src.blurb !== undefined) out.blurb = clean(src.blurb, 280);
  if (src.homeAirport !== undefined) {
    const a = clean(src.homeAirport, 4).toUpperCase();
    if (!/^[A-Z0-9]{3,4}$/.test(a)) errors.push('Home airport must be a 3–4 character ICAO code.');
    else out.homeAirport = a;
  }
  if (src.airports !== undefined) {
    out.airports = [...new Set(list(src.airports).map((x) => clean(x, 4).toUpperCase()).filter((x) => /^[A-Z0-9]{3,4}$/.test(x) && x !== out.homeAirport))].slice(0, 5);
  }
  if (src.ratings !== undefined) {
    const r = pickFrom(src.ratings, RATINGS);
    if (!r.includes('CFI')) r.unshift('CFI');
    out.ratings = r;
  }
  if (src.aircraft !== undefined) out.aircraft = pickFrom(src.aircraft, [...TYPE_IDS]);
  if (src.focus !== undefined) out.focus = pickFrom(src.focus, [...GOAL_IDS]);
  if (src.windows !== undefined) {
    const order = (k) => { const [d, b] = k.split('-'); return ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(d) * 3 + ['am', 'pm', 'eve'].indexOf(b); };
    out.windows = [...new Set(list(src.windows).map((x) => String(x).trim()).filter(isWindowKey))].sort((a, b) => order(a) - order(b));
  }
  return { profile: out, errors };
}

export const windowsText = (windows = []) => (windows.length ? windows.map(windowLabel).join(', ') : 'No windows listed');
