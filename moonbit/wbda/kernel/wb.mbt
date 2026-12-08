///|
/// SAMPLE - not for flight planning. Not FAA-approved; does not replace the POH/AFM.
/// Fixed-station weight & balance kernel for a generic four-seat single.

///|
/// Fuel weight in 0.1 lb from fuel in 0.1 gal at 6.0 lb/gal.
pub fn fuel_weight(
  fuel_tenths_gal : Int64,
) -> Int64 where {
  proof_require: fuel_ok(fuel_tenths_gal),
  proof_ensure: res => res == 6L * fuel_tenths_gal && weight_ok(res),
} {
  6L * fuel_tenths_gal
}

///|
/// Total weight is exactly the sum of the six stations.
pub fn total_weight(
  empty : Int64,
  front : Int64,
  rear : Int64,
  bag1 : Int64,
  bag2 : Int64,
  fuel : Int64,
) -> Int64 where {
  proof_require: weight_ok(empty) &&
  weight_ok(front) &&
  weight_ok(rear) &&
  weight_ok(bag1) &&
  weight_ok(bag2) &&
  weight_ok(fuel),
  proof_ensure: res => {
    res == empty + front + rear + bag1 + bag2 + fuel &&
    0L <= res &&
    res <= 1200000L
  },
} {
  let mut t = empty
  t = t + front
  t = t + rear
  t = t + bag1
  t = t + bag2
  t = t + fuel
  t
}

///|
/// Station moment = weight * arm.
pub fn station_moment(
  w : Int64,
  arm : Int64,
) -> Int64 where {
  proof_require: weight_ok(w) && arm_ok(arm),
  proof_ensure: res => {
    res == w * arm && -10000000000L <= res && res <= 10000000000L
  },
} {
  w * arm
}

///|
/// Total moment is exactly the sum of the six station moments.
pub fn total_moment(
  w : FixedArray[Int64],
  a : FixedArray[Int64],
) -> Int64 where {
  proof_require: w.length() == 6 &&
  a.length() == 6 &&
  weight_ok(w[0]) &&
  weight_ok(w[1]) &&
  weight_ok(w[2]) &&
  weight_ok(w[3]) &&
  weight_ok(w[4]) &&
  weight_ok(w[5]) &&
  arm_ok(a[0]) &&
  arm_ok(a[1]) &&
  arm_ok(a[2]) &&
  arm_ok(a[3]) &&
  arm_ok(a[4]) &&
  arm_ok(a[5]),
  proof_ensure: res => {
    res ==
    w[0] * a[0] +
    w[1] * a[1] +
    w[2] * a[2] +
    w[3] * a[3] +
    w[4] * a[4] +
    w[5] * a[5]
  },
} {
  station_moment(w[0], a[0]) +
  station_moment(w[1], a[1]) +
  station_moment(w[2], a[2]) +
  station_moment(w[3], a[3]) +
  station_moment(w[4], a[4]) +
  station_moment(w[5], a[5])
}

///|
/// Index of the first envelope edge the loaded point (CG = m / w, w) lies outside of,
/// or -1 when the point is inside or on every edge (PASS). Envelope vertices are given
/// counter-clockwise in (arm, weight) space.
pub fn first_violation(
  ex : FixedArray[Int64],
  ey : FixedArray[Int64],
  w : Int64,
  m : Int64,
) -> Int32 where {
  proof_require: ex.length() == ey.length() &&
  ex.length() >= 3 &&
  ex.length() <= 64 &&
  w > 0L &&
  w <= 1200000L &&
  -12000000000L <= m &&
  m <= 12000000000L &&
  (∀ k : Int32,
    k >= 0 && k < ex.length() → arm_ok(ex[k]) && weight_ok(ey[k])),
  proof_ensure: res => res == -1 || (res >= 0 && res < ex.length()),
  proof_ensure: res => {
    res == -1 →
    (∀ k : Int32,
      k >= 0 && k < ex.length() - 1 →
      edge_ok(ex[k], ey[k], ex[k + 1], ey[k + 1], w, m)) &&
    edge_ok(ex[ex.length() - 1], ey[ex.length() - 1], ex[0], ey[0], w, m)
  },
  proof_ensure: res => {
    res >= 0 && res < ex.length() - 1 →
    !edge_ok(ex[res], ey[res], ex[res + 1], ey[res + 1], w, m)
  },
  proof_ensure: res => {
    res == ex.length() - 1 → !edge_ok(ex[res], ey[res], ex[0], ey[0], w, m)
  },
  proof_ensure: res => {
    res >= 0 →
    (∀ i : Int32,
      i >= 0 && i < res && i < ex.length() - 1 →
      edge_ok(ex[i], ey[i], ex[i + 1], ey[i + 1], w, m))
  },
} {
  let n = ex.length()
  let mut bad = -1
  for k = 0; k < n - 1; k = k + 1 {
    if bad == -1 {
      let xk = ex[k]
      let yk = ey[k]
      let xj = ex[k + 1]
      let yj = ey[k + 1]
      if (xj - xk) * (w - yk) * w - (yj - yk) * (m - xk * w) < 0L {
        bad = k
      }
    }
  } where {
    proof_invariant: k >= 0 && k <= n - 1,
    proof_invariant: bad == -1 || (bad >= 0 && bad < k),
    proof_invariant: bad == -1 →
    (∀ i : Int32,
      i >= 0 && i < k → edge_ok(ex[i], ey[i], ex[i + 1], ey[i + 1], w, m)),
    proof_invariant: bad >= 0 →
    !edge_ok(ex[bad], ey[bad], ex[bad + 1], ey[bad + 1], w, m),
    proof_invariant: bad >= 0 →
    (∀ i : Int32,
      i >= 0 && i < bad → edge_ok(ex[i], ey[i], ex[i + 1], ey[i + 1], w, m)),
    proof_reasoning: "bad stays -1 while every checked edge [0, k) is on the inner side; the first failing edge index is recorded once and never overwritten.",
  }
  if bad == -1 {
    let xk = ex[n - 1]
    let yk = ey[n - 1]
    let xj = ex[0]
    let yj = ey[0]
    if (xj - xk) * (w - yk) * w - (yj - yk) * (m - xk * w) < 0L {
      bad = n - 1
    }
  }
  bad
}

///|
/// PASS iff the loaded point is inside or on the envelope (every edge OK).
pub fn envelope_pass(
  ex : FixedArray[Int64],
  ey : FixedArray[Int64],
  w : Int64,
  m : Int64,
) -> Bool where {
  proof_require: ex.length() == ey.length() &&
  ex.length() >= 3 &&
  ex.length() <= 64 &&
  w > 0L &&
  w <= 1200000L &&
  -12000000000L <= m &&
  m <= 12000000000L &&
  (∀ k : Int32,
    k >= 0 && k < ex.length() → arm_ok(ex[k]) && weight_ok(ey[k])),
  proof_ensure: res => {
    res →
    (∀ k : Int32,
      k >= 0 && k < ex.length() - 1 →
      edge_ok(ex[k], ey[k], ex[k + 1], ey[k + 1], w, m)) &&
    edge_ok(ex[ex.length() - 1], ey[ex.length() - 1], ex[0], ey[0], w, m)
  },
  proof_ensure: res => {
    !res →
    (∃ k : Int32,
      k >= 0 &&
        k < ex.length() - 1 &&
        !edge_ok(ex[k], ey[k], ex[k + 1], ey[k + 1], w, m)) ||
    !edge_ok(ex[ex.length() - 1], ey[ex.length() - 1], ex[0], ey[0], w, m)
  },
} {
  let v = first_violation(ex, ey, w, m)
  if v == -1 {
    true
  } else if v < ex.length() - 1 {
    proof_assert !edge_ok(ex[v], ey[v], ex[v + 1], ey[v + 1], w, m)
    false
  } else {
    false
  }
}
