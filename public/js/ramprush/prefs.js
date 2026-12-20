/**
 * Ramp Rush UI preferences (view mode + Retro Dither/CRT toggle), persisted in localStorage.
 * Pure & storage-injectable so unit tests can verify defaults, validation, and private-mode fallback.
 */

export const PREFS_KEY = 'pilotlog.ramprush.prefs.v1';
export const VIEW_MODES = Object.freeze({ TOWER: '2.5d', TACTICAL: '2d' });
export const DEFAULT_PREFS = Object.freeze({ viewMode: VIEW_MODES.TOWER, retro: false });

export function normalizeViewMode(v) {
  return v === VIEW_MODES.TACTICAL ? VIEW_MODES.TACTICAL : VIEW_MODES.TOWER;
}

export function normalizePrefs(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFS };
  return {
    viewMode: normalizeViewMode(raw.viewMode),
    retro: raw.retro === true,
  };
}

export function loadPrefs(storage) {
  try {
    const s = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!s) return { ...DEFAULT_PREFS };
    const text = s.getItem(PREFS_KEY);
    if (!text) return { ...DEFAULT_PREFS };
    return normalizePrefs(JSON.parse(text));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(prefs, storage) {
  const clean = normalizePrefs(prefs);
  try {
    const s = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (s) s.setItem(PREFS_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}
