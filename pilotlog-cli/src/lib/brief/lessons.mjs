/**
 * Pre-Lesson Brief — lesson → Private Pilot ACS mapping.
 *
 * Source: FAA-S-ACS-6C, Private Pilot for Airplane Category ACS (November 2023, effective May 31, 2024;
 * the current version per faa.gov/training_testing/testing/acs and 14 CFR part 61 appendix A, checked 2026-11-30).
 * Task titles and every standard below are quoted verbatim from the Skills sections of that document.
 * test/fixtures/acs6c-skills-excerpt.tsv holds the same lines extracted from the FAA PDF; the tests
 * fail if any code or text here drifts from it. Do not paraphrase or add tolerances by hand.
 * ASEL only. Which standards to show is a selection, not the full task: read the ACS for the rest.
 */
export const ACS_DOC = 'FAA-S-ACS-6C';
export const ACS_URL = 'https://www.faa.gov/training_testing/testing/acs/private_airplane_acs_6.pdf';

/** Task code → verbatim ACS-6C task title (ASEL designations dropped). */
export const ACS_TASKS = {
  'PA.I.D': 'Cross-Country Flight Planning',
  'PA.III.A': 'Communications, Light Signals, and Runway Lighting Systems',
  'PA.III.B': 'Traffic Patterns',
  'PA.IV.A': 'Normal Takeoff and Climb',
  'PA.IV.B': 'Normal Approach and Landing',
  'PA.IV.C': 'Soft-Field Takeoff and Climb',
  'PA.IV.D': 'Soft-Field Approach and Landing',
  'PA.IV.E': 'Short-Field Takeoff and Maximum Performance Climb',
  'PA.IV.F': 'Short-Field Approach and Landing',
  'PA.IV.M': 'Forward Slip to a Landing',
  'PA.IV.N': 'Go-Around/Rejected Landing',
  'PA.V.A': 'Steep Turns',
  'PA.V.B': 'Ground Reference Maneuvers',
  'PA.VI.A': 'Pilotage and Dead Reckoning',
  'PA.VI.C': 'Diversion',
  'PA.VII.A': 'Maneuvering During Slow Flight',
  'PA.VII.B': 'Power-Off Stalls',
  'PA.VII.C': 'Power-On Stalls',
  'PA.VII.D': 'Spin Awareness',
  'PA.VIII.A': 'Straight-and-Level Flight',
  'PA.VIII.D': 'Turns to Headings',
  'PA.VIII.E': 'Recovery from Unusual Flight Attitudes',
  'PA.IX.A': 'Emergency Descent',
  'PA.IX.B': 'Emergency Approach and Landing (Simulated)',
  'PA.XI.A': 'Night Operations',
};

/** Skill element code → verbatim ACS-6C text. */
export const ACS_SKILLS = {
  'PA.I.D.S1': 'Prepare, present, and explain a cross-country flight plan assigned by the evaluator, including a risk analysis based on real-time weather, to the first fuel stop.',
  'PA.I.D.S3': 'Create a navigation plan and simulate filing a VFR flight plan.',
  'PA.I.D.S4': 'Recalculate fuel reserves based on a scenario provided by the evaluator.',
  'PA.III.A.S2': 'Transmit using standard phraseology and procedures as specified in the Aeronautical Information Manual (AIM) and Pilot/Controller Glossary.',
  'PA.III.B.S2': 'Comply with recommended traffic pattern procedures.',
  'PA.III.B.S3': 'Correct for wind drift to maintain the proper ground track.',
  'PA.III.B.S5': 'Maintain traffic pattern altitude, ±100 feet, and the appropriate airspeed, ±10 knots.',
  'PA.III.B.S6': 'Maintain situational awareness and proper spacing from other aircraft in the traffic pattern.',
  'PA.IV.A.S5': 'Position the flight controls for the existing wind, if applicable.',
  'PA.IV.A.S11': 'Establish a pitch attitude to maintain the manufacturer’s recommended speed or VY, +10/-5 knots.',
  'PA.IV.A.S13': 'Maintain VY +10/-5 knots to a safe maneuvering altitude.',
  'PA.IV.A.S14': 'Maintain directional control and proper wind-drift correction throughout takeoff and climb.',
  'PA.IV.B.S7': 'Maintain manufacturer’s published approach airspeed or in its absence not more than 1.3 times the stalling speed or the minimum steady flight speed in the landing configuration (VSO), +10/-5 knots with gust factor applied.',
  'PA.IV.B.S8': 'Maintain directional control and appropriate crosswind correction throughout the approach and landing.',
  'PA.IV.B.S10': 'Touch down at a proper pitch attitude, within 400 feet beyond or on the specified point, with no side drift, and with the airplane’s longitudinal axis aligned with and over the runway center/landing path.',
  'PA.IV.C.S9': 'Lift off at the lowest possible airspeed and remain in ground effect while accelerating to VX or VY, as appropriate.',
  'PA.IV.C.S10': 'Establish a pitch attitude for VX or VY, as appropriate, and maintain selected airspeed +10/-5 knots during the climb.',
  'PA.IV.D.S10': 'Touch down at a proper pitch attitude with minimum sink rate, no side drift, and with the airplane’s longitudinal axis aligned with the center of the runway.',
  'PA.IV.E.S9': 'Rotate and lift off at the recommended airspeed and accelerate to the recommended obstacle clearance airspeed or VX, +10/-5 knots.',
  'PA.IV.E.S10': 'Establish a pitch attitude to maintain the recommended obstacle clearance airspeed or VX, +10/-5 knots until the obstacle is cleared or until the airplane is 50 feet above the surface.',
  'PA.IV.F.S7': 'Maintain manufacturer’s published approach airspeed or in its absence not more than 1.3 VSO, +10/-5 knots with gust factor applied.',
  'PA.IV.F.S10': 'Touch down at a proper pitch attitude within 200 feet beyond or on the specified point, threshold markings, or runway numbers, with no side drift, minimum float, and with the airplane\'s longitudinal axis aligned with and over the runway centerline.',
  'PA.IV.M.S7': 'As necessary, correlate crosswind with direction of forward slip and transition to side slip before touchdown.',
  'PA.IV.M.S8': 'Touch down at a proper pitch attitude, within 400 feet beyond or on the specified point, with no side drift, and with the airplane’s longitudinal axis aligned with and over the runway center/landing path.',
  'PA.IV.N.S3': 'Make a timely decision to discontinue the approach to landing.',
  'PA.IV.N.S4': 'Apply takeoff power immediately and transition to climb pitch attitude for VX or VY as appropriate +10/-5 knots.',
  'PA.IV.N.S7': 'Maintain VY +10/-5 knots to a safe maneuvering altitude.',
  'PA.V.A.S2': 'Establish the manufacturer\'s recommended airspeed; or if one is not available, an airspeed not to exceed the maneuvering speed (VA).',
  'PA.V.A.S3': 'Roll into a coordinated 360° steep turn with approximately a 45° bank.',
  'PA.V.A.S5': 'Maintain the entry altitude ±100 feet, airspeed ±10 knots, bank ±5°, and roll out on the entry heading ±10°.',
  'PA.V.B.S4': 'Apply adequate wind-drift correction during straight and turning flight to maintain a constant ground track around a rectangular reference area, or to maintain a constant radius turn on each side of a selected reference line or point.',
  'PA.V.B.S7': 'Maintain altitude ±100 feet; maintain airspeed ±10 knots.',
  'PA.VI.A.S5': 'Verify position within three nautical miles of the flight-planned route.',
  'PA.VI.A.S6': 'Arrive at the en route checkpoints within five minutes of the initial or revised estimated time of arrival (ETA) and provide a destination estimate.',
  'PA.VI.A.S7': 'Maintain the selected altitude, ±200 feet and heading, ±15°.',
  'PA.VI.C.S2': 'Make a reasonable estimate of heading, groundspeed, arrival time, and fuel required to the “divert to” destination.',
  'PA.VI.C.S3': 'Maintain the selected altitude, ±200 feet and heading, ±15°.',
  'PA.VII.A.S2': 'Select an entry altitude that allows the Task to be completed no lower than 1,500 feet above ground level (AGL) (ASEL, ASES) or 3,000 feet AGL (AMEL, AMES).',
  'PA.VII.A.S5': 'Maintain the specified altitude, ±100 feet; specified heading, ±10°; airspeed, +10/-0 knots; and specified angle of bank, ±10°.',
  'PA.VII.B.S2': 'Select an entry altitude that allows the Task to be completed no lower than 1,500 feet above ground level (AGL) (ASEL, ASES) or 3,000 feet AGL (AMEL, AMES).',
  'PA.VII.B.S6': 'Maintain a specified heading ±10° if in straight flight; maintain a specified angle of bank not to exceed 20°, ±10° if in turning flight, while inducing the stall.',
  'PA.VII.B.S7': 'Acknowledge cues of the impending stall and then recover promptly after a full stall occurs.',
  'PA.VII.C.S4': 'Set power (as assigned by the evaluator) to no less than 65 percent power.',
  'PA.VII.C.S6': 'Maintain a specified heading, ±10° if in straight flight; maintain a specified angle of bank not to exceed 20°, ±10° if in turning flight, while inducing the stall.',
  'PA.VII.C.S7': 'Acknowledge cues of the impending stall and then recover promptly after a full stall occurs.',
  'PA.VIII.A.S2': 'Maintain altitude ±200 feet, heading ±20°, and airspeed ±10 knots.',
  'PA.VIII.D.S1': 'Turn to headings, maintain altitude ±200 feet, maintain a standard rate turn, roll out on the assigned heading ±10°, and maintain airspeed ±10 knots.',
  'PA.VIII.E.S1': 'Use proper instrument cross-check and interpretation to identify an unusual attitude (including both nose-high and nose-low) in flight, and apply the appropriate flight control, power input, and aircraft configuration in the correct sequence, to return to a stabilized level flight attitude.',
  'PA.IX.A.S4': 'Use bank angle between 30° and 45° to maintain positive load factors during the descent.',
  'PA.IX.A.S5': 'Maintain appropriate airspeed +0/-10 knots, and level off at a specified altitude ±100 feet.',
  'PA.IX.B.S1': 'Establish and maintain the recommended best glide airspeed, ±10 knots.',
  'PA.IX.B.S3': 'Select a suitable landing area considering altitude, wind, terrain, obstructions, and available glide distance.',
};

/** Tasks with no Skills section in ACS-6C (knowledge and risk management only): verbatim objective. */
export const ACS_OBJECTIVES = {
  'PA.VII.D': 'To determine the applicant exhibits satisfactory knowledge of the causes and procedures for recovery from unintentional spins and understands the risk associated with unintentional spins.',
  'PA.XI.A': 'To determine the applicant exhibits satisfactory knowledge and risk management associated with night operations.',
};

const T = (code, skills = []) => ({ code, skills });

/** Lesson presets. `tasks` = [task code, [skill element suffixes to show]]. */
export const LESSONS = [
  { id: 'pattern', label: 'Pattern work', aliases: ['pattern', 'touch and go', 'touch-and-go', 'touch & go', 't&g', 'circuit', 'landings practice'],
    tasks: [T('PA.III.B', ['S2', 'S3', 'S5', 'S6']), T('PA.IV.A', ['S11', 'S13']), T('PA.IV.B', ['S7', 'S10']), T('PA.IV.N', ['S3', 'S7'])] },
  { id: 'landings', label: 'Crosswind landings', aliases: ['crosswind', 'x-wind', 'xwind', 'landing', 'slip'],
    tasks: [T('PA.IV.A', ['S5', 'S14']), T('PA.IV.B', ['S7', 'S8', 'S10']), T('PA.IV.M', ['S7', 'S8'])] },
  { id: 'short-soft', label: 'Short & soft field', aliases: ['short field', 'short-field', 'soft field', 'soft-field', 'short/soft', 'performance takeoff'],
    tasks: [T('PA.IV.E', ['S9', 'S10']), T('PA.IV.F', ['S7', 'S10']), T('PA.IV.C', ['S9', 'S10']), T('PA.IV.D', ['S10'])] },
  { id: 'stalls', label: 'Stalls', aliases: ['stall', 'power-off', 'power off', 'power-on', 'power on', 'spin'],
    tasks: [T('PA.VII.B', ['S2', 'S6', 'S7']), T('PA.VII.C', ['S4', 'S6', 'S7']), T('PA.VII.D')] },
  { id: 'slow-flight', label: 'Slow flight', aliases: ['slow flight', 'slow-flight', 'mct', 'minimum controllable'],
    tasks: [T('PA.VII.A', ['S2', 'S5'])] },
  { id: 'steep-turns', label: 'Steep turns', aliases: ['steep turn', 'steep-turn', '45° bank', '45 degree'],
    tasks: [T('PA.V.A', ['S2', 'S3', 'S5'])] },
  { id: 'ground-ref', label: 'Ground reference', aliases: ['ground reference', 'ground ref', 'turns around a point', 's-turn', 's turn', 'rectangular course'],
    tasks: [T('PA.V.B', ['S4', 'S7'])] },
  { id: 'xc-prep', label: 'XC prep', aliases: ['xc', 'cross country', 'cross-country', 'navigation', 'pilotage', 'dead reckoning', 'diversion', 'divert', 'flight plan'],
    tasks: [T('PA.I.D', ['S1', 'S3', 'S4']), T('PA.VI.A', ['S5', 'S6', 'S7']), T('PA.VI.C', ['S2', 'S3'])] },
  { id: 'emergency', label: 'Emergencies', aliases: ['emergency', 'engine failure', 'engine out', 'engine-out', 'forced landing', 'power-off 180', 'glide', 'emergency descent'],
    tasks: [T('PA.IX.A', ['S4', 'S5']), T('PA.IX.B', ['S1', 'S3'])] },
  { id: 'hood', label: 'Hood work', aliases: ['hood', 'foggles', 'instrument', 'unusual attitude', 'basic attitude', 'simulated instrument'],
    tasks: [T('PA.VIII.A', ['S2']), T('PA.VIII.D', ['S1']), T('PA.VIII.E', ['S1'])] },
  { id: 'night', label: 'Night', aliases: ['night'],
    tasks: [T('PA.XI.A')] },
  { id: 'radio', label: 'Radio / towered ops', aliases: ['radio', 'atc', 'tower', 'class d', 'class c', 'class b'],
    tasks: [T('PA.III.A', ['S2']), T('PA.III.B', ['S2', 'S6'])] },
];
const BY_ID = new Map(LESSONS.map((l) => [l.id, l]));

function expandTask({ code, skills }) {
  const title = ACS_TASKS[code];
  if (!title) throw new Error(`unknown ACS task ${code}`);
  const standards = skills.map((s) => {
    const id = `${code}.${s}`;
    const text = ACS_SKILLS[id];
    if (!text) throw new Error(`unknown ACS element ${id}`);
    return { id, text };
  });
  return { code, title, standards, knowledgeOnly: !skills.length, objective: skills.length ? null : ACS_OBJECTIVES[code] || null };
}

/**
 * Free text or preset id → { input, matched: [{id,label}], tasks: [...] } (tasks de-duplicated, standards merged).
 * Matching is keyword-based; nothing is invented when nothing matches (tasks = []).
 */
export function matchLesson(input) {
  const raw = String(input ?? '').slice(0, 80).trim();
  const q = raw.toLowerCase();
  let hits = [];
  if (BY_ID.has(q)) hits = [BY_ID.get(q)];
  else if (q) {
    const padded = ` ${q.replace(/[^a-z0-9&°/\- ]+/g, ' ')} `;
    hits = LESSONS.filter((l) => l.aliases.some((a) => {
      if (a.length <= 3) return new RegExp(`(^|[^a-z])${a.replace(/[&]/g, '\\&')}([^a-z]|$)`).test(padded);
      return padded.includes(a);
    }));
    // "landing" alone should not pull crosswind when the text is clearly short/soft-field.
    if (hits.some((h) => h.id === 'short-soft')) hits = hits.filter((h) => h.id !== 'landings' || /cross|x-?wind|slip/.test(q));
  }
  const tasks = new Map();
  for (const l of hits) {
    for (const t of l.tasks) {
      const prev = tasks.get(t.code);
      tasks.set(t.code, prev ? { code: t.code, skills: [...new Set([...prev.skills, ...t.skills])] } : { ...t, skills: [...t.skills] });
    }
  }
  const order = (code) => Object.keys(ACS_TASKS).indexOf(code);
  return {
    input: raw,
    matched: hits.map((l) => ({ id: l.id, label: l.label })),
    tasks: [...tasks.values()]
      .map((t) => ({ ...t, skills: t.skills.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))) }))
      .sort((a, b) => order(a.code) - order(b.code))
      .map(expandTask),
  };
}
