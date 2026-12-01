/**
 * Pattern Work — the slice of the Private Pilot ACS the debrief card cites.
 *
 * Source: FAA-S-ACS-6C, Private Pilot for Airplane Category ACS (November 2023, effective May 31, 2024),
 * https://www.faa.gov/training_testing/testing/acs/private_airplane_acs_6.pdf. Titles and skill standards are
 * quoted verbatim; test/pattern-work.test.mjs compares every entry with test/fixtures/acs6c-pattern-excerpt.tsv
 * (rows extracted from the FAA PDF). Do not paraphrase.
 */
export const ACS_DOC = "FAA-S-ACS-6C";
export const ACS_URL = "https://www.faa.gov/training_testing/testing/acs/private_airplane_acs_6.pdf";

export const PATTERN_ACS_TASKS = Object.freeze({
  "PA.III.A": "Communications, Light Signals, and Runway Lighting Systems",
  "PA.III.B": "Traffic Patterns",
  "PA.IV.A": "Normal Takeoff and Climb",
  "PA.IV.B": "Normal Approach and Landing",
  "PA.IV.N": "Go-Around/Rejected Landing",
  "PA.VII.A": "Maneuvering During Slow Flight",
});

export const PATTERN_ACS_SKILLS = Object.freeze({
  "PA.III.A.S2": "Transmit using standard phraseology and procedures as specified in the Aeronautical Information Manual (AIM) and Pilot/Controller Glossary.",
  "PA.III.A.S3": "Acknowledge radio communications and comply with ATC instructions or as directed by the evaluator.",
  "PA.III.B.S2": "Comply with recommended traffic pattern procedures.",
  "PA.III.B.S3": "Correct for wind drift to maintain the proper ground track.",
  "PA.III.B.S5": "Maintain traffic pattern altitude, ±100 feet, and the appropriate airspeed, ±10 knots.",
  "PA.III.B.S6": "Maintain situational awareness and proper spacing from other aircraft in the traffic pattern.",
  "PA.IV.A.S11": "Establish a pitch attitude to maintain the manufacturer’s recommended speed or VY, +10/-5 knots.",
  "PA.IV.A.S14": "Maintain directional control and proper wind-drift correction throughout takeoff and climb.",
  "PA.IV.B.S6": "Establish the recommended approach and landing configuration, airspeed, and trim, and adjust pitch attitude and power as required to maintain a stabilized approach.",
  "PA.IV.B.S7": "Maintain manufacturer’s published approach airspeed or in its absence not more than 1.3 times the stalling speed or the minimum steady flight speed in the landing configuration (VSO), +10/-5 knots with gust factor applied.",
  "PA.IV.B.S8": "Maintain directional control and appropriate crosswind correction throughout the approach and landing.",
  "PA.IV.B.S10": "Touch down at a proper pitch attitude, within 400 feet beyond or on the specified point, with no side drift, and with the airplane’s longitudinal axis aligned with and over the runway center/landing path.",
  "PA.IV.N.S3": "Make a timely decision to discontinue the approach to landing.",
  "PA.VII.A.S4": "Accomplish coordinated straight-and-level flight, turns, climbs, and descents with the aircraft configured as specified by the evaluator without a stall warning (e.g., aircraft buffet, stall horn, etc.).",
});

/** Task code for a skill element code: "PA.IV.B.S10" → "PA.IV.B". */
export const taskOf = (code) => String(code).split(".").slice(0, 3).join(".");
