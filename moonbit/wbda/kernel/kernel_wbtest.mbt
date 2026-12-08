///|
/// SAMPLE envelope (generic four-seat single), arms 0.01 in, weights 0.1 lb, CCW.
fn sample_env() -> (FixedArray[Int64], FixedArray[Int64]) {
  (
    [3500L, 4730L, 4730L, 4100L, 3500L],
    [15000L, 15000L, 24500L, 24500L, 19500L],
  )
}

///|
test "total weight is the station sum" {
  assert_eq(total_weight(16000L, 3200L, 0L, 200L, 0L, 2400L), 21800L)
  assert_eq(fuel_weight(400L), 2400L)
}

///|
test "total moment matches hand calculation" {
  let w : FixedArray[Int64] = [16000L, 3200L, 0L, 200L, 0L, 2400L]
  let a : FixedArray[Int64] = [3950L, 3700L, 7300L, 9500L, 12300L, 4800L]
  // 1600*39.5 + 320*37 + 20*95 + 240*48 = 88460 lb-in = 88460000 units
  assert_eq(total_moment(w, a), 88460000L)
}

///|
test "sample load passes, overweight and aft loads fail on the right edge" {
  let (ex, ey) = sample_env()
  assert_eq(first_violation(ex, ey, 21800L, 88460000L), -1)
  assert_true(envelope_pass(ex, ey, 21800L, 88460000L))
  // 2,500 lb at 40.0 in: above max gross (edge 2)
  assert_eq(first_violation(ex, ey, 25000L, 25000L * 4000L), 2)
  // 2,000 lb at 48.0 in: aft of the aft limit (edge 1)
  assert_eq(first_violation(ex, ey, 20000L, 20000L * 4800L), 1)
  // 2,300 lb at 36.0 in: forward of the sloped forward limit (edge 3)
  assert_eq(first_violation(ex, ey, 23000L, 23000L * 3600L), 3)
  // 1,700 lb at 34.0 in: forward of the forward limit (edge 4)
  assert_eq(first_violation(ex, ey, 17000L, 17000L * 3400L), 4)
  // exactly on the corner (47.30 in, 2,450 lb) is inside
  assert_eq(first_violation(ex, ey, 24500L, 24500L * 4730L), -1)
}

///|
test "density altitude textbook values" {
  // Sea level standard day: PA 0, ISA 15 C -> DA 0
  let pa0 = pressure_altitude_ft(0L, 2992L)
  assert_eq(pa0, 0L)
  assert_eq(density_altitude_x100(pa0, 150L), 0L)
  // 5,000 ft field, 29.92, 30 C: ISA 5 C, dev +25 C -> DA = 5000 + 3000 = 8000 ft
  let pa = pressure_altitude_ft(5000L, 2992L)
  assert_eq(density_altitude_x100(pa, 300L), 800000L)
  // altimeter 30.12 lowers PA by 200 ft
  assert_eq(pressure_altitude_ft(5000L, 3012L), 4800L)
}
