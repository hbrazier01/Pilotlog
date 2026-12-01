/**
 * Post-Flight Debrief: the slice of the Private Pilot ACS the debrief extractor can tag.
 *
 * Source: FAA-S-ACS-6C, Private Pilot for Airplane Category ACS (November 2023, effective May 31, 2024),
 * https://www.faa.gov/training_testing/testing/acs/private_airplane_acs_6.pdf (ASEL tasks only).
 * Titles (ASEL/AMEL designations dropped) and skill standards are quoted verbatim. The test
 * test/postflight-debrief.test.mjs compares every entry with test/fixtures/acs6c-debrief-excerpt.tsv,
 * which scripts/debrief-acs-excerpt.mjs extracts from the FAA PDF. Do not paraphrase.
 *
 * Pure ES module with no Node or DOM imports: the browser (public/js/debrief/debrief.js) and the server
 * (entry sanitizer) both load it.
 */
export const ACS_DOC = 'FAA-S-ACS-6C';
export const ACS_URL = 'https://www.faa.gov/training_testing/testing/acs/private_airplane_acs_6.pdf';

/** Task code → verbatim ACS-6C task title, in ACS order. */
export const DEBRIEF_ACS_TASKS = Object.freeze({
  "PA.II.D": "Taxiing",
  "PA.II.F": "Before Takeoff Check",
  "PA.III.A": "Communications, Light Signals, and Runway Lighting Systems",
  "PA.III.B": "Traffic Patterns",
  "PA.IV.A": "Normal Takeoff and Climb",
  "PA.IV.B": "Normal Approach and Landing",
  "PA.IV.C": "Soft-Field Takeoff and Climb",
  "PA.IV.D": "Soft-Field Approach and Landing",
  "PA.IV.E": "Short-Field Takeoff and Maximum Performance Climb",
  "PA.IV.F": "Short-Field Approach and Landing",
  "PA.IV.M": "Forward Slip to a Landing",
  "PA.IV.N": "Go-Around/Rejected Landing",
  "PA.V.A": "Steep Turns",
  "PA.V.B": "Ground Reference Maneuvers",
  "PA.VI.A": "Pilotage and Dead Reckoning",
  "PA.VI.C": "Diversion",
  "PA.VII.A": "Maneuvering During Slow Flight",
  "PA.VII.B": "Power-Off Stalls",
  "PA.VII.C": "Power-On Stalls",
  "PA.VIII.A": "Straight-and-Level Flight",
  "PA.VIII.E": "Recovery from Unusual Flight Attitudes",
  "PA.IX.A": "Emergency Descent",
  "PA.IX.B": "Emergency Approach and Landing (Simulated)",
  "PA.XI.A": "Night Operations",
  "PA.XII.A": "After Landing, Parking, and Securing",
});

/** Skill element code → verbatim ACS-6C text. */
export const DEBRIEF_ACS_SKILLS = Object.freeze({
  "PA.II.D.S6": "Maintain positive control of the airplane during ground operations by controlling direction and speed without excessive use of brakes.",
  "PA.II.D.S8": "Position the airplane properly relative to hold lines.",
  "PA.II.F.S2": "Complete the appropriate checklist(s).",
  "PA.III.A.S2": "Transmit using standard phraseology and procedures as specified in the Aeronautical Information Manual (AIM) and Pilot/Controller Glossary.",
  "PA.III.A.S3": "Acknowledge radio communications and comply with ATC instructions or as directed by the evaluator.",
  "PA.III.B.S2": "Comply with recommended traffic pattern procedures.",
  "PA.III.B.S3": "Correct for wind drift to maintain the proper ground track.",
  "PA.III.B.S5": "Maintain traffic pattern altitude, ±100 feet, and the appropriate airspeed, ±10 knots.",
  "PA.III.B.S6": "Maintain situational awareness and proper spacing from other aircraft in the traffic pattern.",
  "PA.IV.A.S11": "Establish a pitch attitude to maintain the manufacturer’s recommended speed or VY, +10/-5 knots.",
  "PA.IV.A.S14": "Maintain directional control and proper wind-drift correction throughout takeoff and climb.",
  "PA.IV.B.S1": "Complete the appropriate checklist(s).",
  "PA.IV.B.S6": "Establish the recommended approach and landing configuration, airspeed, and trim, and adjust pitch attitude and power as required to maintain a stabilized approach.",
  "PA.IV.B.S7": "Maintain manufacturer’s published approach airspeed or in its absence not more than 1.3 times the stalling speed or the minimum steady flight speed in the landing configuration (VSO), +10/-5 knots with gust factor applied.",
  "PA.IV.B.S8": "Maintain directional control and appropriate crosswind correction throughout the approach and landing.",
  "PA.IV.B.S9": "Make smooth, timely, and correct control application during round out and touchdown.",
  "PA.IV.B.S10": "Touch down at a proper pitch attitude, within 400 feet beyond or on the specified point, with no side drift, and with the airplane’s longitudinal axis aligned with and over the runway center/landing path.",
  "PA.IV.D.S9": "Make smooth, timely, and correct control inputs during the round out and touchdown, and, for tricycle gear airplanes, keep the nose wheel off the surface until loss of elevator effectiveness.",
  "PA.IV.D.S10": "Touch down at a proper pitch attitude with minimum sink rate, no side drift, and with the airplane’s longitudinal axis aligned with the center of the runway.",
  "PA.IV.F.S7": "Maintain manufacturer’s published approach airspeed or in its absence not more than 1.3 VSO, +10/-5 knots with gust factor applied.",
  "PA.IV.F.S10": "Touch down at a proper pitch attitude within 200 feet beyond or on the specified point, threshold markings, or runway numbers, with no side drift, minimum float, and with the airplane's longitudinal axis aligned with and over the runway centerline.",
  "PA.IV.M.S7": "As necessary, correlate crosswind with direction of forward slip and transition to side slip before touchdown.",
  "PA.IV.N.S3": "Make a timely decision to discontinue the approach to landing.",
  "PA.V.A.S3": "Roll into a coordinated 360° steep turn with approximately a 45° bank.",
  "PA.V.A.S5": "Maintain the entry altitude ±100 feet, airspeed ±10 knots, bank ±5°, and roll out on the entry heading ±10°.",
  "PA.V.B.S4": "Apply adequate wind-drift correction during straight and turning flight to maintain a constant ground track around a rectangular reference area, or to maintain a constant radius turn on each side of a selected reference line or point.",
  "PA.V.B.S7": "Maintain altitude ±100 feet; maintain airspeed ±10 knots.",
  "PA.VI.A.S7": "Maintain the selected altitude, ±200 feet and heading, ±15°.",
  "PA.VII.A.S4": "Accomplish coordinated straight-and-level flight, turns, climbs, and descents with the aircraft configured as specified by the evaluator without a stall warning (e.g., aircraft buffet, stall horn, etc.).",
  "PA.VII.A.S5": "Maintain the specified altitude, ±100 feet; specified heading, ±10°; airspeed, +10/-0 knots; and specified angle of bank, ±10°.",
  "PA.VII.B.S6": "Maintain a specified heading ±10° if in straight flight; maintain a specified angle of bank not to exceed 20°, ±10° if in turning flight, while inducing the stall.",
  "PA.VII.B.S7": "Acknowledge cues of the impending stall and then recover promptly after a full stall occurs.",
  "PA.VII.B.S8": "Execute a stall recovery in accordance with procedures set forth in the Pilot's Operating Handbook (POH) or Airplane Flight Manual (AFM).",
  "PA.VII.C.S6": "Maintain a specified heading, ±10° if in straight flight; maintain a specified angle of bank not to exceed 20°, ±10° if in turning flight, while inducing the stall.",
  "PA.VII.C.S7": "Acknowledge cues of the impending stall and then recover promptly after a full stall occurs.",
  "PA.VII.C.S8": "Execute a stall recovery in accordance with procedures set forth in the Pilot's Operating Handbook (POH)/Flight Manual (FM).",
  "PA.VIII.A.S1": "Maintain straight-and-level flight using proper instrument cross-check and interpretation, and coordinated control application.",
  "PA.VIII.A.S2": "Maintain altitude ±200 feet, heading ±20°, and airspeed ±10 knots.",
  "PA.VIII.E.S1": "Use proper instrument cross-check and interpretation to identify an unusual attitude (including both nose-high and nose-low) in flight, and apply the appropriate flight control, power input, and aircraft configuration in the correct sequence, to return to a stabilized level flight attitude.",
  "PA.IX.A.S5": "Maintain appropriate airspeed +0/-10 knots, and level off at a specified altitude ±100 feet.",
  "PA.IX.B.S1": "Establish and maintain the recommended best glide airspeed, ±10 knots.",
  "PA.IX.B.S3": "Select a suitable landing area considering altitude, wind, terrain, obstructions, and available glide distance.",
  "PA.IX.B.S4": "Plan and follow a flightpath to the selected landing area considering altitude, wind, terrain, and obstructions.",
  "PA.XII.A.S4": "Conduct a postflight inspection and document discrepancies and servicing requirements, if any.",
});

export const isDebriefTask = (code) => Object.prototype.hasOwnProperty.call(DEBRIEF_ACS_TASKS, code);
export const isDebriefSkill = (code) => Object.prototype.hasOwnProperty.call(DEBRIEF_ACS_SKILLS, code);
export const taskOrder = (code) => Object.keys(DEBRIEF_ACS_TASKS).indexOf(code);

/** Short plain-English labels for chips and logbook remarks (PilotLog wording, not ACS text). */
export const SHORT_LABELS = Object.freeze({
  'PA.II.D': 'Taxi', 'PA.II.F': 'Run-up', 'PA.III.A': 'Radio calls', 'PA.III.B': 'Pattern',
  'PA.IV.A': 'Takeoff & climb', 'PA.IV.B': 'Landings', 'PA.IV.C': 'Soft-field takeoff', 'PA.IV.D': 'Soft-field landing',
  'PA.IV.E': 'Short-field takeoff', 'PA.IV.F': 'Short-field landing', 'PA.IV.M': 'Forward slip', 'PA.IV.N': 'Go-around',
  'PA.V.A': 'Steep turns', 'PA.V.B': 'Ground reference', 'PA.VI.A': 'Pilotage', 'PA.VI.C': 'Diversion',
  'PA.VII.A': 'Slow flight', 'PA.VII.B': 'Power-off stalls', 'PA.VII.C': 'Power-on stalls',
  'PA.VIII.A': 'Hood work', 'PA.VIII.E': 'Unusual attitudes', 'PA.IX.A': 'Emergency descent',
  'PA.IX.B': 'Simulated engine failure', 'PA.XI.A': 'Night', 'PA.XII.A': 'Postflight & securing',
});
