/**
 * Post-Flight Debrief: browser speech capture (Web Speech API) with a typed fallback.
 * No paid service, no keys: SpeechRecognition is the browser's built-in engine. When it is missing (Firefox,
 * some in-app browsers), the page is not on HTTPS, or the microphone is refused, the caller falls back to the
 * transcript box, where the student types or pastes the debrief.
 * Pure module: everything browser-specific comes in through `win`, so it is testable with a fake window.
 */
export function getSpeechCtor(win) {
  if (!win) return null;
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

/** { voice: boolean, reason?: 'unsupported' | 'insecure' } */
export function speechSupport(win) {
  if (!getSpeechCtor(win)) return { voice: false, reason: 'unsupported' };
  if (win.isSecureContext === false) return { voice: false, reason: 'insecure' };
  return { voice: true };
}

export const FALLBACK_MESSAGES = {
  unsupported: "Voice capture isn't available in this browser. Type or paste your debrief below.",
  insecure: 'Voice capture needs a secure (HTTPS) page. Type or paste your debrief below.',
  'mic-denied': 'Microphone access was blocked. Type or paste your debrief below, or allow the mic and try again.',
  'no-speech': "Didn't catch anything. Try again, or type your debrief below.",
  error: 'Voice capture stopped. Your words so far are kept; type to finish.',
};

/**
 * Start/stop dictation. Returns null when voice is unavailable (caller shows the typed fallback).
 * handlers: onText(fullText, { interim }), onState('listening' | 'idle'), onError(code)
 * Chrome ends a session after a pause; while the student is still recording we restart it, until maxMs.
 */
export function createDictation(win, { onText = () => {}, onState = () => {}, onError = () => {}, lang = 'en-US', maxMs = 75000, now = () => Date.now(), setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (t) => clearTimeout(t) } = {}) {
  const support = speechSupport(win);
  if (!support.voice) return null;
  const Ctor = getSpeechCtor(win);
  let rec = null, active = false, finals = '', startedAt = 0, timer = null, failed = false;

  const emit = (interim = '') => onText((finals + (interim ? ' ' + interim : '')).replace(/\s+/g, ' ').trim(), { interim: !!interim });
  function session() {
    rec = new Ctor();
    rec.lang = lang; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        const t = r[0] && r[0].transcript ? r[0].transcript : '';
        if (r.isFinal) finals += (finals ? ' ' : '') + t.trim(); else interim += t;
      }
      emit(interim.trim());
    };
    rec.onerror = (ev) => {
      const code = ev && ev.error;
      if (code === 'no-speech' || code === 'aborted') return; // onend handles restart/stop
      failed = true;
      onError(code === 'not-allowed' || code === 'service-not-allowed' ? 'mic-denied' : 'error');
      stop();
    };
    rec.onend = () => {
      if (active && !failed && now() - startedAt < maxMs) { try { session(); } catch { stop(); } return; }
      if (active) stop();
    };
    rec.start();
  }
  function start(existing = '') {
    if (active) return;
    finals = String(existing || '').trim(); failed = false; active = true; startedAt = now();
    try { session(); } catch { active = false; onError('error'); return; }
    timer = setTimer(() => stop(), maxMs);
    onState('listening');
  }
  function stop() {
    if (!active) return;
    active = false;
    if (timer) { clearTimer(timer); timer = null; }
    try { rec && rec.stop(); } catch { /* already stopped */ }
    emit('');
    onState('idle');
  }
  return { start, stop, get active() { return active; } };
}
