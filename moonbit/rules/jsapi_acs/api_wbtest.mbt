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
test "invalid inputs are rejected before the kernel" {
  let ok = starts_of([0, 2, 5, 6])
  assert_eq(acs_eval(FixedArray::make(63, 0), ok, 3)[0], -1)
  assert_eq(
    acs_eval(FixedArray::make(64, 0), FixedArray::make(16, 0), 3)[0],
    -1,
  )
  assert_eq(acs_eval(FixedArray::make(64, 0), ok, 0)[0], -1)
  assert_eq(acs_eval(FixedArray::make(64, 0), ok, 17)[0], -1)
  assert_eq(acs_eval(marks_of([(0, 3)]), ok, 3)[0], -1)
  assert_eq(acs_eval(marks_of([(0, -1)]), ok, 3)[0], -1)
  assert_eq(
    acs_eval(FixedArray::make(64, 0), starts_of([1, 2, 5, 6]), 3)[0],
    -1,
  ) // must start at 0
  assert_eq(
    acs_eval(FixedArray::make(64, 0), starts_of([0, 2, 2, 6]), 3)[0],
    -1,
  ) // empty area
  assert_eq(
    acs_eval(FixedArray::make(64, 0), starts_of([0, 2, 5, 65]), 3)[0],
    -1,
  )
  assert_eq(acs_mask(FixedArray::make(85, 0), FixedArray::make(86, 0))[0], -1)
  let sel = FixedArray::make(86, 0)
  sel[3] = 2
  assert_eq(acs_mask(FixedArray::make(86, 0), sel)[0], -1)
}

///|
test "counts, areas, completion and percent for a small table" {
  // areas: tasks 0-1, 2-4, 5
  let m = marks_of([(0, 2), (1, 2), (2, 2), (3, 1), (5, 1)])
  let r = acs_eval(m, starts_of([0, 2, 5, 6]), 3)
  assert_eq(r[0], 1)
  // figures are offset by one in r
  assert_eq(r[1 + 0], 1) // not started: task 4
  assert_eq(r[1 + 1], 2) // introduced: tasks 3 and 5
  assert_eq(r[1 + 2], 3) // proficient: tasks 0, 1, 2
  assert_eq(r[1 + 3], 6) // tasks
  assert_eq(r[1 + 4], 50) // 3 of 6
  assert_eq(r[1 + 5], 1) // area 0 is the only complete one
  assert_eq(r[1 + 6], 2) // area 0 proficient
  assert_eq(r[1 + 7], 1) // area 1 proficient
  assert_eq(r[1 + 22 + 1], 1) // area 1 introduced
  assert_eq(r[1 + 38 + 1], 3) // area 1 tasks
  assert_eq(r[1 + 54 + 0], 1) // area 0 complete
  assert_eq(r[1 + 54 + 1], 0)
  assert_eq(r[1 + 70 + 1], 33) // 1 of 3
  assert_eq(r[1 + 6 + 3], 0) // unused area slot
  let all = acs_eval(
    marks_of([(0, 2), (1, 2), (2, 2), (3, 2), (4, 2), (5, 2)]),
    starts_of([0, 2, 5, 6]),
    3,
  )
  assert_eq(all[1 + 4], 100)
  assert_eq(all[1 + 5], 3)
  let none = acs_eval(FixedArray::make(64, 0), starts_of([0, 2, 5, 6]), 3)
  assert_eq(none[1 + 4], 0)
  assert_eq(none[1 + 5], 0)
}

///|
test "percent rounds halves up" {
  // 1 of 8 tasks = 12.5 percent -> 13
  let r = acs_eval(marks_of([(0, 2)]), starts_of([0, 8]), 1)
  assert_eq(r[1 + 4], 13)
  // 1 of 2 tasks = 50
  assert_eq(acs_eval(marks_of([(0, 2)]), starts_of([0, 2]), 1)[1 + 4], 50)
}

///|
test "the mask shares only what was ticked" {
  let vals = FixedArray::make(86, 7)
  let sel = FixedArray::make(86, 0)
  sel[0] = 1
  sel[5] = 1
  let r = acs_mask(vals, sel)
  assert_eq(r[0], 1)
  assert_eq(r[1 + 0], 7)
  assert_eq(r[1 + 5], 7)
  assert_eq(r[1 + 1], 0)
  assert_eq(r[1 + 85], 0)
}
