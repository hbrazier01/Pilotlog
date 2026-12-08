///|
fn blank() -> FixedArray[Int32] {
  FixedArray::make(13 * 64, 0)
}

///|
fn put(
  f : FixedArray[Int32],
  i : Int32,
  t : Int32,
  d : Int32,
  s : Int32,
  p : Int32,
  n : Int32,
  x : Int32,
) -> Unit {
  f[i] = t
  f[64 + i] = d
  f[128 + i] = s
  f[192 + i] = p
  f[256 + i] = n
  f[320 + i] = x
}

///|
test "invalid inputs are rejected before the kernel" {
  assert_eq(totals_eval([1, 2, 3])[0], -1)
  let f = blank()
  f[5] = -1
  assert_eq(totals_eval(f)[0], -1)
  f[5] = 1000001
  assert_eq(totals_eval(f)[0], -1)
}

///|
test "valid chunk sums" {
  let f = blank()
  put(f, 0, 15, 15, 0, 0, 0, 0)
  put(f, 1, 12, 0, 12, 12, 5, 12)
  f[8 * 64] = 2
  f[8 * 64 + 1] = 3
  f[9 * 64 + 1] = 1
  let r = totals_eval(f)
  assert_eq(r[0], 1)
  assert_eq(r[1], 27) // total
  assert_eq(r[2], 15) // dual
  assert_eq(r[3], 12) // solo
  assert_eq(r[4], 12) // pic
  assert_eq(r[5], 5) // night
  assert_eq(r[6], 12) // xc
  assert_eq(r[9], 5) // day landings
  assert_eq(r[10], 1) // night landings
  assert_eq(r[14], -1)
}

///|
test "entry rule violations are reported but sums stay exact" {
  let f = blank()
  put(f, 0, 10, 8, 8, 0, 0, 0) // dual + solo > total
  put(f, 1, 10, 0, 0, 0, 11, 0) // night > total
  let r = totals_eval(f)
  assert_eq(r[0], 1)
  assert_eq(r[14], 0)
  assert_eq(r[1], 20)
  assert_eq(r[2], 8)
  assert_eq(r[5], 11)
  let g = blank()
  put(g, 3, 250, 0, 0, 0, 0, 0) // 25 h flight
  assert_eq(totals_eval(g)[14], 3)
}
