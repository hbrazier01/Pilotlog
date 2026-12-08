///|
/// Ramp Rush verified pure-integer rules kernel.
///
/// Every safety-relevant decision the game model makes (fuel grade vs. engine, wingtip clearance, spot fit,
/// release with the GPU connected, strike limit, combo cap, rank cap) goes through one of these functions, and
/// each carries a `proof_ensure` contract that `moon prove` discharges with Z3. Encoding: engine 0 = piston,
/// 1 = turbine; grade 0 = 100LL, 1 = JET-A.

///|
pub let max_strikes : Int32 = 3

///|
pub let clearance_buffer_ft : Int32 = 10

///|
/// A truck of grade `grade` may fuel an aircraft with engine `engine` iff the grade is the placard grade
/// (100LL for pistons, JET-A for turbines). Anything else is a MISFUEL safety stop.
pub fn fuel_matches(
  engine : Int32,
  grade : Int32,
) -> Bool where {
  proof_require: 0 <= engine && engine <= 1 && 0 <= grade && grade <= 1,
  proof_ensure: res => if res { engine == grade } else { engine != grade },
} {
  engine == grade
}

///|
/// Wingtip clearance between two aircraft on adjacent spots `pitch` ft apart on centre:
/// span_a / 2 + span_b / 2 + 10 <= pitch, evaluated exactly over integers (both sides doubled).
pub fn clearance_ok(
  span_a : Int32,
  span_b : Int32,
  pitch : Int32,
) -> Bool where {
  proof_require: 0 <= span_a &&
  span_a <= 400 &&
  0 <= span_b &&
  span_b <= 400 &&
  0 <= pitch &&
  pitch <= 1000,
  proof_ensure: res => {
    if res {
      span_a + span_b + 20 <= 2 * pitch
    } else {
      span_a + span_b + 20 > 2 * pitch
    }
  },
} {
  span_a + span_b + 2 * 10 <= 2 * pitch
}

///|
/// An aircraft fits a spot iff its span does not exceed the spot's limit.
pub fn spot_fits(
  span : Int32,
  max_span : Int32,
) -> Bool where {
  proof_ensure: res => if res { span <= max_span } else { span > max_span },
} {
  span <= max_span
}

///|
/// Release decision. missing = number of unmet readiness items, gpu_on = 1 if the GPU is still plugged in.
/// 0 = refused (not ready), 1 = MAJOR INCIDENT (GPU drive-off), 2 = released.
/// Proven: never "released" with the GPU connected, never released with anything missing.
pub fn release_outcome(
  missing : Int32,
  gpu_on : Int32,
) -> Int32 where {
  proof_require: missing >= 0 && 0 <= gpu_on && gpu_on <= 1,
  proof_ensure: res => {
    0 <= res &&
    res <= 2 &&
    (if missing > 0 { res == 0 } else { true }) &&
    (if res == 2 { gpu_on == 0 && missing == 0 } else { true }) &&
    (if missing == 0 && gpu_on == 1 { res == 1 } else { true })
  },
} {
  if missing > 0 {
    0
  } else if gpu_on == 1 {
    1
  } else {
    2
  }
}

///|
/// Strike counter after one more safety strike, and whether that ends the shift.
pub fn add_strike(
  strikes : Int32,
) -> Int32 where {
  proof_require: strikes >= 0,
  proof_ensure: res => res == strikes + 1 && res >= 1,
} {
  strikes + 1
}

///|
pub fn strikes_end_shift(
  strikes : Int32,
) -> Bool where {
  proof_ensure: res => if res { strikes >= 3 } else { strikes < 3 },
} {
  strikes >= 3
}

///|
/// Combo steps that count toward the multiplier (multiplier = 1 + 0.1 * steps), clamped to [0, 10] so the
/// multiplier never exceeds 2x.
pub fn combo_steps(
  combo : Int32,
) -> Int32 where {
  proof_ensure: res => {
    0 <= res &&
    res <= 10 &&
    (if 0 <= combo && combo <= 10 { res == combo } else { true }) &&
    (if combo > 10 { res == 10 } else { true }) &&
    (if combo < 0 { res == 0 } else { true })
  },
} {
  if combo < 0 {
    0
  } else if combo > 10 {
    10
  } else {
    combo
  }
}

///|
/// Monotonicity lemma: a longer on-time streak never lowers the multiplier.
pub fn combo_steps_monotone(
  a : Int32,
  b : Int32,
) -> Bool where {
  proof_require: a <= b,
  proof_ensure: res => res,
} {
  combo_steps(a) <= combo_steps(b)
}

///|
/// Rank index 0..3 (Ramp Rookie, Line Tech, Lead Line, Ramp Boss) for a score; a shift that ended on three
/// strikes or a major incident is capped at Line Tech.
pub fn rank_index(
  score : Int32,
  strikes : Int32,
  major : Int32,
) -> Int32 where {
  proof_require: strikes >= 0,
  proof_ensure: res => {
    0 <= res &&
    res <= 3 &&
    (if strikes >= 3 || major != 0 { res <= 1 } else { true }) &&
    (if score < 2000 { res == 0 } else { true }) &&
    (if score >= 2000 { res >= 1 } else { true }) &&
    (if score >= 8000 && strikes < 3 && major == 0 { res == 3 } else { true }) &&
    (if score >= 4500 && score < 8000 && strikes < 3 && major == 0 {
      res == 2
    } else {
      true
    })
  },
} {
  let base = if score >= 8000 {
    3
  } else if score >= 4500 {
    2
  } else if score >= 2000 {
    1
  } else {
    0
  }
  if (strikes >= 3 || major != 0) && base > 1 {
    1
  } else {
    base
  }
}

///|
/// Late-release pay: 25% of the type's base points (all base points are multiples of 4, so this is exact).
pub fn late_points(
  points : Int32,
) -> Int32 where {
  proof_require: points >= 0 && points % 4 == 0,
  proof_ensure: res => 4 * res == points && res >= 0,
} {
  points / 4
}

///|
/// Two spots in the same row are neighbours iff their indices differ by exactly one.
pub fn adjacent(
  i : Int32,
  j : Int32,
) -> Bool where {
  proof_ensure: res => {
    if res {
      i - j == 1 || j - i == 1
    } else {
      i - j != 1 && j - i != 1
    }
  },
} {
  i - j == 1 || j - i == 1
}
