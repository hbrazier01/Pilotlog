///|
test "invalid inputs are rejected before the kernel" {
  let r = wb_evaluate([1, 2], [1], 0, [0, 1, 2], [0, 1, 2])
  assert_eq(r[0], -1.0)
  let d = da_compute(5000, 2000, 150)
  assert_eq(d[0], -1.0)
}

///|
test "glue round trip" {
  let r = wb_evaluate(
    [16000, 3200, 0, 200, 0],
    [3950, 3700, 7300, 9500, 12300, 4800],
    400,
    [3500, 4730, 4730, 4100, 3500],
    [15000, 15000, 24500, 24500, 19500],
  )
  assert_eq(r[0], 1.0)
  assert_eq(r[1], 21800.0)
  assert_eq(r[2], 88460000.0)
  let d = da_compute(5000, 2992, 300)
  assert_eq(d[3], 800000.0)
}
