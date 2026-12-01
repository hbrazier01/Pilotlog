/**
 * Pattern Work — live wind for the game from the existing METAR fetcher (aviationweather.gov, cached 5 min).
 * Pure shaping lives in patternWindFromWeather() so tests never touch the network; the route falls back to a
 * clearly-labeled offline preset whenever the feed is unavailable.
 */
import { normalizeIcao } from '../weather/fetch.mjs';

export const OFFLINE_PRESET = Object.freeze({ dir: 320, speed: 10, gust: 0 });

export function offlineWind(icao = '', error = 'offline') {
  return { ok: false, source: 'offline', icao: icao || null, wind: { ...OFFLINE_PRESET }, error, note: 'Live wind unavailable — using the preset wind.' };
}

/** getStationWeather() payload → { ok, source:'live', icao, name, wind:{dir|null,speed,gust}, raw, obsTime, runways } */
export function patternWindFromWeather(weather, icao = '') {
  const m = weather?.metar;
  if (!weather?.ok || !m) return offlineWind(icao, weather?.error || 'no METAR');
  const vrb = typeof m.wdir === 'string' && /VRB/i.test(m.wdir);
  const dir = vrb ? null : Number.isFinite(Number(m.wdir)) ? Number(m.wdir) % 360 : null;
  const speed = Number.isFinite(Number(m.wspd)) ? Math.max(0, Math.min(60, Number(m.wspd))) : 0;
  const gust = Number.isFinite(Number(m.wgst)) ? Math.max(0, Math.min(80, Number(m.wgst))) : 0;
  const runways = Array.isArray(weather.station?.runways)
    ? weather.station.runways.filter((r) => r && Array.isArray(r.headings)).slice(0, 8).map((r) => ({ id: String(r.id).slice(0, 12), headings: r.headings.map((h) => Math.round(Number(h)) % 360) }))
    : [];
  return {
    ok: true, source: weather.stale ? 'stale' : 'live', icao: String(m.icao || icao).toUpperCase().slice(0, 4),
    name: String(weather.station?.name || '').slice(0, 60), wind: { dir, speed, gust: gust > speed ? gust : 0 }, variable: vrb,
    raw: String(m.raw || '').slice(0, 200), obsTime: m.obsTime || null, runways,
  };
}

export { normalizeIcao };
