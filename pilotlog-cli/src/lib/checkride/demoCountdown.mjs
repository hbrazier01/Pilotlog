/**
 * demoCountdown.mjs — Checkride Countdown input for the signed-out SAMPLE view. Pure; no I/O.
 *
 * One shared sample: the countdown reads the exact same demoData() logbook as Dashboard, Logbook and the Club Switch
 * Packet (same entries, hours, last-flight date), and its target date is the Dashboard's projected checkride date, so
 * every page tells one story. (The older standalone countdownDemo() fixture remains only for unit tests and scripts.)
 */
import { computeCheckride } from './index.mjs';
import { demoData, projectCheckride } from './insights.mjs';
import { COUNTDOWN_DEFAULTS } from './countdown.mjs';

/** @returns {{ entries: object[], config: object, targetFinish: string|null }} */
export function demoCountdownInput(asOf = new Date()) {
  const d = demoData(asOf);
  const cr = computeCheckride(d.entries, d.store, { asOf });
  const proj = projectCheckride(cr, d.entries, asOf);
  const targetFinish = proj.date || COUNTDOWN_DEFAULTS.targetFinish;
  return { entries: d.entries, targetFinish, config: { ...COUNTDOWN_DEFAULTS, targetFinish, manual: { singleEngine: true } } };
}
