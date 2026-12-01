/**
 * Synthetic ForeFlight-style logbook exports for the CSV import tests. Everything here is invented: tail numbers are
 * the documentation-style N123AB / N456CD, there are no real people, clubs or flights. The layout (metadata notice row,
 * Aircraft Table, column-type row, header row, Flights Table, column-type row, header row) mirrors ForeFlight's export.
 */

export const FLIGHT_COLUMNS = ['Date', 'AircraftID', 'From', 'To', 'Route', 'TimeOut', 'TimeOff', 'TimeOn', 'TimeIn', 'OnDuty', 'OffDuty',
  'TotalTime', 'PIC', 'SIC', 'Night', 'Solo', 'CrossCountry', 'PICUS', 'MultiPilot', 'IFR', 'Examiner', 'NVG', 'NVGOps', 'Distance',
  'DayTakeoffs', 'DayLandingsFullStop', 'NightTakeoffs', 'NightLandingsFullStop', 'AllLandings', 'ActualInstrument', 'SimulatedInstrument',
  'HobbsStart', 'HobbsEnd', 'TachStart', 'TachEnd', 'Holds', 'Approach1', 'Approach2', 'Approach3', 'Approach4', 'Approach5', 'Approach6',
  'DualGiven', 'DualReceived', 'SimulatedFlight', 'GroundTraining', 'InstructorName', 'InstructorComments', 'Person1', 'Person2', 'Person3',
  'Person4', 'Person5', 'Person6', 'FlightReview', 'Checkride', 'IPC', 'NVGProficiency', 'FAA6158', 'PilotComments'];

const FLIGHT_TYPES = ['Date', 'Text', 'Text', 'Text', 'Text', 'hhmm', 'hhmm', 'hhmm', 'hhmm', 'hhmm', 'hhmm', 'Decimal', 'Decimal', 'Decimal',
  'Decimal', 'Decimal', 'Decimal', 'Decimal', 'Decimal', 'Decimal', 'Decimal', 'Decimal', 'Decimal', 'Decimal', 'Number', 'Number', 'Number',
  'Number', 'Number', 'Decimal', 'Decimal', 'Decimal', 'Decimal', 'Decimal', 'Decimal', 'Number', 'Text', 'Text', 'Text', 'Text', 'Text', 'Text',
  'Decimal', 'Decimal', 'Decimal', 'Decimal', 'Text', 'Text', 'Text', 'Text', 'Text', 'Text', 'Text', 'Text', 'Boolean', 'Boolean', 'Boolean',
  'Boolean', 'Boolean', 'Text'];

const AIRCRAFT_COLUMNS = ['AircraftID', 'EquipmentType', 'TypeCode', 'Year', 'Make', 'Model', 'Category', 'Class', 'GearType', 'EngineType', 'Complex', 'HighPerformance', 'Pressurized', 'TAA'];
const AIRCRAFT_TYPES = ['Text', 'Text', 'Text', 'YYYY', 'Text', 'Text', 'Text', 'Text', 'Text', 'Text', 'Boolean', 'Boolean', 'Boolean', 'Boolean'];
const AIRCRAFT = [
  ['N123AB', 'aircraft', 'C172', '1998', 'Cessna', '172S', 'airplane', 'asel', 'fixed_tricycle', 'Piston', '', '', '', ''],
  ['N456CD', 'aircraft', 'PA28', '2005', 'Piper', 'PA-28-181', 'airplane', 'asel', 'fixed_tricycle', 'Piston', '', '', '', ''],
  ['FFS-C172', 'ffs', 'C172', '', 'Cessna', '172', '', '', '', '', '', '', '', ''],
];

/** Quote a cell the way a spreadsheet would. */
export const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export const csvLine = (cells, width = 0) => {
  const out = [...cells];
  while (out.length < width) out.push('');
  return out.map(csvCell).join(',');
};

/** Build one flight row from a { Column: value } object (unlisted columns stay empty). */
export const flightRow = (o) => FLIGHT_COLUMNS.map((c) => o[c] ?? '');

export const GOOD_FLIGHTS = [
  { Date: '2026-01-05', AircraftID: 'N123AB', From: 'KAPA', To: 'KAPA', TimeOut: '1400', TimeIn: '1512', TotalTime: '1.2', DualReceived: '1.2', DayTakeoffs: '4', DayLandingsFullStop: '4', AllLandings: '4', PilotComments: 'Pattern work, left traffic' },
  { Date: '2026-01-12', AircraftID: 'N123AB', From: 'KAPA', To: 'KCFO', Route: 'KAPA KBJC KCFO', TotalTime: '1.5', DualReceived: '1.5', CrossCountry: '1.5', DayLandingsFullStop: '1', AllLandings: '1', PilotComments: 'Read back "hold short", then taxi' },
  { Date: '2026-01-19', AircraftID: 'N456CD', From: 'KAPA', To: 'KAPA', TotalTime: '1.0', PIC: '1.0', Solo: '1.0', DayLandingsFullStop: '3', AllLandings: '3', PilotComments: 'First solo' },
  { Date: '2026-02-02', AircraftID: 'N123AB', From: 'KAPA', To: 'KAPA', TotalTime: '1.34', Night: '1.34', DualReceived: '1.34', NightTakeoffs: '3', NightLandingsFullStop: '3', AllLandings: '3' },
  { Date: '2026-02-09', AircraftID: 'FFS-C172', From: '', To: '', SimulatedFlight: '1.0', SimulatedInstrument: '1.0', DualReceived: '1.0' },
  { Date: '2026-02-16', AircraftID: 'N456CD', From: 'KAPA', To: 'KAPA', TotalTime: '1.1', DualReceived: '1.1', ActualInstrument: '0.5', SimulatedInstrument: '0.3', Holds: '1' },
  // Instructor / endorsement-looking columns must NEVER make it into an imported entry.
  { Date: '2026-02-23', AircraftID: 'N123AB', From: 'KAPA', To: 'KAPA', TotalTime: '1.0', DualReceived: '1.0', InstructorName: 'Test Instructor', InstructorComments: 'Endorsed for solo flight', FlightReview: 'x', Checkride: 'x', PilotComments: 'Stalls and slow flight' },
];

export const BAD_ROWS = {
  ground: { Date: '2026-03-01', AircraftID: 'N123AB', GroundTraining: '1.0', TotalTime: '0', PilotComments: 'Ground lesson' },
  badDate: { Date: '2026-13-45', AircraftID: 'N123AB', TotalTime: '1.0' },
  badNumber: { Date: '2026-03-08', AircraftID: 'N123AB', TotalTime: 'abc' },
  tooLong: { Date: '2026-03-15', AircraftID: 'N123AB', TotalTime: '30' },
  overTotal: { Date: '2026-03-22', AircraftID: 'N456CD', From: 'KAPA', To: 'KAPA', TotalTime: '1.0', Night: '2.0', DualReceived: '1.0' },
};

/** The full export text. `eol` lets tests exercise CRLF; `extraLines` are appended raw (malformed rows etc.). */
export function foreflightExport({ flights = GOOD_FLIGHTS, bad = Object.values(BAD_ROWS), eol = '\n', extraLines = [], bom = false } = {}) {
  const W = FLIGHT_COLUMNS.length;
  const lines = [
    csvLine(['ForeFlight Logbook Import', 'This row is required for importing into ForeFlight. Do not delete or modify.'], W),
    csvLine([], W),
    csvLine(['Aircraft Table'], W),
    csvLine(AIRCRAFT_TYPES, W),
    csvLine(AIRCRAFT_COLUMNS, W),
    ...AIRCRAFT.map((r) => csvLine(r, W)),
    csvLine([], W),
    csvLine(['Flights Table'], W),
    csvLine(FLIGHT_TYPES, W),
    csvLine(FLIGHT_COLUMNS, W),
  ];
  const rows = [...flights, ...bad];
  rows.forEach((o, i) => { lines.push(csvLine(flightRow(o), W)); if (i === 2) lines.push(csvLine([], W)); }); // an empty row mid-table
  lines.push(...extraLines);
  return (bom ? '\ufeff' : '') + lines.join(eol) + eol;
}

/** A plain, header-first CSV (the kind a spreadsheet or another logbook app exports). */
export const PLAIN_CSV = [
  'Date,Aircraft,Departure,Arrival,Total Time,Dual Received,Solo,Night,Cross Country,Day Landings,Night Landings,Remarks,Favourite Colour',
  '2026-04-01,n123ab,kapa,kapa,1.3,1.3,0,0,0,5,0,"Steep turns, stalls",blue',
  '04/08/2026,N123AB,KAPA,KCFO,1:30,1.5,0,0,1.5,1,0,Cross country,green',
  '2026-04-15,N456CD,KAPA,KAPA,0.9,0,0.9,0,0,3,0,Solo pattern,red',
].join('\r\n') + '\r\n';
