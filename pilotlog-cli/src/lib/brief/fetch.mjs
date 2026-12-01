/**
 * Pre-Lesson Brief — aviationweather.gov Data API client.
 *
 * Docs: https://aviationweather.gov/data/api/  (checked 2026-11-30)
 *   - GET /api/data/metar?ids=A,B&format=json   GET /api/data/taf?ids=A,B&format=json
 *   - GET /api/data/airport?ids=A,B&format=json (runway alignment, elevation)
 *   - 100 requests/min limit, custom User-Agent requested, 204 = valid request with no data,
 *     CORS not allowed (so the browser never calls it; this server does).
 * One combined request per product for both airports. METAR/TAF cached 5 min, airport data 24 h,
 * concurrent callers share one in-flight request. On an outage we serve the last good copy
 * (marked stale) for up to 3 h, else a clear "feed unavailable" state. Never throws.
 */
import { normalizeIcao } from '../weather/fetch.mjs';

export const AWC_API = 'https://aviationweather.gov/api/data';
export const WX_CACHE_MS = 5 * 60 * 1000;
export const STALE_MAX_MS = 3 * 60 * 60 * 1000;
const AIRPORT_CACHE_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 8000;
const UA = 'PilotLog/1.0 (pre-lesson brief)';

const wxCache = new Map(); // key → { at, value }
const airportCache = new Map(); // icao → { at, row }
const inflight = new Map();

export function clearBriefCache() { wxCache.clear(); airportCache.clear(); inflight.clear(); }

async function getJson(url, fetchImpl) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal, headers: { Accept: 'application/json', 'User-Agent': UA } });
    if (res.status === 204) return [];
    if (!res.ok) throw new Error(`aviationweather.gov HTTP ${res.status}`);
    const body = await res.json();
    if (!Array.isArray(body)) throw new Error('aviationweather.gov returned an unexpected body');
    return body;
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error('aviationweather.gov timed out');
    throw err;
  } finally {
    clearTimeout(t);
  }
}

async function airports(ids, fetchImpl, now) {
  const out = {};
  const missing = ids.filter((id) => { const h = airportCache.get(id); if (h && now - h.at < AIRPORT_CACHE_MS) { out[id] = h.row; return false; } return true; });
  if (missing.length) {
    try {
      const rows = await getJson(`${AWC_API}/airport?ids=${missing.join(',')}&format=json`, fetchImpl);
      for (const r of rows) {
        const id = String(r?.icaoId || '').toUpperCase();
        if (missing.includes(id)) { out[id] = r; airportCache.set(id, { at: now, row: r }); }
      }
    } catch { /* runway/elevation are optional; METAR elev is the fallback */ }
  }
  return out;
}

/**
 * @param {{ ids: string[], fetchImpl?: Function, now?: number, force?: boolean }} opts
 * @returns {Promise<{ ok, stale, error?, fetchedAt, stations: Record<icao, { metar, taf, airport }> }>}
 */
export async function fetchBriefWeather({ ids = [], fetchImpl = globalThis.fetch, now = Date.now(), force = false } = {}) {
  const list = [...new Set(ids.map(normalizeIcao).filter(Boolean))].slice(0, 4);
  if (!list.length) return { ok: false, stale: false, error: 'No airport set', fetchedAt: new Date(now).toISOString(), stations: {} };
  const key = list.join(',');
  const hit = wxCache.get(key);
  if (!force && hit && now - hit.at < WX_CACHE_MS) return { ...hit.value, cached: true };
  if (inflight.has(key)) return inflight.get(key);

  const p = (async () => {
    try {
      const [metars, tafs, apt] = await Promise.all([
        getJson(`${AWC_API}/metar?ids=${key}&format=json`, fetchImpl),
        getJson(`${AWC_API}/taf?ids=${key}&format=json`, fetchImpl).then((r) => ({ ok: true, r }), (e) => ({ ok: false, e })),
        airports(list, fetchImpl, now),
      ]);
      const stations = {};
      for (const id of list) {
        const m = metars.filter((r) => String(r?.icaoId).toUpperCase() === id)
          .sort((a, b) => Number(b.obsTime || 0) - Number(a.obsTime || 0))[0] || null;
        const t = tafs.ok ? tafs.r.find((r) => String(r?.icaoId).toUpperCase() === id && (r.mostRecent == null || r.mostRecent === 1)) || null : null;
        stations[id] = { metar: m, taf: t, tafError: tafs.ok ? null : String(tafs.e?.message || tafs.e), airport: apt[id] || null };
      }
      const value = { ok: true, stale: false, fetchedAt: new Date(now).toISOString(), stations };
      wxCache.set(key, { at: now, value });
      return { ...value, cached: false };
    } catch (err) {
      const error = String(err?.message || err);
      if (hit && now - hit.at < STALE_MAX_MS) return { ...hit.value, stale: true, cached: true, error, staleMin: Math.round((now - hit.at) / 60000) };
      return { ok: false, stale: false, error, fetchedAt: new Date(now).toISOString(), stations: {} };
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}
