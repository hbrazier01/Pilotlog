///|
fn window(pairs : Array[(Int32, Int32)]) -> FixedArray[Int32] {
  let a = FixedArray::make(91, 0)
  for p in pairs {
    a[p.0] = a[p.0] + p.1
  }
  a
}

///|
test "invalid inputs are rejected before the kernel" {
  assert_eq(currency_eval([1, 2, 3], 20000)[0], -1)
  assert_eq(currency_eval(window([(0, 3)]), -1)[0], -1)
  let bad = window([(0, 3)])
  bad[5] = -1
  assert_eq(currency_eval(bad, 20000)[0], -1)
  bad[5] = 10001
  assert_eq(currency_eval(bad, 20000)[0], -1)
}

///|
test "glue round trip" {
  // three landings today: current, 90 days left
  assert_eq(currency_eval(window([(0, 3)]), 20000), [2, 3, 0, 90, 20090, 0])
  // 1 + 1 + 1 spread over ages 10, 40, 80: third most recent is age 80
  assert_eq(currency_eval(window([(10, 1), (40, 1), (80, 1)]), 20000), [
    1, 3, 80, 10, 20010, 0,
  ])
  // two landings: not current, one more needed
  assert_eq(currency_eval(window([(3, 2)]), 20000), [0, 2, -1, -1, -1, 1])
  // empty window
  assert_eq(currency_eval(window([]), 20000), [0, 0, -1, -1, -1, 3])
}
