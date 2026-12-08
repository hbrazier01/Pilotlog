///|
/// SAMPLE - not for flight planning. JS-facing glue for the proven kernel.
/// This glue is NOT machine-proven: it range-checks inputs so every kernel call meets the
/// kernel's proof_require preconditions, converts Int -> Int64, and packs results as Doubles.
/// It is covered by MoonBit tests and by test/moonbit-wb.test.mjs.

///|
#export_name("kernel_version")
pub fn kernel_version() -> String {
  "pilotlog-wbda-kernel/0.1.0"
}

///|
fn in_range(x : Int32, lo : Int32, hi : Int32) -> Bool {
  x >= lo && x <= hi
}

///|
/// weights: 5 stations in 0.1 lb [empty, front seats, rear seats, baggage A, baggage B]
/// arms:    6 arms in 0.01 in    [empty, front, rear, baggage A, baggage B, fuel]
/// fuel_tenths_gal: usable fuel in 0.1 US gal (6.0 lb/gal)
/// env_x / env_y: envelope vertices (arm 0.01 in, weight 0.1 lb), counter-clockwise.
/// Returns [status, total_weight_tenths_lb, total_moment, violation_edge, fuel_weight_tenths_lb]
///   status: 1 = PASS, 0 = FAIL (violation_edge >= 0), -1 = invalid input (nothing computed).
#export_name("wb_evaluate")
pub fn wb_evaluate(
  weights : FixedArray[Int32],
  arms : FixedArray[Int32],
  fuel_tenths_gal : Int32,
  env_x : FixedArray[Int32],
  env_y : FixedArray[Int32],
) -> FixedArray[Double] {
  let invalid : FixedArray[Double] = [-1.0, 0.0, 0.0, -1.0, 0.0]
  if weights.length() != 5 || arms.length() != 6 {
    return invalid
  }
  if env_x.length() != env_y.length() ||
    env_x.length() < 3 ||
    env_x.length() > 64 {
    return invalid
  }
  for i = 0; i < 5; i = i + 1 {
    if !in_range(weights[i], 0, 200000) {
      return invalid
    }
  }
  for i = 0; i < 6; i = i + 1 {
    if !in_range(arms[i], -50000, 50000) {
      return invalid
    }
  }
  if !in_range(fuel_tenths_gal, 0, 20000) {
    return invalid
  }
  let ex = FixedArray::make(env_x.length(), 0L)
  let ey = FixedArray::make(env_y.length(), 0L)
  for i = 0; i < env_x.length(); i = i + 1 {
    if !in_range(env_x[i], -50000, 50000) || !in_range(env_y[i], 0, 200000) {
      return invalid
    }
    ex[i] = env_x[i].to_int64()
    ey[i] = env_y[i].to_int64()
  }
  let fw = @k.fuel_weight(fuel_tenths_gal.to_int64())
  let w : FixedArray[Int64] = [
    weights[0].to_int64(),
    weights[1].to_int64(),
    weights[2].to_int64(),
    weights[3].to_int64(),
    weights[4].to_int64(),
    fw,
  ]
  let a : FixedArray[Int64] = [
    arms[0].to_int64(),
    arms[1].to_int64(),
    arms[2].to_int64(),
    arms[3].to_int64(),
    arms[4].to_int64(),
    arms[5].to_int64(),
  ]
  let tw = @k.total_weight(w[0], w[1], w[2], w[3], w[4], w[5])
  let tm = @k.total_moment(w, a)
  if tw <= 0L {
    return [0.0, tw.to_double(), tm.to_double(), -2.0, fw.to_double()]
  }
  let v = @k.first_violation(ex, ey, tw, tm)
  let status = if v == -1 { 1.0 } else { 0.0 }
  [status, tw.to_double(), tm.to_double(), v.to_double(), fw.to_double()]
}

///|
/// elev_ft: field elevation (ft); altimeter_hundredths: altimeter setting in 0.01 inHg;
/// oat_tenths_c: outside air temperature in 0.1 C.
/// Returns [status, pressure_altitude_ft, isa_deviation_x500, density_altitude_x100]
///   status: 1 = computed, -1 = input outside the supported range.
#export_name("da_compute")
pub fn da_compute(
  elev_ft : Int32,
  altimeter_hundredths : Int32,
  oat_tenths_c : Int32,
) -> FixedArray[Double] {
  if !in_range(elev_ft, -2000, 20000) ||
    !in_range(altimeter_hundredths, 2500, 3300) ||
    !in_range(oat_tenths_c, -800, 800) {
    return [-1.0, 0.0, 0.0, 0.0]
  }
  let pa = @k.pressure_altitude_ft(
    elev_ft.to_int64(),
    altimeter_hundredths.to_int64(),
  )
  let dev = @k.isa_deviation_x500(pa, oat_tenths_c.to_int64())
  let da = @k.density_altitude_x100(pa, oat_tenths_c.to_int64())
  [1.0, pa.to_double(), dev.to_double(), da.to_double()]
}
