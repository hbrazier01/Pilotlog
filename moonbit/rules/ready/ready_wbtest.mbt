///|
test "training progress" {
  let r = training(0)
  assert_eq(r[0], 1)
  assert_eq(r[1], 0)
  assert_eq(r[2], 400)
  let r2 = training(399)
  assert_eq(r2[0], 1)
  assert_eq(r2[1], 100) // 99.75 rounds to 100, still needs attention (as the JS)
  assert_eq(r2[2], 1)
  let r3 = training(400)
  assert_eq(r3[0], 2)
  assert_eq(r3[2], 0)
  assert_eq(training(123)[1], 31)
  assert_eq(training(2)[1], 1) // 0.5 rounds up
}

///|
test "required hours" {
  let r = required_hours(150, 100, 0)
  assert_eq(r[0], 1)
  assert_eq(r[1], 50)
  assert_eq(r[2], 0)
  assert_eq(r[3], 30)
  assert_eq(r[4], 0)
  assert_eq(required_hours(200, 99, 0)[4], 1)
  assert_eq(required_hours(200, 100, 29)[4], 2)
  let ok = required_hours(200, 100, 30)
  assert_eq(ok[0], 2)
  assert_eq(ok[4], -1)
}

///|
test "pre-solo" {
  assert_eq(solo_ready(150, 10)[0], 2)
  assert_eq(solo_ready(149, 10)[1], 1)
  assert_eq(solo_ready(150, 3)[2], 7)
}

///|
test "phase guard" {
  assert_eq(phase_of(3, 399)[0], 0)
  assert_eq(phase_of(3, 400)[0], 3)
  assert_eq(phase_of(6, 400)[1], 0)
  assert_eq(phase_of(6, 10)[0], 0)
}

///|
fn table() -> FixedArray[Int32] {
  let v : Array[Int32] = [
    4, 7, 8, 9, 10, 0, 4, 0, 1, 5, 6, 0, 3, 5, 3, 6, 0, 0, 5, 2, 4, 0, 5, 6, 5, 0,
    1, 2, 5, 6, 5, 0, 1, 2, 5, 6,
  ]
  let t = FixedArray::make(36, 0)
  for k = 0; k < 36; k = k + 1 {
    t[k] = v[k]
  }
  t
}

///|
fn inputs(total : Int32, phase : Int32) -> FixedArray[Int32] {
  let i = FixedArray::make(34, 0)
  i[0] = phase
  i[1] = total
  i[2] = 210
  i[3] = 50
  i[4] = 40
  i[5] = 12
  i[6] = 2
  i[7] = 0
  for d = 8; d <= 18; d = d + 1 {
    i[d] = 2
  }
  for d = 19; d <= 29; d = d + 1 {
    i[d] = 3
  }
  i[18] = 0
  i[29] = 0
  i[30] = 12
  i[31] = 13
  i[32] = 45
  i[33] = 45
  i
}

///|
test "composition: student phase picks the critical item first" {
  let o = checked_ready(inputs(160, 0), table())
  assert_eq(o[0], 0)
  assert_eq(o[2], 4)
  assert_eq(o[10], 1)
  assert_eq(o[11], 1)
  assert_eq(o[12], 2)
  assert_eq(o[33], 3) // training, required, instructor items
  assert_eq(o[34], 3) // slot 3: instructorRequiredItems is critical
  assert_eq(o[35], 10)
  assert_eq(o[36], 0)
  assert_eq(o[37], 1)
  assert_eq(o[38], 0)
  assert_eq(o[39], 1)
  assert_eq(o[40], 0)
}

///|
test "composition: stable pick among equal priorities" {
  let i = inputs(160, 0)
  i[29] = 3
  i[18] = 2
  let o = checked_ready(i, table())
  assert_eq(o[33], 2)
  assert_eq(o[34], 0)
  assert_eq(o[35], 7)
}

///|
test "composition: private pilot phase, night currency critical" {
  let o = checked_ready(inputs(500, 1), table())
  assert_eq(o[0], 1)
  assert_eq(o[33], 1)
  assert_eq(o[35], 1)
  let n = checked_ready(inputs(399, 1), table())
  assert_eq(n[0], 0)
}
