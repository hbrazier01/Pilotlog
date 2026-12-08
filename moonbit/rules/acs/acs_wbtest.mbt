///|
fn marks_of(pairs : Array[(Int32, Int32)]) -> FixedArray[Int32] {
  let a = FixedArray::make(64, 0)
  for p in pairs {
    a[p.0] = p.1
  }
  a
}

///|
fn starts_of(v : Array[Int32]) -> FixedArray[Int32] {
  let a = FixedArray::make(17, 0)
  for i = 0; i < v.length(); i = i + 1 {
    a[i] = v[i]
  }
  a
}

///|
test "prefix counts partition the tasks" {
  let m = marks_of([(0, 2), (1, 1), (2, 2)])
  let p0 = prefix_ind(m, 0)
  let p1 = prefix_ind(m, 1)
  let p2 = prefix_ind(m, 2)
  assert_eq(p2[64], 2)
  assert_eq(p1[64], 1)
  assert_eq(p0[64], 61)
  assert_eq(p0[3] + p1[3] + p2[3], 3)
}

///|
test "area completion needs every task proficient" {
  let m = marks_of([(0, 2), (1, 2), (2, 1)])
  let p2 = prefix_ind(m, 2)
  assert_eq(area_complete(m, p2, 0, 2), 1)
  assert_eq(area_complete(m, p2, 0, 3), 0)
  assert_eq(area_complete(m, p2, 2, 3), 0)
}

///|
test "ratio_pct nearest, halves up, 100 once complete" {
  assert_eq(ratio_pct(0, 45), 0)
  assert_eq(ratio_pct(45, 45), 100)
  assert_eq(ratio_pct(1, 8), 13)
  assert_eq(ratio_pct(1, 3), 33)
  assert_eq(ratio_pct(2, 3), 67)
  assert_eq(ratio_pct(44, 45), 98)
}

///|
test "checked_acs layout" {
  let f = checked_acs(
    marks_of([(0, 2), (1, 2), (2, 2), (3, 1)]),
    starts_of([0, 2, 4]),
    2,
  )
  assert_eq(f[0] + f[1] + f[2], f[3])
  assert_eq(f[3], 4)
  assert_eq(f[5], 1)
  assert_eq(f[54], 1)
  assert_eq(f[55], 0)
}
