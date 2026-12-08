///|
fn window(pairs : Array[(Int32, Int32)]) -> FixedArray[Int32] {
  let a = FixedArray::make(91, 0)
  for p in pairs {
    a[p.0] = a[p.0] + p.1
  }
  a
}

///|
test "running sums and window total" {
  let a = window([(0, 1), (5, 2), (90, 4)])
  let p = prefix_sums(a)
  assert_eq(p[0], 0)
  assert_eq(p[1], 1)
  assert_eq(p[6], 3)
  assert_eq(p[91], 7)
  assert_eq(landings_in_window(a, p), 7)
}

///|
test "third most recent landing, days left and expiry" {
  let p = prefix_sums(window([(2, 1), (7, 1), (30, 5)]))
  assert_eq(third_recent_age(p), 30)
  assert_eq(days_left(30), 60)
  assert_eq(expiry_day(20000, 30), 20060)
  assert_eq(third_recent_age(prefix_sums(window([(90, 2)]))), -1)
  assert_eq(third_recent_age(prefix_sums(window([(90, 3)]))), 90)
}

///|
test "status thresholds" {
  assert_eq(currency_status(2, -1), 0)
  assert_eq(currency_status(3, 75), 2)
  assert_eq(currency_status(3, 76), 1)
  assert_eq(currency_status(9, 90), 1)
  assert_true(is_current(3))
  assert_true(!is_current(2))
}

///|
test "adding a landing never makes you less current" {
  let a = window([(80, 2), (89, 1)])
  let b = window([(80, 2), (89, 1), (3, 1)])
  assert_true(lemma_more_landings_never_less_current(a, b) >= 0)
}
