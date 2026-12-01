/**
 * Pattern Work — radio-call prompts (multiple choice) with concise phraseology.
 *
 * CTAF (non-towered) wording follows AIM 4-1-9 self-announce practice: start with the airport name + "traffic",
 * give your position relative to the runway, and end with the airport name again. "Any traffic in the area,
 * please advise" is not a recognized self-announce phrase (AIM 4-1-9), so it is always a wrong answer.
 * Towered wording: report position as requested and read back the runway with landing clearances (AIM 4-2-3,
 * 4-3-2). Callsign and field name are generic placeholders; nothing personal is hardcoded.
 */
export const DEFAULT_CALLSIGN = Object.freeze({ full: 'Trainer One Two Three Alpha Bravo', short: 'Trainer Three Alpha Bravo' });
export const DEFAULT_FIELD = 'Practice Field';

function rwySpoken(rwy) { return `runway ${rwy}`; }

/** Deterministic shuffle (mulberry32) so a seed always yields the same option order. */
export function seededShuffle(arr, seed = 1) {
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/**
 * Build one prompt. ctx: { id: 'midfield'|'base', mode: 'ctaf'|'towered', side: 'left'|'right', runway: '35',
 *   field?, callsign?: {full, short}, seed? } → { id, title, situation, options: [{text, correct, why}], answerIndex }
 */
export function buildPrompt(ctx) {
  const side = ctx.side === 'right' ? 'right' : 'left';
  const other = side === 'left' ? 'right' : 'left';
  const rwy = String(ctx.runway || '36');
  const recip = String(((Number(rwy) + 18 - 1) % 36) + 1).padStart(2, '0');
  const field = String(ctx.field || DEFAULT_FIELD);
  const cs = ctx.callsign || DEFAULT_CALLSIGN;
  const towered = ctx.mode === 'towered';
  let title, situation, opts;
  if (ctx.id === 'midfield') {
    if (!towered) {
      title = 'CTAF · midfield downwind';
      situation = `You are midfield ${side} downwind for ${rwySpoken(rwy)} at ${field} (non-towered). Make your position report.`;
      opts = [
        { text: `${field} traffic, ${cs.full}, midfield ${side} downwind ${rwySpoken(rwy)}, full stop, ${field}.`, correct: true, why: 'Airport name first and last, position, runway, intentions.' },
        { text: `${field} traffic, ${cs.full}, midfield ${other} downwind ${rwySpoken(rwy)}, full stop, ${field}.`, correct: false, why: `Wrong pattern direction: you are flying ${side} traffic.` },
        { text: `Any traffic in the area, please advise, ${cs.full} on downwind.`, correct: false, why: 'Not a recognized self-announce call (AIM 4-1-9), and it gives no airport or runway.' },
      ];
    } else {
      title = 'Tower · report midfield downwind';
      situation = `${field} Tower asked you to report midfield ${side} downwind for ${rwySpoken(rwy)}. You are there now.`;
      opts = [
        { text: `${field} Tower, ${cs.short}, midfield ${side} downwind ${rwySpoken(rwy)}.`, correct: true, why: 'Facility, callsign, position as requested.' },
        { text: `${field} Tower, ${cs.short}, ${side} base ${rwySpoken(rwy)}.`, correct: false, why: 'Wrong position: you are on downwind, not base.' },
        { text: `${field} Tower, ${cs.short}, midfield ${side} downwind ${rwySpoken(recip)}.`, correct: false, why: `Wrong runway: you are in the pattern for ${rwy}.` },
      ];
    }
  } else if (ctx.id === 'base') {
    if (!towered) {
      title = 'CTAF · turning base';
      situation = `You are turning ${side} base for ${rwySpoken(rwy)} at ${field} (non-towered).`;
      opts = [
        { text: `${field} traffic, ${cs.full}, turning ${side} base ${rwySpoken(rwy)}, full stop, ${field}.`, correct: true, why: 'Clear position, runway, and the airport name repeated at the end.' },
        { text: `${field} traffic, ${cs.full}, turning ${side} base ${rwySpoken(recip)}, full stop, ${field}.`, correct: false, why: `Wrong runway: ${recip} is the opposite direction.` },
        { text: `${cs.full}, turning base.`, correct: false, why: 'No airport name or runway: pilots on a shared CTAF cannot tell which airport you are at.' },
      ];
    } else {
      title = 'Tower · landing clearance readback';
      situation = `Tower: "${cs.short}, ${rwySpoken(rwy)}, cleared to land." Read it back.`;
      opts = [
        { text: `Cleared to land ${rwySpoken(rwy)}, ${cs.short}.`, correct: true, why: 'Read back the clearance with the runway, then your callsign.' },
        { text: `Roger, ${cs.short}.`, correct: false, why: 'A landing clearance must be read back with the runway (AIM 4-4-7).' },
        { text: `Cleared to land ${rwySpoken(recip)}, ${cs.short}.`, correct: false, why: `Wrong runway read back: the clearance was for ${rwy}.` },
      ];
    }
  } else throw new Error('unknown radio prompt');
  const options = seededShuffle(opts, (Number(ctx.seed) || 1) + (ctx.id === 'base' ? 7 : 0));
  return { id: ctx.id, title, situation, options, answerIndex: options.findIndex((o) => o.correct), mode: towered ? 'towered' : 'ctaf' };
}

export function gradeAnswer(prompt, choiceIndex) {
  const i = Number.isInteger(choiceIndex) ? choiceIndex : -1;
  return { correct: i === prompt.answerIndex, timedOut: i < 0, explanation: (prompt.options[prompt.answerIndex] || {}).why || '' };
}

/** Structural validation used by tests: exactly one correct option, unique texts, runway + direction present. */
export function validatePrompt(p, { runway, side } = {}) {
  const errs = [];
  if (!p || !Array.isArray(p.options) || p.options.length < 2 || p.options.length > 4) errs.push('2–4 options required');
  else {
    if (p.options.filter((o) => o.correct).length !== 1) errs.push('exactly one correct option');
    if (new Set(p.options.map((o) => o.text)).size !== p.options.length) errs.push('duplicate option text');
    const right = p.options[p.answerIndex];
    if (!right || !right.correct) errs.push('answerIndex mismatch');
    else {
      if (runway && !right.text.includes(`runway ${runway}`)) errs.push('correct call must name the runway');
      if (side && p.id === 'midfield' && !right.text.includes(side)) errs.push('correct call must name the pattern direction');
      if (/please advise/i.test(right.text)) errs.push('"please advise" is not standard phraseology');
      if (right.text.length > 140) errs.push('correct call too long to be concise');
    }
    for (const o of p.options) if (!o.why) errs.push('every option needs an explanation');
  }
  return errs;
}
