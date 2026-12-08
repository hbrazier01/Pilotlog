///|
test "fuel_matches: only placard grade passes (exhaustive)" {
  for e = 0; e <= 1; e = e + 1 {
    for gr = 0; gr <= 1; gr = gr + 1 {
      assert_eq(fuel_matches(e, gr), e == gr)
    }
  }
}

///|
test "clearance_ok matches span/2 + span/2 + 10 <= pitch over all game spans" {
  let spans = [36, 38, 54, 50, 63]
  for a in spans {
    for b in spans {
      for pitch in [50, 72] {
        let exact = a.to_double() / 2.0 + b.to_double() / 2.0 + 10.0 <=
          pitch.to_double()
        assert_eq(clearance_ok(a, b, pitch), exact)
      }
    }
  }
  assert_false(clearance_ok(63, 63, 72))
  assert_true(clearance_ok(63, 50, 72))
}

///|
test "release_outcome: GPU connected is never a clean release" {
  assert_eq(release_outcome(0, 0), 2)
  assert_eq(release_outcome(0, 1), 1)
  assert_eq(release_outcome(2, 1), 0)
  assert_eq(release_outcome(1, 0), 0)
}

///|
test "strikes, combo cap, rank cap, late pay" {
  assert_eq(add_strike(2), 3)
  assert_true(strikes_end_shift(3))
  assert_false(strikes_end_shift(2))
  assert_eq(combo_steps(-4), 0)
  assert_eq(combo_steps(7), 7)
  assert_eq(combo_steps(25), 10)
  assert_true(combo_steps_monotone(3, 30))
  assert_eq(rank_index(1999, 0, 0), 0)
  assert_eq(rank_index(2000, 0, 0), 1)
  assert_eq(rank_index(4500, 0, 0), 2)
  assert_eq(rank_index(8000, 0, 0), 3)
  assert_eq(rank_index(9000, 3, 0), 1)
  assert_eq(rank_index(9000, 0, 1), 1)
  assert_eq(late_points(100), 25)
  assert_eq(late_points(320), 80)
  assert_true(adjacent(1, 2))
  assert_false(adjacent(1, 3))
}
