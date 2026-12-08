///|
fn ok_inputs() -> FixedArray[Int32] {
  let i = FixedArray::make(34, 0)
  for d = 6; d <= 18; d = d + 1 {
    i[d] = 2
  }
  for d = 19; d <= 29; d = d + 1 {
    i[d] = 3
  }
  i
}

///|
fn ok_table() -> FixedArray[Int32] {
  let t = FixedArray::make(36, 0)
  for r = 0; r < 6; r = r + 1 {
    t[6 * r] = 1
  }
  t
}

///|
test "version" {
  assert_eq(kernel_version(), "pilotlog-rules-readiness/0.1.0")
}

///|
test "valid inputs are computed" {
  let o = ready_eval(ok_inputs(), ok_table())
  assert_eq(o.length(), 48)
  assert_eq(o[0], 1)
}

///|
test "invalid inputs are refused" {
  assert_eq(ready_eval(FixedArray::make(33, 0), ok_table())[0], -1)
  assert_eq(ready_eval(ok_inputs(), FixedArray::make(35, 1))[0], -1)
  let i = ok_inputs()
  i[1] = -1
  assert_eq(ready_eval(i, ok_table())[0], -1)
  let j = ok_inputs()
  j[1] = 100000001
  assert_eq(ready_eval(j, ok_table())[0], -1)
  let k = ok_inputs()
  k[6] = 3
  assert_eq(ready_eval(k, ok_table())[0], -1)
  let l = ok_inputs()
  l[19] = 4
  assert_eq(ready_eval(l, ok_table())[0], -1)
  let m = ok_inputs()
  m[30] = 2
  m[31] = 1
  assert_eq(ready_eval(m, ok_table())[0], -1)
  let n = ok_inputs()
  n[32] = 1
  n[33] = 0
  assert_eq(ready_eval(n, ok_table())[0], -1)
  let p = ok_inputs()
  p[0] = 7
  assert_eq(ready_eval(p, ok_table())[0], -1)
  let t = ok_table()
  t[6] = 0
  assert_eq(ready_eval(ok_inputs(), t)[0], -1)
  let u = ok_table()
  u[7] = 11
  assert_eq(ready_eval(ok_inputs(), u)[0], -1)
}
