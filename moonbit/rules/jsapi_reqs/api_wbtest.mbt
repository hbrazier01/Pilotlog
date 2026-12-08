///|
fn blank() -> FixedArray[Int32] {
  FixedArray::make(15 * 64, 0)
}

///|
fn set(f : FixedArray[Int32], c : Int32, i : Int32, v : Int32) -> Unit {
  f[c * 64 + i] = v
}

///|
test "invalid inputs are rejected before the kernel" {
  assert_eq(reqs_eval([1, 2], [0, 0, 0, 0])[0], -1)
  let f = blank()
  assert_eq(reqs_eval(f, [0, 0, 0])[0], -1)
  set(f, 3, 0, -1)
  assert_eq(reqs_eval(f, [1000, 1500, 3, 500])[0], -1)
  let g = blank()
  set(g, 11, 2, 5) // prep > dual
  assert_eq(reqs_eval(g, [1000, 1500, 3, 500])[0], -1)
  assert_eq(req_eval(-1, 3)[0], -1)
  assert_eq(req_eval(10, 10000001)[0], -1)
}

///|
test "qualifying amounts and the first qualifying flights" {
  let f = blank()
  // entry 0: dual 3.0 h, XC 2.0 h, night 1.5 h, night TO 4 / FS 3
  set(f, 0, 0, 30)
  set(f, 1, 0, 30)
  set(f, 3, 0, 20)
  set(f, 5, 0, 15)
  set(f, 8, 0, 4)
  set(f, 9, 0, 3)
  set(f, 12, 0, 1100) // 110 NM night XC
  // entry 1: solo 2.5 h, XC 3.0 h, 160 NM, 3 points, 51 NM leg, 2 tower stops
  set(f, 0, 1, 25)
  set(f, 2, 1, 25)
  set(f, 3, 1, 30)
  set(f, 10, 1, 2)
  set(f, 12, 1, 1600)
  set(f, 13, 1, 3)
  set(f, 14, 1, 510)
  let r = reqs_eval(f, [1000, 1500, 3, 500])
  assert_eq(r[0], 1)
  assert_eq(r[1], 55) // total
  assert_eq(r[13], 20) // dual XC = min(2.0, 3.0)
  assert_eq(r[14], 25) // solo XC = min(3.0, 2.5)
  assert_eq(r[15], 15) // night dual
  assert_eq(r[17], 4) // night takeoffs
  assert_eq(r[18], 3) // night full stops
  assert_eq(r[19], 2) // tower stops
  assert_eq(r[20], 0) // first night XC
  assert_eq(r[21], 1) // first long solo XC
  let none = reqs_eval(f, [1000, 1700, 3, 500])
  assert_eq(none[21], -1)
}

///|
test "requirement arithmetic" {
  assert_eq(req_eval(400, 395), [1, 0, 5, 99])
  assert_eq(req_eval(400, 400), [1, 1, 0, 100])
  assert_eq(req_eval(400, 700), [1, 1, 0, 100])
  assert_eq(req_eval(0, 0), [1, 1, 0, 100])
  assert_eq(req_eval(10, 0), [1, 0, 10, 0])
  assert_eq(req_eval(30, 1), [1, 0, 29, 3])
}
