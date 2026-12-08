/**
 * directory.mjs — Find-a-CFI preview directory. MOCK DATA ONLY: every instructor is fictional ("Demo Instructor A"…),
 * with no real people, tail numbers, schools, clubs or employers. Airports are public ICAO identifiers used only as
 * locations. Ratings, aircraft, rates and availability are sample values and are not verified by anyone.
 */
export const DIRECTORY_NOTE = 'Fictional preview instructors. Ratings and rates are sample values, not verified.';

const CFIS = [
  {
    id: 'demo-a', name: 'Demo Instructor A', initials: 'A', ratings: ['CFI', 'CFII'],
    homeAirport: 'KAPA', airports: ['KCFO'], aircraft: ['C172', 'PA-28'], rate: 70,
    focus: ['ppl', 'instrument', 'checkride-prep'],
    windows: ['tue-eve', 'thu-eve', 'sat-am', 'sat-pm', 'sun-am'],
    blurb: 'Structured lesson plans with a written brief and debrief every flight. Happy to pick up a student mid-syllabus.',
    style: ['Scenario-based training', 'Chair-flying homework', 'Mock oral before stage checks'],
  },
  {
    id: 'demo-b', name: 'Demo Instructor B', initials: 'B', ratings: ['CFI'],
    homeAirport: 'KAPA', airports: [], aircraft: ['DA40', 'C172'], rate: 65,
    focus: ['ppl', 'flight-review'],
    windows: ['mon-am', 'wed-am', 'fri-am', 'sat-am'],
    blurb: 'Weekday-morning instructor for primary students and rusty pilots getting back in the air.',
    style: ['Patient pattern work', 'Glass-cockpit transitions', 'Flight reviews'],
  },
  {
    id: 'demo-c', name: 'Demo Instructor C', initials: 'C', ratings: ['CFI', 'CFII', 'MEI'],
    homeAirport: 'KBJC', airports: ['KAPA'], aircraft: ['PA-28', 'PA-44'], rate: 85,
    focus: ['instrument', 'multi', 'checkride-prep'],
    windows: ['mon-eve', 'wed-eve', 'sat-pm', 'sun-pm'],
    blurb: 'Instrument and multi-engine focus. Expects students to arrive with approaches briefed.',
    style: ['Approach briefing drills', 'Single-engine work in the twin', 'Checkride-standard debriefs'],
  },
  {
    id: 'demo-d', name: 'Demo Instructor D', initials: 'D', ratings: ['CFI'],
    homeAirport: 'KCFO', airports: ['KAPA'], aircraft: ['C152', 'C172'], rate: 58,
    focus: ['ppl', 'flight-review'],
    windows: ['tue-am', 'wed-am', 'thu-am', 'fri-pm'],
    blurb: 'Budget-minded primary training in trainer-class aircraft on weekday mornings.',
    style: ['Stick-and-rudder basics', 'Efficient ground lessons', 'Clear progress notes'],
  },
  {
    id: 'demo-e', name: 'Demo Instructor E', initials: 'E', ratings: ['CFI', 'CFII'],
    homeAirport: 'KFNL', airports: [], aircraft: ['SR20', 'DA40'], rate: 90,
    focus: ['instrument', 'flight-review', 'checkride-prep'],
    windows: ['fri-eve', 'sat-am', 'sat-pm', 'sun-am', 'sun-pm'],
    blurb: 'Technically advanced aircraft, weekend instrument blocks and checkride polish.',
    style: ['Automation management', 'Weekend intensives', 'Mock checkrides'],
  },
  {
    id: 'demo-f', name: 'Demo Instructor F', initials: 'F', ratings: ['CFI'],
    homeAirport: 'KBJC', airports: ['KLMO'], aircraft: ['C172'], rate: 62,
    focus: ['ppl', 'checkride-prep'],
    windows: ['mon-eve', 'tue-eve', 'thu-eve', 'sat-am'],
    blurb: 'Evenings after work and Saturday mornings. Good fit for students with day jobs.',
    style: ['Evening pattern sessions', 'ACS-tracked lessons', 'Solo cross-country planning'],
  },
];

const freeze = (c) => Object.freeze({ ...c, sample: true, ratings: Object.freeze([...c.ratings]), airports: Object.freeze([...c.airports]),
  aircraft: Object.freeze([...c.aircraft]), focus: Object.freeze([...c.focus]), windows: Object.freeze([...c.windows]), style: Object.freeze([...c.style]) });
const DIRECTORY = Object.freeze(CFIS.map(freeze));

/** The preview directory (immutable). */
export function listCfis() { return DIRECTORY; }

/** One instructor by id, or null. Ids are slug-like only. */
export function getCfi(id) {
  const s = String(id || '');
  if (!/^[a-z0-9-]{1,32}$/.test(s)) return null;
  return DIRECTORY.find((c) => c.id === s) || null;
}
