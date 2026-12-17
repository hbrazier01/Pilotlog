/**
 * Fictional sample data for the tamper-evident backup tests and screenshots. Tail numbers are the clearly fake
 * N0000X / N0001X and a "SAMPLE-SIM" device; airports are placeholder ids; no real people, clubs or employers.
 * Same ForeFlight export layout as foreflight-synthetic.mjs (metadata row, Aircraft Table, Flights Table).
 */
import { FLIGHT_COLUMNS, csvLine, flightRow } from './foreflight-synthetic.mjs';

const FLIGHT_TYPES = FLIGHT_COLUMNS.map((c) => (c === 'Date' ? 'Date' : /^(Time|OnDuty|OffDuty)/.test(c) ? 'hhmm' : 'Text'));
const AIRCRAFT_COLUMNS = ['AircraftID', 'EquipmentType', 'TypeCode', 'Year', 'Make', 'Model', 'Category', 'Class', 'GearType', 'EngineType', 'Complex', 'HighPerformance', 'Pressurized', 'TAA'];
const AIRCRAFT_TYPES = ['Text', 'Text', 'Text', 'YYYY', 'Text', 'Text', 'Text', 'Text', 'Text', 'Text', 'Boolean', 'Boolean', 'Boolean', 'Boolean'];
const AIRCRAFT = [
  ['N0000X', 'aircraft', 'C172', '2000', 'Sample', 'Trainer', 'airplane', 'asel', 'fixed_tricycle', 'Piston', '', '', '', ''],
  ['N0001X', 'aircraft', 'PA28', '2001', 'Sample', 'Trainer', 'airplane', 'asel', 'fixed_tricycle', 'Piston', '', '', '', ''],
];

export const SAMPLE_BATCH_1 = [
  { Date: '2026-09-02', AircraftID: 'N0000X', From: 'KXYZ', To: 'KXYZ', TotalTime: '1.2', DualReceived: '1.2', DayLandingsFullStop: '4', AllLandings: '4', PilotComments: 'SAMPLE lesson: pattern work' },
  { Date: '2026-09-09', AircraftID: 'N0000X', From: 'KXYZ', To: 'KXYZ', TotalTime: '1.1', DualReceived: '1.1', DayLandingsFullStop: '3', AllLandings: '3', PilotComments: 'SAMPLE lesson: slow flight, stalls' },
  { Date: '2026-09-16', AircraftID: 'N0001X', From: 'KXYZ', To: 'KQRS', TotalTime: '1.6', DualReceived: '1.6', CrossCountry: '1.6', DayLandingsFullStop: '2', AllLandings: '2', PilotComments: 'SAMPLE dual cross-country' },
];
export const SAMPLE_BATCH_2 = [
  { Date: '2026-10-04', AircraftID: 'N0000X', From: 'KXYZ', To: 'KXYZ', TotalTime: '1.0', DualReceived: '1.0', Night: '1.0', NightLandingsFullStop: '3', AllLandings: '3', PilotComments: 'SAMPLE night lesson' },
  { Date: '2026-10-11', AircraftID: 'N0001X', From: 'KXYZ', To: 'KXYZ', TotalTime: '0.9', PIC: '0.9', Solo: '0.9', DayLandingsFullStop: '3', AllLandings: '3', PilotComments: 'SAMPLE supervised solo' },
];

export function sampleForeflightCsv(flights = SAMPLE_BATCH_1) {
  const W = FLIGHT_COLUMNS.length;
  return [
    csvLine(['ForeFlight Logbook Import', 'This row is required for importing into ForeFlight. Do not delete or modify.'], W),
    csvLine([], W), csvLine(['Aircraft Table'], W), csvLine(AIRCRAFT_TYPES, W), csvLine(AIRCRAFT_COLUMNS, W),
    ...AIRCRAFT.map((r) => csvLine(r, W)), csvLine([], W),
    csvLine(['Flights Table'], W), csvLine(FLIGHT_TYPES, W), csvLine(FLIGHT_COLUMNS, W),
    ...flights.map((o) => csvLine(flightRow(o), W)),
  ].join('\n') + '\n';
}
