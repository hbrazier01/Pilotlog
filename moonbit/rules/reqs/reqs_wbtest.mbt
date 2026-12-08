///|
fn col(pairs : Array[(Int32, Int32)]) -> FixedArray[Int32] {
  let a = FixedArray::make(64, 0)
  for p in pairs {
    a[p.0] = p.1
  }
  a
}

///|
test "per-entry qualifying amounts" {
  let z = FixedArray::make(64, 0)
  let d = col([(0, 30), (1, 10)])
  let x = col([(0, 20), (1, 40), (2, 15)])
  assert_eq(prefix_dxc(d, x)[64], 30) // min(20,30) + min(40,10) + 0
  let s = col([(0, 5), (2, 25)])
  let c = col([(1, 7), (0, 99)])
  assert_eq(prefix_sxc(s, x, c)[64], 5 + 7 + 15) // entry 0: min(20,5); entry 1: solo-XC field; entry 2: min(15,25)
  let n = col([(0, 12), (1, 50)])
  assert_eq(prefix_ndual(n, d)[64], 12 + 10)
  let t = col([(0, 20), (1, 0)])
  let ai = col([(0, 15), (1, 7)])
  let si = col([(0, 10)])
  assert_eq(prefix_instr(ai, si, t)[64], 20 + 7) // capped at total when total > 0, not when 0
  assert_eq(prefix_gate1(col([(0, 3), (1, 4)]), s)[64], 3)
  assert_eq(prefix_gate2(col([(0, 3), (1, 4)]), n, d)[64], 7)
  assert_eq(prefix64(z)[64], 0)
}

///|
test "first qualifying flights are first, and strictness matches the oracle" {
  let one = col([(0, 10), (1, 10), (2, 10)])
  let dist = col([(0, 1000), (1, 1001), (2, 2000)])
  assert_eq(first_night_xc(one, one, one, dist, 1000), 1) // "over 100 NM": 100.0 does not count
  assert_eq(first_night_xc(one, one, one, dist, 5000), -1)
  let pts = col([(0, 3), (1, 3), (2, 2)])
  let leg = col([(0, 500), (1, 501), (2, 900)])
  let d2 = col([(0, 1500), (1, 1499), (2, 1600)])
  // dist >= 150 NM, points >= 3, leg > 50 NM (strictly)
  assert_eq(first_long_solo_xc(one, one, d2, pts, leg, 1500, 3, 500), -1)
  assert_eq(first_long_solo_xc(one, one, dist, pts, leg, 1000, 3, 500), 1)
}

///|
test "requirement arithmetic" {
  assert_true(req_met(400, 400))
  assert_true(!req_met(400, 399))
  assert_eq(req_deficit(400, 399), 1)
  assert_eq(req_pct(400, 399), 100) // 99.75 rounds to 100
  assert_eq(req_pct(400, 398), 100)
  assert_eq(req_pct(400, 396), 99)
  assert_eq(req_pct(3, 1), 33)
  assert_eq(req_pct(3, 2), 67)
}
