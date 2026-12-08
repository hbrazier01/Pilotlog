///|
fn col(pairs : Array[(Int32, Int32)]) -> FixedArray[Int32] {
  let a = FixedArray::make(64, 0)
  for p in pairs {
    a[p.0] = p.1
  }
  a
}

///|
test "prefix sums and chunk total" {
  let a = col([(0, 5), (10, 7), (63, 3)])
  let p = prefix64(a)
  assert_eq(p[0], 0)
  assert_eq(p[1], 5)
  assert_eq(p[11], 12)
  assert_eq(p[64], 15)
  assert_eq(sum64(a, p), 15)
}

///|
test "first invalid entry" {
  let z = FixedArray::make(64, 0)
  let t = col([(0, 10), (1, 10), (2, 10)])
  let d = col([(0, 10), (1, 4), (2, 11)])
  let s = col([(1, 7)])
  assert_eq(first_invalid(t, d, z, z, z, z, z, z), 2)
  assert_eq(first_invalid(t, d, s, z, z, z, z, z), 1)
  let ok = col([(0, 10), (1, 3), (2, 0)])
  assert_eq(first_invalid(t, ok, z, z, z, z, z, z), -1)
}

///|
test "checked chunk carries the entry rules into the totals" {
  let z = FixedArray::make(64, 0)
  let t = col([(0, 15), (1, 12)])
  let d = col([(0, 15)])
  let s = col([(1, 12)])
  let r = checked_chunk(t, d, s, s, z, z, z, z)
  assert_eq(r[0], 27)
  assert_true(r[1] + r[2] <= r[0])
}
