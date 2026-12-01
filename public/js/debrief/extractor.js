/**
 * Post-Flight Debrief extractor: transcript → draft logbook entry.
 *
 * Interface (any extractor, rule-based or a model later):
 *   extractor = { id: string, extract(transcript: string, ctx?: { today?: 'YYYY-MM-DD', homeAirport?: string }) → RawDraft }
 *   RawDraft  = { maneuvers: [{ code, evidence[] }], observations: [{ id, code, text, standard, evidence[] }],
 *                 strengths: [{ code, evidence[] }], entry: { date, totalTime, from, to, solo, dayLandings, nightLandings } }
 * extractDebrief() always runs the extractor's output through normalizeDraft(), which keeps only known ACS codes
 * and standards, drops anything phrased as a grade, caps sizes and builds the remarks. So a swapped-in extractor
 * cannot put an unknown task, an invented standard or a grade into a student's draft.
 *
 * The built-in extractor (createRuleExtractor, id 'rules-v1') is deterministic keyword/phrase matching. No network,
 * no model, no randomness: the same transcript always gives the same draft. It runs in the browser, so the
 * transcript never leaves the student's device; only the reviewed entry is sent when the student saves.
 *
 * Observations are phrased as things that happened ("Floated in the flare"), never as grades.
 * Pure ES module: no DOM, no Node imports.
 */
import { DEBRIEF_ACS_TASKS, DEBRIEF_ACS_SKILLS, SHORT_LABELS, isDebriefTask, isDebriefSkill, taskOrder } from './acs-ref.js';

export const EXTRACTOR_ID = 'rules-v1';
export const MAX_TRANSCRIPT = 4000;
export const REMARKS_MAX = 500;

// ── text helpers ────────────────────────────────────────────────────────────
const NUM_WORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const NUM_RE = '(\\d+(?:\\.\\d+)?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)';
const toNum = (s) => (s in NUM_WORDS ? NUM_WORDS[s] : Number(s));

/** Lower-case, unify dashes/quotes and common spellings so rules stay short. */
export function normalizeText(text) {
  return String(text ?? '').slice(0, MAX_TRANSCRIPT)
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, ' - ')
    .toLowerCase()
    .replace(/\btouch[- ]?(?:and|&|n|'n')[- ]?go(e?s)?\b/g, 'touch and go$1')
    .replace(/\bt\s?&\s?gs?\b/g, 'touch and goes')
    .replace(/\bgo[- ]arounds?\b/g, (m) => (m.endsWith('s') ? 'go arounds' : 'go around'))
    .replace(/\bcross[- ]wind\b/g, 'crosswind')
    .replace(/\b(\w+) point (\w+) (hours?|hrs?)\b/g, (m, a, b, u) => (a in NUM_WORDS || /^\d+$/.test(a)) && (b in NUM_WORDS || /^\d$/.test(b)) ? `${toNum(a)}.${toNum(b)} ${u}` : m)
    .replace(/\bpoint (\w+) (hours?|hrs?)\b/g, (m, b, u) => (b in NUM_WORDS || /^\d$/.test(b)) ? `0.${toNum(b)} ${u}` : m)
    .replace(/\s+/g, ' ').trim();
}

/** Sentences, then clauses (split on commas/semicolons and contrast words). Offsets are into the normalized text. */
export function splitSentences(norm) {
  const out = [];
  const re = /[^.!?\n]+[.!?]*/g;
  let m;
  while ((m = re.exec(norm))) {
    const s = m[0].trim();
    if (s) out.push(s.replace(/[.!?]+$/, ''));
  }
  return out;
}
export function splitClauses(sentence) {
  return sentence.split(/\s*[,;:]\s*|\s+(?:but|though|although|except|however|whereas)\s+/).map((c) => c.trim()).filter(Boolean);
}

const NEG_RE = /\b(no|not|never|didn't|didnt|did not|wasn't|wasnt|weren't|without|don't|dont|zero|nothing)\b/;
/** True when a negation word sits in the few words before `index` in `clause` (e.g. "didn't balloon"). */
export function negatedAt(clause, index) {
  const before = clause.slice(0, index).split(' ').slice(-5).join(' ');
  return NEG_RE.test(before);
}

// ── maneuver rules: phrase → ACS task ───────────────────────────────────────
// Rules marked `landing` resolve to short-field / soft-field / normal landing from the sentence context.
const SHORT = /\bshort[- ]?field\b/, SOFT = /\bsoft[- ]?field\b/;
const TAKEOFF_WORDS = /\b(take ?offs?|took off|taking off|departure|climb ?out|rotat(e|ed|ion|ing)|lift ?off)\b/;
const LANDING_WORDS = /\b(land(ed|ing|ings)?|touch and go(es)?|full stops?|flare|round ?out|touch ?down|final)\b/;
const EMERGENCY_WORDS = /\b(engine (failure|out|cut)|engine[- ]out|forced landing|emergency (landing|approach)|simulated emergency|best glide|power off 180)\b/;

export const MANEUVER_RULES = [
  { code: 'PA.II.D', re: /\btaxi(ed|ing|ways?)?\b/ },
  { code: 'PA.II.F', re: /\b(run ?-?ups?|before[- ]takeoff check(list)?|mag check)\b/ },
  { code: 'PA.III.A', re: /\b(radio( calls?)?|tower|atc|read ?backs?|clearances?|ctaf|unicom|ground control|position reports?)\b/ },
  { code: 'PA.III.B', re: /\b(pattern|downwind|base leg|turn(ed|ing)? base|upwind|crosswind leg|turn(ed|ing)? (on)?(to )?crosswind|on crosswind|turn(ed|ing)? final)\b/ },
  { code: 'TAKEOFF', re: TAKEOFF_WORDS, exclude: /\b(short|soft)[- ]?field\b/ },
  { code: 'LANDING', re: /\b(land(ed|ing|ings)?|touch and go(es)?|full stops?|flare|round ?out|touch ?downs?|crosswind)\b/, exclude: EMERGENCY_WORDS },
  { code: 'PA.IV.M', re: /\b(forward slip|side ?slip|slip(ped|ping|s)? (it )?(in|down|to)|slips)\b/ },
  { code: 'PA.IV.N', re: /\b(go arounds?|went around|go around|rejected landing|balked landing)\b/ },
  { code: 'PA.V.A', re: /\bsteep turns?\b/ },
  { code: 'PA.V.B', re: /\b(turns? around a point|s[- ]turns?|rectangular course|ground reference)\b/ },
  { code: 'PA.VI.A', re: /\b(pilotage|dead reckoning|checkpoints?)\b/ },
  { code: 'PA.VI.C', re: /\b(divert(ed|ing)?|diversion)\b/ },
  { code: 'PA.VII.A', re: /\b(slow flight|minimum controllable|mct)\b/ },
  { code: 'PA.VII.B', re: /\b(power[- ]off stalls?|approach stalls?|landing stalls?)\b/ },
  { code: 'PA.VII.C', re: /\b(power[- ]on stalls?|departure stalls?|takeoff stalls?)\b/ },
  { code: 'STALL', re: /\bstall(s|ed|ing)?\b(?! (horn|warning))/ },
  { code: 'PA.VIII.A', re: /\b(hood|foggles|simulated instruments?|instrument (work|practice)|straight and level)\b/ },
  { code: 'PA.VIII.E', re: /\bunusual attitudes?\b/ },
  { code: 'PA.IX.A', re: /\bemergency descents?\b/ },
  { code: 'PA.IX.B', re: EMERGENCY_WORDS },
  { code: 'PA.XI.A', re: /\bnight\b/ },
  { code: 'PA.XII.A', re: /\b(tie ?downs?|tied (it |her )?down|post ?-?flight (inspection|check)|secured the (plane|airplane|aircraft)|parked (the plane|it))\b/ },
];

function resolveLanding(sentence) {
  const out = [];
  if (SHORT.test(sentence)) out.push('PA.IV.F');
  if (SOFT.test(sentence)) out.push('PA.IV.D');
  return out.length ? out : ['PA.IV.B'];
}
const FIELD_RE = /\b(short|soft)[- ]?field( (take ?offs?|departures?|landings?|approach(es)?|arrivals?))?\b/g;
const FIELD_CODES = { short: { to: 'PA.IV.E', ld: 'PA.IV.F' }, soft: { to: 'PA.IV.C', ld: 'PA.IV.D' } };
/** Short/soft-field mentions → codes. "short field landings" → IV.F only; a bare "short field" → by context, else both. */
function fieldCodes(sentence, rest) {
  const out = [];
  for (const m of sentence.matchAll(FIELD_RE)) {
    const c = FIELD_CODES[m[1]];
    if (m[3]) { out.push(/take|depart/.test(m[3]) ? c.to : c.ld); continue; }
    const to = TAKEOFF_WORDS.test(rest), ld = LANDING_WORDS.test(rest) || /\bapproach/.test(rest);
    if (to || !ld) out.push(c.to);
    if (ld || !to) out.push(c.ld);
  }
  return out;
}

/** Maneuver codes mentioned in a sentence (or clause), with the matched phrase. */
export function maneuversIn(sentence) {
  const hits = [];
  const add = (code, phrase) => { if (!hits.some((h) => h.code === code)) hits.push({ code, phrase }); };
  // Qualified short/soft-field phrases are consumed first so "short field landings" is not also a normal landing.
  const rest = sentence.replace(/\b(short|soft)[- ]?field (take ?offs?|departures?|landings?|approach(es)?|arrivals?)\b/g, ' ');
  for (const r of MANEUVER_RULES) {
    const text = r.code === 'LANDING' || r.code === 'TAKEOFF' ? rest : sentence;
    const m = text.match(r.re);
    if (!m) continue;
    if (r.exclude && r.exclude.test(text)) continue;
    // a pattern-leg "crosswind" is not a crosswind landing
    if (r.code === 'LANDING' && m[0] === 'crosswind' && /\b(crosswind leg|turn(ed|ing)? (on)?(to )?crosswind|on crosswind)\b/.test(text) && !/\b(land|touch|flare)/.test(text)) continue;
    // a bare "short field" with a landing word nearby is handled by fieldCodes
    if (r.code === 'LANDING' || r.code === 'TAKEOFF') {
      if (/\b(short|soft)[- ]?field\b/.test(rest)) continue;
      add(r.code === 'LANDING' ? 'PA.IV.B' : 'PA.IV.A', m[0]);
    }
    else if (r.code === 'STALL') { if (!hits.some((h) => h.code === 'PA.VII.B' || h.code === 'PA.VII.C')) { add('PA.VII.B', m[0]); add('PA.VII.C', m[0]); } }
    else add(r.code, m[0]);
  }
  fieldCodes(sentence, rest).forEach((c) => add(c, (sentence.match(/\b(short|soft)[- ]?field\b/) || [''])[0]));
  // a crosswind takeoff is also a takeoff
  if (/\bcrosswind (take ?off|departure)\b/.test(sentence)) add('PA.IV.A', 'crosswind takeoff');
  return hits;
}

/** Extra hints a clause gives about which maneuver it refers to ("…late on the power on"). */
function clauseHints(clause) {
  const out = maneuversIn(clause).map((h) => h.code);
  if (/\bpower[- ]on\b/.test(clause)) out.push('PA.VII.C');
  if (/\bpower[- ]off\b/.test(clause) && !/\b180\b/.test(clause)) out.push('PA.VII.B');
  return out;
}

// ── observation rules: phrase → "work on next time" ─────────────────────────
// `code` is fixed, or `ctx` lists [task, standard] candidates resolved from the maneuvers in the same sentence
// (falling back to the most recent earlier sentence). `landing: {S}` resolves via resolveLanding().
const L = (skillByTask) => ({ landing: skillByTask });
export const OBSERVATION_RULES = [
  // landings
  { id: 'float', re: /\b(float(ed|ing|y)?|landed long|long landing|touched down long)\b/, text: 'Floated in the flare', ...L({ 'PA.IV.B': 'S10', 'PA.IV.F': 'S10', 'PA.IV.D': 'S10' }) },
  { id: 'balloon', re: /\bballoon(ed|ing|s)?\b/, text: 'Ballooned during the round-out', ...L({ 'PA.IV.B': 'S9', 'PA.IV.D': 'S9', 'PA.IV.F': 'S10' }) },
  { id: 'bounce', re: /\bbounc(e|ed|es|ing|y)\b/, text: 'Touchdown bounced', ...L({ 'PA.IV.B': 'S9', 'PA.IV.D': 'S9', 'PA.IV.F': 'S10' }) },
  { id: 'flat', re: /\b(landed (it )?flat|flat (landing|touchdown)|nose ?(wheel|gear) (first|landing)|landed on the nose ?(wheel|gear))\b/, text: 'Touched down flatter than the landing attitude', ...L({ 'PA.IV.B': 'S10', 'PA.IV.F': 'S10', 'PA.IV.D': 'S10' }) },
  { id: 'firm', re: /\b((hard|firm) (landing|touchdown|arrival)|landed (it )?(hard|firm)|dropped it in|slammed it)\b/, text: 'Touchdown was firm', ...L({ 'PA.IV.B': 'S9', 'PA.IV.D': 'S9', 'PA.IV.F': 'S10' }) },
  { id: 'fast-final', re: /\b((fast|hot) on (short )?(final|approach)|carried (too much |extra )?(speed|airspeed)|extra (speed|airspeed) on (short )?(final|approach)|(too|a (little|bit)|little) fast on (short )?(final|approach))\b/, text: 'Approach speed ran above target on final', ...L({ 'PA.IV.B': 'S7', 'PA.IV.F': 'S7' }) },
  { id: 'slow-final', re: /\b((too |a (little|bit) |little )?slow on (short )?(final|approach)|low and slow)\b/, text: 'Approach speed ran below target on final', ...L({ 'PA.IV.B': 'S7', 'PA.IV.F': 'S7' }) },
  { id: 'high-final', re: /\b((too |a (little|bit) |little )?high on (short )?(final|approach)|came in (too )?high|steep (final|approach))\b/, text: 'Approach was high on final', ...L({ 'PA.IV.B': 'S6' }) },
  { id: 'low-final', re: /\b((too |a (little|bit) |little )?low on (short )?(final|approach)|came in (too )?low|dragged it in)\b/, text: 'Approach was low on final', ...L({ 'PA.IV.B': 'S6' }) },
  { id: 'xwind', re: /\b(side ?load(ed|ing)?|weathervan(ed|ing)|blown off (the )?center ?line|drifted off (the )?center ?line|crab(bed)? (at|on|into) (the )?touch ?down|crosswind (was|got|is) (tough|hard|challenging|tricky|rough|a handful)|(struggled|fought|wrestled) (with )?(the )?crosswind|not enough (aileron|wind correction|crosswind correction)|(forgot|didn't hold|did not hold|let go of) (the |my )?(aileron|crosswind correction|wind correction))\b/, text: 'Drifted sideways in the crosswind near touchdown', ...L({ 'PA.IV.B': 'S8' }) },
  { id: 'late-go-around', re: /\b((late|slow) (to )?(go around|going around)|go around was late|should have gone around|waited too long to go around)\b/, code: 'PA.IV.N', std: 'PA.IV.N.S3', text: 'Go-around decision came late' },
  { id: 'missed-landing-checklist', re: /\b(forgot|skipped|missed|rushed) (the |my )?(before[- ]landing|landing) (checklist|check|flow)\b/, code: 'PA.IV.B', std: 'PA.IV.B.S1', text: 'Before-landing checklist was missed or rushed' },
  // takeoff / climb
  { id: 'rudder', re: /\b((not enough|more|needed more|need more|forgot) right rudder|didn't use enough (right )?rudder|veered (left|right|off)|wandered (off|on) the (center ?line|runway))\b/, ctx: [['PA.VII.C', 'PA.VII.C.S6'], ['PA.VII.B', 'PA.VII.B.S6'], ['PA.IV.A', 'PA.IV.A.S14']], fallback: ['PA.IV.A', 'PA.IV.A.S14'], text: 'Directional control needed more right rudder' },
  { id: 'climb-pitch', re: /\b(over ?-?rotat(ed|ion)|pitch(ed)? (too |way )?(high|steep|low) (on|in|during) (the )?(climb|climb ?out|departure)|(airspeed|speed) (wandered|drifted|was all over) (on|in|during) (the )?climb)\b/, code: 'PA.IV.A', std: 'PA.IV.A.S11', text: 'Climb pitch and airspeed wandered from Vy' },
  // altitude / heading: resolved from the maneuver being flown
  { id: 'altitude', re: /\b((lost|losing|lose|dropped|dropping|gave up|sank|bled off) ([a-z0-9 ]{0,18})?(altitude|\d+ ?(feet|ft|foot))|(gained|gaining|climbed|ballooned up) ([a-z0-9 ]{0,18})?(altitude|\d+ ?(feet|ft|foot))|altitude (wandered|drifted|was all over|got away|crept))\b/,
    ctx: [['PA.V.A', 'PA.V.A.S5'], ['PA.VII.A', 'PA.VII.A.S5'], ['PA.V.B', 'PA.V.B.S7'], ['PA.VIII.A', 'PA.VIII.A.S2'], ['PA.VI.A', 'PA.VI.A.S7'], ['PA.III.B', 'PA.III.B.S5']], text: 'Altitude drifted during {task}' },
  { id: 'heading', re: /\b((lost|wandered off|drifted off|lose) (the |my )?heading|heading (wandered|drifted|got away)|dropped (a|the) wing|wing dropped)\b/,
    ctx: [['PA.VII.B', 'PA.VII.B.S6'], ['PA.VII.C', 'PA.VII.C.S6'], ['PA.VII.A', 'PA.VII.A.S5'], ['PA.VIII.A', 'PA.VIII.A.S2'], ['PA.VI.A', 'PA.VI.A.S7']], text: 'Heading wandered during {task}' },
  { id: 'rollout', re: /\b((overshot|blew through|missed|went past) (the |my )?(roll ?-?out|rollout heading|entry heading)|rolled out (late|early|past|short))\b/, code: 'PA.V.A', std: 'PA.V.A.S5', text: 'Steep turn rollout missed the entry heading' },
  { id: 'bank', re: /\b(over ?-?bank(ed|ing)?|bank (angle )?(crept|got|went|drifted|wandered|was all over)|lost (the |my )?bank|shallowed (out )?the bank)\b/, code: 'PA.V.A', std: 'PA.V.A.S5', text: 'Bank angle wandered from 45° in the steep turn' },
  { id: 'coordination', re: /\b(ball (was )?(out|off|all over)|uncoordinated|skid(ded|ding|dy)?|slipping in the turn)\b/,
    ctx: [['PA.V.A', 'PA.V.A.S3'], ['PA.VII.A', 'PA.VII.A.S4'], ['PA.VII.B', 'PA.VII.B.S6'], ['PA.VII.C', 'PA.VII.C.S6']], text: 'Coordination slipped (ball out) during {task}' },
  // slow flight & stalls
  { id: 'stall-horn', re: /\b(stall (horn|warning) (went off|sounded|came on|kept going|chirped|beeped)|got the (stall )?(horn|warning)|heard the (stall )?horn)\b/, code: 'PA.VII.A', std: 'PA.VII.A.S4', text: 'Stall warning sounded during slow flight', needs: 'PA.VII.A' },
  { id: 'late-recovery', re: /\b(late recovery|recovered (a (little|bit) |too |kind of |pretty )?late|slow to recover|held it too long|waited too long to recover|recovery was (slow|late))\b/, ctx: [['PA.VII.B', 'PA.VII.B.S7'], ['PA.VII.C', 'PA.VII.C.S7']], text: 'Stall recovery came late in {task}' },
  { id: 'secondary-stall', re: /\bsecondary stall\b/, ctx: [['PA.VII.B', 'PA.VII.B.S8'], ['PA.VII.C', 'PA.VII.C.S8']], fallback: ['PA.VII.B', 'PA.VII.B.S8'], text: 'Recovery led into a secondary stall' },
  // pattern & radio
  { id: 'pattern-altitude', re: /\b((high|low|above|below|busted|off) (on |of )?(the )?pattern altitude|pattern altitude (was|ran|got|went) (high|low|off)|(climbed|sank|descended) (through|below|above) pattern altitude)\b/, code: 'PA.III.B', std: 'PA.III.B.S5', text: 'Pattern altitude drifted' },
  { id: 'overshoot-final', re: /\b((overshot|blew through|swung past|went through) (the )?(final|turn to final|base to final|extended center ?line|center ?line on final))\b/, code: 'PA.III.B', std: 'PA.III.B.S3', text: 'Overshot the turn to final' },
  { id: 'pattern-shape', re: /\b((wide|tight|close|sloppy) (downwind|pattern|base)|pattern was (wide|tight|sloppy)|downwind was (wide|tight|close))\b/, code: 'PA.III.B', std: 'PA.III.B.S2', text: 'Pattern spacing from the runway varied' },
  { id: 'traffic', re: /\b((lost sight of|didn't see|did not see|never saw) (the )?traffic|spacing (was|got) (tight|close)|too close (to|behind) (the )?(traffic|other plane))\b/, code: 'PA.III.B', std: 'PA.III.B.S6', text: 'Lost track of traffic spacing in the pattern' },
  { id: 'radio', re: /\b((stumbled|tripped|fumbled|stuttered) (on |over |through )?(the |my )?(radio|calls?|radio calls?)|tongue[- ]tied|mic fright|(forgot|missed|botched|blanked on|messed up) (the |my |a )?(call|radio call|position report|frequency change))\b/, code: 'PA.III.A', std: 'PA.III.A.S2', text: 'Radio calls were hesitant' },
  { id: 'readback', re: /\b((forgot|missed|botched|blanked on|messed up|wrong) (the |my |a )?read ?back|read ?back was (wrong|off|incomplete))\b/, code: 'PA.III.A', std: 'PA.III.A.S3', text: 'A readback was missed or incomplete' },
  // ground
  { id: 'taxi', re: /\b(taxied too fast|taxiing too fast|too fast (on|while) (the )?taxi|rode the brakes|riding the brakes|heavy on the brakes)\b/, code: 'PA.II.D', std: 'PA.II.D.S6', text: 'Taxi speed relied on the brakes' },
  { id: 'hold-line', re: /\b(crossed the hold ?(short )?line|past the hold ?(short )?line|missed the hold ?short)\b/, code: 'PA.II.D', std: 'PA.II.D.S8', text: 'Stopped past the hold-short line' },
  { id: 'checklist', re: /\b(forgot|skipped|missed|rushed) (the |my )?(checklist|run ?-?up|before[- ]takeoff (check|checklist)|flow)\b/, code: 'PA.II.F', std: 'PA.II.F.S2', text: 'A checklist item was missed or rushed' },
  // emergencies
  { id: 'field-late', re: /\b((picked|chose|found) (the |a )?(field|landing spot|spot) (late|too late)|(late|slow) (to )?(pick|picking|choose|choosing|find|finding) (a |the )?(field|landing spot|spot))\b/, code: 'PA.IX.B', std: 'PA.IX.B.S3', text: 'Landing field was picked late' },
  { id: 'glide-speed', re: /\b((fast|slow) (for|on|than) best glide|(didn't|did not|forgot to) (hold|pitch for|trim for|set) best glide|best glide (was|ran) (fast|slow|off))\b/, code: 'PA.IX.B', std: 'PA.IX.B.S1', text: 'Best-glide airspeed wandered' },
  { id: 'glide-path', re: /\b((overshot|undershot|came up short of|long on|short of) (the )?(field|landing area|touchdown zone|spot))\b/, code: 'PA.IX.B', std: 'PA.IX.B.S4', text: 'Glide path ended short of or past the chosen field' },
  // hood
  { id: 'scan', re: /\b(fixat(ed|ing|ion)|lost (my |the )?scan|scan (broke|broke down|was slow|fell apart)|chased the needles?)\b/, code: 'PA.VIII.A', std: 'PA.VIII.A.S1', text: 'Instrument scan fixated on one instrument' },
  { id: 'ua-sequence', re: /\b((pulled|rolled|added power) (before|first)|wrong (recovery )?(order|sequence)|recovery (order|sequence) was (off|wrong))\b/, code: 'PA.VIII.E', std: 'PA.VIII.E.S1', text: 'Unusual-attitude recovery steps came out of order', needs: 'PA.VIII.E' },
];

const POSITIVE_RE = /\b(nailed|greased|solid|smooth(er)?|good|great|clean|happy with|felt (good|comfortable|better|confident)|better than last time|on speed|on altitude|dialed( in)?|spot on|went well)\b/;

/** Words that would turn an observation into a grade. Observations containing them are dropped. */
export const GRADE_RE = /\b(fail(ed|ing|s)?|unsat(isfactory)?|grade[ds]?|scor(e|ed|es|ing)|poor(ly)?|bad(ly)?|terrible|awful|pass(ed|ing)?|satisfactory|rating|unacceptable|wrong)\b/i;
export const isObservational = (text) => typeof text === 'string' && text.trim().length > 0 && !GRADE_RE.test(text);

// ── entry fields ────────────────────────────────────────────────────────────
function parseHours(norm) {
  const m = norm.match(new RegExp(`\\b${NUM_RE} (?:hours?|hrs?)\\b`));
  if (/\ban hour and a half\b|\bone and a half hours?\b/.test(norm)) return 1.5;
  if (/\bhalf an hour\b/.test(norm)) return 0.5;
  if (m) { const v = toNum(m[1]); return Number.isFinite(v) && v > 0 && v <= 24 ? Math.round(v * 10) / 10 : null; }
  if (/\b(an|one) hour\b/.test(norm)) return 1;
  return null;
}
function parseLandings(norm) {
  const total = norm.match(new RegExp(`\\b${NUM_RE} (?:landings?|ldgs?)\\b`));
  if (total) return toNum(total[1]);
  let n = 0, found = false;
  for (const re of [new RegExp(`\\b${NUM_RE} touch and go(?:es)?\\b`), new RegExp(`\\b${NUM_RE} full stops?\\b`)]) {
    const m = norm.match(re);
    if (m) { n += toNum(m[1]); found = true; }
  }
  return found ? n : null;
}
function parseAirports(raw) {
  const codes = (String(raw).match(/\b[KPC][A-Z]{3}\b/g) || []).filter((c) => !/^(KNOT|KIND|PLAN|PATH|CALL|CLUB|CAME|COME)$/.test(c));
  return { from: codes[0] || '', to: codes[codes.length - 1] || codes[0] || '' };
}

// ── the rule extractor ──────────────────────────────────────────────────────
export function createRuleExtractor() {
  return {
    id: EXTRACTOR_ID,
    extract(transcript, ctx = {}) {
      const raw = String(transcript ?? '').slice(0, MAX_TRANSCRIPT);
      const norm = normalizeText(raw);
      const sentences = splitSentences(norm);
      const maneuvers = new Map();      // code → evidence[]
      const observations = new Map();   // id|code → obs
      const strengths = new Map();
      const addMan = (code, phrase) => { if (!maneuvers.has(code)) maneuvers.set(code, []); if (phrase && !maneuvers.get(code).includes(phrase)) maneuvers.get(code).push(phrase); };
      let lastCodes = [];
      for (const sentence of sentences) {
        const sm = maneuversIn(sentence);
        sm.forEach((h) => addMan(h.code, h.phrase));
        const here = sm.map((h) => h.code);
        const codesForCtx = here.length ? here : lastCodes;
        for (const clause of splitClauses(sentence)) {
          let clauseHadObs = false;
          for (const rule of OBSERVATION_RULES) {
            const m = clause.match(rule.re);
            if (!m || negatedAt(clause, m.index)) continue;
            let code = null, std = null;
            if (rule.landing) {
              const lc = resolveLanding(SHORT.test(clause) || SOFT.test(clause) ? clause : sentence);
              code = lc.find((c) => rule.landing[c]) || 'PA.IV.B';
              std = rule.landing[code] ? `${code}.${rule.landing[code]}` : null;
            } else if (rule.ctx) {
              const hints = clauseHints(clause);
              const hit = rule.ctx.find(([c]) => hints.includes(c)) || rule.ctx.find(([c]) => here.includes(c)) || rule.ctx.find(([c]) => codesForCtx.includes(c));
              if (hit) [code, std] = hit; else if (rule.fallback) [code, std] = rule.fallback; else continue;
            } else { code = rule.code; std = rule.std; }
            if (rule.needs && !here.includes(rule.needs) && !codesForCtx.includes(rule.needs)) continue;
            const key = `${rule.id}|${code}`;
            clauseHadObs = true;
            addMan(code, null);
            const text = rule.text.replace('{task}', (SHORT_LABELS[code] || DEBRIEF_ACS_TASKS[code] || '').toLowerCase());
            if (observations.has(key)) { const o = observations.get(key); if (!o.evidence.includes(m[0])) o.evidence.push(m[0]); continue; }
            observations.set(key, { id: rule.id, code, text, standard: std, evidence: [m[0]] });
          }
          if (!clauseHadObs) {
            const p = clause.match(POSITIVE_RE);
            if (p && !negatedAt(clause, p.index)) {
              const cm = maneuversIn(clause);
              for (const h of cm) { if (!strengths.has(h.code)) strengths.set(h.code, [p[0]]); }
            }
          }
        }
        if (here.length) lastCodes = here;
      }
      const solo = /\b(solo(ed)?|by myself|first solo)\b/.test(norm) && !negatedAt(norm, norm.search(/\b(solo(ed)?|by myself)\b/));
      const night = /\bnight\b/.test(norm) && !negatedAt(norm, norm.search(/\bnight\b/));
      const landings = parseLandings(norm);
      const ap = parseAirports(raw);
      const entry = {
        date: ctx.today || '',
        totalTime: parseHours(norm),
        from: ap.from || ctx.homeAirport || '',
        to: ap.to || ap.from || ctx.homeAirport || '',
        solo,
        dayLandings: landings != null && !night ? landings : null,
        nightLandings: landings != null && night ? landings : null,
      };
      return {
        maneuvers: [...maneuvers].map(([code, evidence]) => ({ code, evidence })),
        observations: [...observations.values()],
        strengths: [...strengths].map(([code, evidence]) => ({ code, evidence })),
        entry,
      };
    },
  };
}

// ── normalization (applies to every extractor) ──────────────────────────────
const cap = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const capList = (a, n, len) => (Array.isArray(a) ? a : []).map((x) => cap(x, len)).filter(Boolean).slice(0, n);

export function normalizeDraft(raw, { extractorId = 'unknown', transcript = '' } = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const byCode = new Map();
  for (const m of Array.isArray(r.maneuvers) ? r.maneuvers : []) {
    if (!m || !isDebriefTask(m.code)) continue;
    const prev = byCode.get(m.code) || [];
    byCode.set(m.code, [...new Set([...prev, ...capList(m.evidence, 4, 80)])].slice(0, 4));
  }
  const observations = [];
  const seen = new Set();
  for (const o of Array.isArray(r.observations) ? r.observations : []) {
    if (!o || !isDebriefTask(o.code) || !isObservational(o.text)) continue;
    const text = cap(o.text, 160);
    const key = `${o.code}|${text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const std = isDebriefSkill(o.standard) && String(o.standard).startsWith(o.code + '.') ? o.standard : null;
    if (!byCode.has(o.code)) byCode.set(o.code, []);
    observations.push({ id: cap(o.id || 'obs', 40), code: o.code, title: DEBRIEF_ACS_TASKS[o.code], text,
      standard: std ? { id: std, text: DEBRIEF_ACS_SKILLS[std] } : null, evidence: capList(o.evidence, 3, 80) });
  }
  const maneuvers = [...byCode].sort((a, b) => taskOrder(a[0]) - taskOrder(b[0]))
    .map(([code, evidence]) => ({ code, title: DEBRIEF_ACS_TASKS[code], evidence }));
  const strengths = (Array.isArray(r.strengths) ? r.strengths : [])
    .filter((s) => s && isDebriefTask(s.code) && byCode.has(s.code) && !observations.some((o) => o.code === s.code))
    .sort((a, b) => taskOrder(a.code) - taskOrder(b.code))
    .map((s) => ({ code: s.code, title: DEBRIEF_ACS_TASKS[s.code], evidence: capList(s.evidence, 2, 80) }));
  const e = r.entry && typeof r.entry === 'object' ? r.entry : {};
  const icao = (v) => (/^[A-Z0-9]{3,4}$/.test(String(v || '').toUpperCase()) ? String(v).toUpperCase() : '');
  const num = (v, max) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 || Number(v) > max ? null : Math.round(Number(v) * 10) / 10);
  const entry = {
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')) ? e.date : '',
    totalTime: num(e.totalTime, 24),
    from: icao(e.from), to: icao(e.to) || icao(e.from),
    solo: e.solo === true,
    dayLandings: num(e.dayLandings, 100), nightLandings: num(e.nightLandings, 100),
  };
  const draft = { extractor: cap(extractorId, 40), transcript: cap(transcript, MAX_TRANSCRIPT), maneuvers, observations, strengths, entry, unsigned: true };
  draft.remarks = buildRemarks(draft);
  return draft;
}

/** Deterministic logbook remarks from a (normalized, possibly student-edited) draft. ≤ REMARKS_MAX chars. */
export function buildRemarks(draft) {
  const label = (c) => SHORT_LABELS[c] || DEBRIEF_ACS_TASKS[c] || c;
  const lc = (t) => t.replace(/^./, (ch) => ch.toLowerCase());
  const man = (draft.maneuvers || []).map((m) => label(m.code));
  const good = (draft.strengths || []).map((s) => lc(label(s.code)));
  const work = (draft.observations || []).map((o) => lc(o.text.replace(/\.$/, '')));
  const codes = (draft.maneuvers || []).map((m) => m.code.replace(/^PA\./, ''));
  const parts = [];
  if (man.length) parts.push(`Flew: ${man.join(', ')}.`);
  if (good.length) parts.push(`Went well: ${good.join(', ')}.`);
  if (work.length) parts.push(`Work on next time: ${work.join('; ')}.`);
  if (codes.length) parts.push(`ACS ${codes.join(', ')}.`);
  if (!parts.length) parts.push('Post-flight debrief.');
  let out = parts.join(' ');
  if (out.length > REMARKS_MAX) out = out.slice(0, REMARKS_MAX - 1).replace(/\s+\S*$/, '') + '…';
  return out;
}

/** Run an extractor (default: rules) and normalize. */
export function extractDebrief(transcript, { extractor = createRuleExtractor(), today = '', homeAirport = '' } = {}) {
  const text = String(transcript ?? '').slice(0, MAX_TRANSCRIPT);
  const raw = extractor.extract(text, { today, homeAirport });
  return normalizeDraft(raw, { extractorId: extractor.id, transcript: text });
}

/**
 * The POST body for /api/cockpit/entries once the student has reviewed the draft.
 * `confirmed` must come from the student's explicit confirm action; the server rejects a debrief entry without it.
 * The transcript is NOT included: it stays on the device.
 */
export function toEntryPayload(draft, { confirmed = false, aircraftId = '' } = {}) {
  const e = draft.entry || {};
  const body = {
    date: e.date, totalTime: e.totalTime, from: e.from || '', to: e.to || e.from || '', remarks: cap(draft.remarks, REMARKS_MAX),
    source: 'debrief', confirmed: confirmed === true,
    debrief: {
      extractor: draft.extractor,
      acsTasks: (draft.maneuvers || []).map((m) => m.code),
      observations: (draft.observations || []).map((o) => ({ code: o.code, text: o.text, standard: o.standard?.id || null })),
      strengths: (draft.strengths || []).map((s) => s.code),
    },
  };
  if (aircraftId) body.aircraftId = cap(aircraftId, 40);
  if (e.solo) { body.solo = e.totalTime; body.dual = 0; }
  if (e.dayLandings != null) body.dayLandings = e.dayLandings;
  if (e.nightLandings != null) body.nightLandings = e.nightLandings;
  return body;
}
