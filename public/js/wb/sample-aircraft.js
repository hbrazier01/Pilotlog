/**
 * SAMPLE - not for flight planning.
 * A generic, made-up four-seat single for the MoonBit W&B spike. The numbers are round illustrative
 * values, not taken from any real aircraft, tail number, POH/AFM, club, school or operator.
 * Never use them to load a real airplane: use the actual aircraft's POH/AFM and weight & balance record.
 */
export const SAMPLE_LABEL = 'SAMPLE - not for flight planning';

export const SAMPLE_AIRCRAFT = Object.freeze({
  id: 'sample-4s',
  name: 'SAMPLE-4S generic four-seat single',
  label: SAMPLE_LABEL,
  fuelLbPerGal: 6,
  maxGrossLb: 2450,
  // Station arms in inches aft of the (made-up) datum. Order matters: it matches the kernel.
  stations: Object.freeze([
    Object.freeze({ id: 'empty', label: 'Basic empty weight', armIn: 39.5, defaultLb: 1600, maxLb: null, fixed: true }),
    Object.freeze({ id: 'front', label: 'Front seats', armIn: 37.0, defaultLb: 320, maxLb: 500 }),
    Object.freeze({ id: 'rear', label: 'Rear seats', armIn: 73.0, defaultLb: 0, maxLb: 400 }),
    Object.freeze({ id: 'bagA', label: 'Baggage area A', armIn: 95.0, defaultLb: 20, maxLb: 120 }),
    Object.freeze({ id: 'bagB', label: 'Baggage area B', armIn: 123.0, defaultLb: 0, maxLb: 50 }),
  ]),
  fuel: Object.freeze({ id: 'fuel', label: 'Usable fuel', armIn: 48.0, defaultGal: 40, maxGal: 53 }),
  // Normal-category envelope, counter-clockwise in (arm in, weight lb) space. Edge k runs vertex k -> k+1.
  envelope: Object.freeze([
    Object.freeze({ armIn: 35.0, weightLb: 1500 }),
    Object.freeze({ armIn: 47.3, weightLb: 1500 }),
    Object.freeze({ armIn: 47.3, weightLb: 2450 }),
    Object.freeze({ armIn: 41.0, weightLb: 2450 }),
    Object.freeze({ armIn: 35.0, weightLb: 1950 }),
  ]),
  edgeReasons: Object.freeze([
    'below the lowest weight the SAMPLE envelope covers (1,500 lb)',
    'CG aft of the SAMPLE aft limit (47.3 in)',
    'over the SAMPLE maximum gross weight (2,450 lb)',
    'CG forward of the SAMPLE sloped forward limit (35.0 in at 1,950 lb to 41.0 in at 2,450 lb)',
    'CG forward of the SAMPLE forward limit (35.0 in)',
  ]),
});
