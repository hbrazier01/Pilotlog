/**
 * Ramp Rush MoonBit preview: one-time, read-only carry-over of the live game's saved best scores.
 *
 * The live game (/play/ramp-rush) keeps { best, recent[] } in localStorage under `pilotlog.ramprush.v1.<scope>`. The
 * preview keeps its own store under `pilotlog.ramprush-mb.v1.<scope>`. On the first load of the preview (its key is
 * absent) the live record is validated, sanitised and COPIED into the preview key. The live key is only ever read:
 * it is never written, rewritten or removed. If the preview key already exists, or the live record is missing or
 * malformed, nothing happens.
 */
export const LIVE_PREFIX = 'pilotlog.ramprush.v1.';
export const MB_PREFIX = 'pilotlog.ramprush-mb.v1.';

export const scopeOf = (data) => (/^[a-z0-9]{1,24}$/.test((data && data.scope) || '') ? data.scope : 'local');

function cleanRec(r) {
  if (!r || typeof r !== 'object' || !Number.isFinite(r.score)) return null;
  return {
    score: Math.trunc(r.score),
    rank: typeof r.rank === 'string' ? r.rank.slice(0, 24) : '',
    onTime: Number.isFinite(r.onTime) ? Math.trunc(r.onTime) : 0,
    at: typeof r.at === 'string' ? r.at.slice(0, 10) : '',
    demo: false,
    carried: true,
  };
}

/** → { migrated: boolean, reason: 'migrated' | 'preview-key-exists' | 'no-live-record' | 'invalid-live-record' | 'storage-unavailable' } */
export function migrateLiveBest(storage, scope) {
  try {
    const mbKey = MB_PREFIX + scope, liveKey = LIVE_PREFIX + scope;
    if (storage.getItem(mbKey) !== null) return { migrated: false, reason: 'preview-key-exists' };
    const raw = storage.getItem(liveKey);
    if (raw === null || raw === undefined) return { migrated: false, reason: 'no-live-record' };
    let live; try { live = JSON.parse(raw); } catch { return { migrated: false, reason: 'invalid-live-record' }; }
    if (!live || typeof live !== 'object') return { migrated: false, reason: 'invalid-live-record' };
    const best = cleanRec(live.best);
    const recent = (Array.isArray(live.recent) ? live.recent : []).map(cleanRec).filter(Boolean).slice(0, 10);
    if (!best && !recent.length) return { migrated: false, reason: 'invalid-live-record' };
    storage.setItem(mbKey, JSON.stringify({ best, recent }));
    return { migrated: true, reason: 'migrated' };
  } catch { return { migrated: false, reason: 'storage-unavailable' }; }
}
