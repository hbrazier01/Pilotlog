///|
/// Prototype computation, not an FAA determination. Checkride readiness composition: the
/// readiness panel's student training domains (training progress, required hour categories,
/// pre-solo figures), the domain priorities, the phase guard, the summary pick, and a checkride
/// gate summary, computed from figures the currency, totals, requirements and ACS kernels produce.
/// Every value is an integer: hours in tenths, landings and requirements as counts.

///|
/// Nearest whole percent of c out of t, halves up, 100 once c >= t.
pub fn pct_of(
  c : Int32,
  t : Int32,
) -> Int32 where {
  proof_require: 0 < t && t <= 1000 && 0 <= c && c <= 100000000,
  proof_ensure: res => is_pct(res, t, c),
  proof_ensure: res => 0 <= res && res <= 100,
} {
  if c >= t {
    100
  } else {
    (200 * c + t) / (2 * t)
  }
}

///|
/// What is still missing of minimum m.
pub fn deficit(
  x : Int32,
  m : Int32,
) -> Int32 where {
  proof_require: 0 <= x && x <= 100000000 && 0 < m && m <= 1000,
  proof_ensure: res => is_deficit(res, x, m),
  proof_ensure: res => 0 <= res && res <= m,
} {
  if x >= m {
    0
  } else {
    m - x
  }
}

///|
/// Training progress: [status, percent, remaining tenths] against 400 tenths (40 h).
pub fn training(
  total : Int32,
) -> FixedArray[Int32] where {
  proof_require: 0 <= total && total <= 100000000,
  proof_ensure: res => res.length() == 3,
  proof_ensure: res => is_training(res[0], res[1], res[2], total),
} {
  let r = FixedArray::make(3, 0)
  r[0] = if total >= 400 { 2 } else { 1 }
  r[1] = pct_of(total, 400)
  r[2] = deficit(total, 400)
  r
}

///|
/// Required hour categories: [status, dual deficit, solo deficit, cross-country deficit, first].
pub fn required_hours(
  dual : Int32,
  solo : Int32,
  xc : Int32,
) -> FixedArray[Int32] where {
  proof_require: 0 <= dual &&
  dual <= 100000000 &&
  0 <= solo &&
  solo <= 100000000 &&
  0 <= xc &&
  xc <= 100000000,
  proof_ensure: res => res.length() == 5,
  proof_ensure: res => {
    is_required(res[0], res[1], res[2], res[3], res[4], dual, solo, xc)
  },
} {
  let r = FixedArray::make(5, 0)
  r[1] = deficit(dual, 200)
  r[2] = deficit(solo, 100)
  r[3] = deficit(xc, 30)
  r[0] = if dual >= 200 && solo >= 100 && xc >= 30 { 2 } else { 1 }
  r[4] = if dual < 200 {
    0
  } else if solo < 100 {
    1
  } else if xc < 30 {
    2
  } else {
    -1
  }
  r
}

///|
/// Pre-solo figures: [status, hours deficit (tenths of 150), landings deficit (of 10)].
pub fn solo_ready(
  total : Int32,
  landings : Int32,
) -> FixedArray[Int32] where {
  proof_require: 0 <= total &&
  total <= 100000000 &&
  0 <= landings &&
  landings <= 100000000,
  proof_ensure: res => res.length() == 3,
  proof_ensure: res => is_solo(res[0], res[1], res[2], total, landings),
} {
  let r = FixedArray::make(3, 0)
  r[0] = if total >= 150 && landings >= 10 { 2 } else { 1 }
  r[1] = deficit(total, 150)
  r[2] = deficit(landings, 10)
  r
}

///|
pub fn prio_currency(
  st : Int32,
) -> Int32 where {
  proof_require: 0 <= st && st <= 2,
  proof_ensure: res => is_prio_currency(res, st),
} {
  if st == 2 {
    3
  } else if st == 1 {
    1
  } else {
    0
  }
}

///|
pub fn prio_student(
  st : Int32,
) -> Int32 where {
  proof_require: 1 <= st && st <= 2,
  proof_ensure: res => is_prio_student(res, st),
} {
  if st == 2 {
    3
  } else {
    1
  }
}

///|
/// Phase guard: [effective phase, phase table row].
pub fn phase_of(
  p : Int32,
  total : Int32,
) -> FixedArray[Int32] where {
  proof_require: 0 <= p && p <= 6 && 0 <= total,
  proof_ensure: res => res.length() == 2,
  proof_ensure: res => is_phase(res[0], res[1], p, total),
  proof_ensure: res => 0 <= res[1] && res[1] < 6,
} {
  let r = FixedArray::make(2, 0)
  r[0] = if p != 0 && total < 400 { 0 } else { p }
  r[1] = if r[0] == 6 { 0 } else { r[0] }
  r
}

///|
/// Number of domains in phase row cfg.
pub fn row_len(
  t : FixedArray[Int32],
  cfg : Int32,
) -> Int32 where {
  proof_require: table_ok(t) && 0 <= cfg && cfg < 6,
  proof_ensure: res => res == t[6 * cfg] && 1 <= res && res <= 5,
} {
  t[6 * cfg]
}

///|
/// Running candidate counts over the n slots of phase row b (= 6 * cfg), statuses of domain d at
/// a[sb + d], priorities at a[pb + d]: res[0] = 0, res[j + 1] = res[j] + (1 if slot j is a candidate).
pub fn cand_counts(
  a : FixedArray[Int32],
  sb : Int32,
  pb : Int32,
  t : FixedArray[Int32],
  b : Int32,
  n : Int32,
) -> FixedArray[Int32] where {
  proof_require: a.length() >= 22 &&
  table_ok(t) &&
  0 <= sb &&
  0 <= pb &&
  sb + 10 < a.length() &&
  pb + 10 < a.length() &&
  0 <= b &&
  b <= 30 &&
  1 <= n &&
  n <= 5 &&
  (∀ d : Int32, d >= 0 && d <= 10 → 0 <= a[pb + d] && a[pb + d] <= 3),
  proof_ensure: res => res.length() == 6 && res[0] == 0,
  proof_ensure: res => {
    ∀ j : Int32,
      j >= 0 && j < n → is_cand_ind(res[j + 1] - res[j], a, sb, pb, t, b, j)
  },
  proof_ensure: res => {
    ∀ j : Int32, j >= 0 && j <= n → 0 <= res[j] && res[j] <= j
  },
  proof_ensure: res => {
    res[n] == 0 →
    (∀ j : Int32, j >= 0 && j < n → noncand(a, sb, pb, t, b, j))
  },
  proof_ensure: res => {
    (∀ j : Int32, j >= 0 && j < n → noncand(a, sb, pb, t, b, j)) →
    res[n] == 0
  },
} {
  let r = FixedArray::make(6, 0)
  for k = 0; k < n; k = k + 1 {
    let d = t[b + 1 + k]
    r[k + 1] = r[k] + (if a[sb + d] != 2 && a[pb + d] != 3 { 1 } else { 0 })
    proof_assert is_cand_ind(r[k + 1] - r[k], a, sb, pb, t, b, k)
  } where {
    proof_invariant: k >= 0 && k <= n,
    proof_invariant: r.length() == 6 && r[0] == 0,
    proof_invariant: ∀ j : Int32,
      j >= 0 && j < k → is_cand_ind(r[j + 1] - r[j], a, sb, pb, t, b, j),
    proof_invariant: ∀ j : Int32, j >= 0 && j <= k → 0 <= r[j] && r[j] <= j,
    proof_invariant: r[k] == 0 →
    (∀ j : Int32, j >= 0 && j < k → noncand(a, sb, pb, t, b, j)),
    proof_invariant: (∀ j : Int32,
      j >= 0 && j < k → noncand(a, sb, pb, t, b, j)) →
    r[k] == 0,
  }
  r
}

///|
/// The summary's pick: the first slot with the smallest priority code among the candidates, or -1.
pub fn pick_slot(
  a : FixedArray[Int32],
  sb : Int32,
  pb : Int32,
  t : FixedArray[Int32],
  b : Int32,
  n : Int32,
) -> Int32 where {
  proof_require: a.length() >= 22 &&
  table_ok(t) &&
  0 <= sb &&
  0 <= pb &&
  sb + 10 < a.length() &&
  pb + 10 < a.length() &&
  0 <= b &&
  b <= 30 &&
  1 <= n &&
  n <= 5 &&
  (∀ d : Int32, d >= 0 && d <= 10 → 0 <= a[pb + d] && a[pb + d] <= 3),
  proof_ensure: res => is_pick(a, sb, pb, t, b, n, res),
  proof_ensure: res => -1 <= res && res < n,
} {
  let mut best = -1
  let mut br = 4
  for k = 0; k < n; k = k + 1 {
    let d = t[b + 1 + k]
    if a[sb + d] != 2 && a[pb + d] != 3 && (best == -1 || a[pb + d] < br) {
      best = k
      br = a[pb + d]
    }
    proof_assert cand(a, sb, pb, t, b, k) → br <= a[pb + t[b + 1 + k]]
  } where {
    proof_invariant: k >= 0 && k <= n,
    proof_invariant: -1 <= best && best < k + 1 && best < 6,
    proof_invariant: best == -1 →
    (∀ j : Int32, j >= 0 && j < k → noncand(a, sb, pb, t, b, j)),
    proof_invariant: best >= 0 → best < k,
    proof_invariant: best >= 0 → cand(a, sb, pb, t, b, best),
    proof_invariant: best >= 0 → br == a[pb + t[b + 1 + best]],
    proof_invariant: best >= 0 →
    (∀ j : Int32,
      j >= 0 && j < k && cand(a, sb, pb, t, b, j) → br <= a[pb + t[b + 1 + j]]),
    proof_invariant: best >= 0 →
    (∀ j : Int32,
      j >= 0 && j < best && cand(a, sb, pb, t, b, j) →
      a[pb + t[b + 1 + j]] > br),
  }
  best
}

///|
/// Lemma: the pick and the counts carry over to any array holding the same statuses and priorities.
pub fn lemma_pick_transfer(
  a : FixedArray[Int32],
  o : FixedArray[Int32],
  t : FixedArray[Int32],
  b0 : Int32,
  n0 : Int32,
  k0 : Int32,
  b : Int32,
  n : Int32,
  k : Int32,
) -> Unit where {
  proof_require: b0 == b && n0 == n && k0 == k,
  proof_require: is_pick(a, 0, 11, t, b0, n0, k0),
  proof_require: a.length() == 22 &&
  o.length() == 47 &&
  table_ok(t) &&
  0 <= b &&
  b <= 30 &&
  1 <= n &&
  n <= 5 &&
  (∀ d : Int32,
    d >= 0 && d <= 10 → o[3 + d] == a[d] && o[14 + d] == a[11 + d]),
  proof_ensure: is_pick(o, 3, 14, t, b, n, k),
  proof_ensure: ∀ j : Int32,
    j >= 0 && j < n → cand(o, 3, 14, t, b, j) → cand(a, 0, 11, t, b, j),
  proof_ensure: ∀ j : Int32,
    j >= 0 && j < n →
    noncand(o, 3, 14, t, b, j) →
    noncand(a, 0, 11, t, b, j),
  proof_ensure: ∀ j : Int32,
    j >= 0 && j < n → cand(a, 0, 11, t, b, j) → cand(o, 3, 14, t, b, j),
  proof_ensure: ∀ j : Int32,
    j >= 0 && j < n →
    noncand(a, 0, 11, t, b, j) →
    noncand(o, 3, 14, t, b, j),
} {
  ()
}

///|
/// Statuses (0 .. 10) then priorities (11 .. 21) of the eleven domains: the two currency domains
/// from the currency kernel, the three student domains from the figures here, the rest as given.
pub fn status_prio(
  i : FixedArray[Int32],
  s7 : Int32,
  s8 : Int32,
  s9 : Int32,
) -> FixedArray[Int32] where {
  proof_require: inputs_ok(i) &&
  1 <= s7 &&
  s7 <= 2 &&
  1 <= s8 &&
  s8 <= 2 &&
  1 <= s9 &&
  s9 <= 2,
  proof_ensure: res => res.length() == 22,
  proof_ensure: res => res[0] == i[6] && res[1] == i[7],
  proof_ensure: res => {
    ∀ d : Int32,
      d >= 2 && d <= 6 → res[d] == i[8 + d] && res[11 + d] == i[19 + d]
  },
  proof_ensure: res => {
    res[7] == s7 &&
    res[8] == s8 &&
    res[9] == s9 &&
    res[10] == i[18] &&
    res[21] == i[29]
  },
  proof_ensure: res => {
    is_prio_currency(res[11], i[6]) && is_prio_currency(res[12], i[7])
  },
  proof_ensure: res => {
    is_prio_student(res[18], s7) &&
    is_prio_student(res[19], s8) &&
    is_prio_student(res[20], s9)
  },
  proof_ensure: res => {
    ∀ d : Int32, d >= 0 && d <= 10 → 0 <= res[11 + d] && res[11 + d] <= 3
  },
} {
  let r = FixedArray::make(22, 0)
  for d = 0; d < 11; d = d + 1 {
    let st = dom_status(i, s7, s8, s9, d)
    r[d] = st
    r[11 + d] = dom_prio(i, st, d)
  } where {
    proof_invariant: d >= 0 && d <= 11 && r.length() == 22,
    proof_invariant: d > 0 → r[0] == i[6] && is_prio_currency(r[11], i[6]),
    proof_invariant: d > 1 → r[1] == i[7] && is_prio_currency(r[12], i[7]),
    proof_invariant: ∀ x : Int32,
      x >= 2 && x <= 6 && x < d → r[x] == i[8 + x] && r[11 + x] == i[19 + x],
    proof_invariant: d > 7 → r[7] == s7 && is_prio_student(r[18], s7),
    proof_invariant: d > 8 → r[8] == s8 && is_prio_student(r[19], s8),
    proof_invariant: d > 9 → r[9] == s9 && is_prio_student(r[20], s9),
    proof_invariant: d > 10 → r[10] == i[18] && r[21] == i[29],
    proof_invariant: ∀ x : Int32,
      x >= 0 && x < d → 0 <= r[11 + x] && r[11 + x] <= 3,
  }
  r
}

///|
/// Status of domain d: the currency kernel's for 0 and 1, the student figures for 7 .. 9, else as given.
pub fn dom_status(
  i : FixedArray[Int32],
  s7 : Int32,
  s8 : Int32,
  s9 : Int32,
  d : Int32,
) -> Int32 where {
  proof_require: inputs_ok(i) &&
  1 <= s7 &&
  s7 <= 2 &&
  1 <= s8 &&
  s8 <= 2 &&
  1 <= s9 &&
  s9 <= 2 &&
  0 <= d &&
  d <= 10,
  proof_ensure: res => 0 <= res && res <= 2,
  proof_ensure: res => d == 0 → res == i[6],
  proof_ensure: res => d == 1 → res == i[7],
  proof_ensure: res => d >= 2 && d <= 6 → res == i[8 + d],
  proof_ensure: res => d == 7 → res == s7,
  proof_ensure: res => d == 8 → res == s8,
  proof_ensure: res => d == 9 → res == s9,
  proof_ensure: res => d == 10 → res == i[18],
} {
  if d == 0 {
    i[6]
  } else if d == 1 {
    i[7]
  } else if d == 7 {
    s7
  } else if d == 8 {
    s8
  } else if d == 9 {
    s9
  } else {
    i[8 + d]
  }
}

///|
/// Priority of domain d with status st: currency rule for 0 and 1, student rule for 7 .. 9, else as given.
pub fn dom_prio(
  i : FixedArray[Int32],
  st : Int32,
  d : Int32,
) -> Int32 where {
  proof_require: (d >= 7 && d <= 9 → st >= 1) &&
  inputs_ok(i) &&
  0 <= st &&
  st <= 2 &&
  0 <= d &&
  d <= 10,
  proof_ensure: res => 0 <= res && res <= 3,
  proof_ensure: res => d <= 1 → is_prio_currency(res, st),
  proof_ensure: res => d >= 7 && d <= 9 → is_prio_student(res, st),
  proof_ensure: res => d >= 2 && d <= 6 → res == i[19 + d],
  proof_ensure: res => d == 10 → res == i[29],
} {
  if d <= 1 {
    prio_currency(st)
  } else if d >= 7 && d <= 9 {
    prio_student(st)
  } else {
    i[19 + d]
  }
}

///|
/// Checkride gate summary: [minimums met, ACS proficient, training domains current, count, ready].
pub fn gates(
  met : Int32,
  tot : Int32,
  prof : Int32,
  tasks : Int32,
  s7 : Int32,
  s8 : Int32,
  s9 : Int32,
) -> FixedArray[Int32] where {
  proof_require: 0 <= met && met <= tot && 0 <= prof && prof <= tasks,
  proof_ensure: res => res.length() == 5,
  proof_ensure: res => {
    is_gates(
      res[0],
      res[1],
      res[2],
      res[3],
      res[4],
      met,
      tot,
      prof,
      tasks,
      s7,
      s8,
      s9,
    )
  },
} {
  let r = FixedArray::make(5, 0)
  r[0] = if tot > 0 && met >= tot { 1 } else { 0 }
  r[1] = if tasks > 0 && prof >= tasks { 1 } else { 0 }
  r[2] = if s7 == 2 && s8 == 2 && s9 == 2 { 1 } else { 0 }
  r[3] = r[0] + r[1] + r[2]
  r[4] = if r[0] == 1 && r[1] == 1 && r[2] == 1 { 1 } else { 0 }
  r
}

///|
/// Everything, from the 34 inputs (see inputs_ok) and the phase table (see table_ok).
/// Result (47 values): 0 effective phase, 1 table row, 2 domains in the phase, 3 + d status and
/// 14 + d priority of domain d, 25 training percent, 26 training remaining tenths, 27 dual,
/// 28 solo, 29 cross-country deficits (tenths), 30 first short category, 31 pre-solo hours deficit,
/// 32 pre-solo landings deficit, 33 items needing attention, 34 summary pick slot (-1 none),
/// 35 summary pick domain (-1 none), 36 minimums gate, 37 ACS gate, 38 training gate,
/// 39 gates met, 40 ready, 41 .. 46 running candidate counts.
pub fn checked_ready(
  i : FixedArray[Int32],
  t : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: inputs_ok(i) && table_ok(t),
  proof_ensure: res => res.length() == 47,
  proof_ensure: res => is_phase(res[0], res[1], i[0], i[1]),
  proof_ensure: res => 0 <= res[1] && res[1] < 6 && res[2] == t[6 * res[1]],
  proof_ensure: res => {
    res[3] == i[6] &&
    res[4] == i[7] &&
    is_prio_currency(res[14], i[6]) &&
    is_prio_currency(res[15], i[7])
  },
  proof_ensure: res => {
    ∀ d : Int32,
      d >= 2 && d <= 6 → res[3 + d] == i[8 + d] && res[14 + d] == i[19 + d]
  },
  proof_ensure: res => res[13] == i[18] && res[24] == i[29],
  proof_ensure: res => is_training(res[10], res[25], res[26], i[1]),
  proof_ensure: res => {
    is_required(res[11], res[27], res[28], res[29], res[30], i[2], i[3], i[4])
  },
  proof_ensure: res => is_solo(res[12], res[31], res[32], i[1], i[5]),
  proof_ensure: res => {
    is_prio_student(res[21], res[10]) &&
    is_prio_student(res[22], res[11]) &&
    is_prio_student(res[23], res[12])
  },
  proof_ensure: res => is_pick(res, 3, 14, t, 6 * res[1], res[2], res[34]),
  proof_ensure: res => {
    (res[34] == -1 && res[35] == -1) ||
    (res[34] >= 0 && res[35] == t[6 * res[1] + 1 + res[34]])
  },
  proof_ensure: res => res[41] == 0 && res[33] == res[41 + res[2]],
  proof_ensure: res => {
    ∀ j : Int32,
      j >= 0 && j < res[2] →
      cand(res, 3, 14, t, 6 * res[1], j) →
      res[42 + j] - res[41 + j] == 1
  },
  proof_ensure: res => {
    ∀ j : Int32,
      j >= 0 && j < res[2] →
      noncand(res, 3, 14, t, 6 * res[1], j) →
      res[42 + j] - res[41 + j] == 0
  },
  proof_ensure: res => res[34] == -1 → res[33] == 0,
  proof_ensure: res => res[34] >= 0 → res[33] >= 1,
  proof_ensure: res => {
    is_gates(
      res[36],
      res[37],
      res[38],
      res[39],
      res[40],
      i[30],
      i[31],
      i[32],
      i[33],
      res[10],
      res[11],
      res[12],
    )
  },
} {
  let ph = phase_of(i[0], i[1])
  let b = 6 * ph[1]
  let n = row_len(t, ph[1])
  let tr = training(i[1])
  let rq = required_hours(i[2], i[3], i[4])
  let sv = solo_ready(i[1], i[5])
  let a = status_prio(i, tr[0], rq[0], sv[0])
  let k = pick_slot(a, 0, 11, t, b, n)
  let c = cand_counts(a, 0, 11, t, b, n)
  let g = gates(i[30], i[31], i[32], i[33], tr[0], rq[0], sv[0])
  assemble(t, ph, n, a, k, c, figs8(tr, rq, sv), g)
}

///|
/// The last step of checked_ready, kept apart so its proof sees only what it needs: packs the parts
/// and carries the summary pick and the candidate counts over to the result.
pub fn assemble(
  t : FixedArray[Int32],
  ph : FixedArray[Int32],
  n : Int32,
  a : FixedArray[Int32],
  k : Int32,
  c : FixedArray[Int32],
  fg : FixedArray[Int32],
  g : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: table_ok(t) &&
  ph.length() == 2 &&
  0 <= ph[1] &&
  ph[1] < 6 &&
  n == t[6 * ph[1]] &&
  1 <= n &&
  n <= 5 &&
  a.length() == 22 &&
  fg.length() == 8 &&
  g.length() == 5 &&
  c.length() == 6 &&
  -1 <= k &&
  k < n &&
  is_pick(a, 0, 11, t, 6 * ph[1], n, k),
  proof_require: ∀ j : Int32,
    j >= 0 && j < n → is_cand_ind(c[j + 1] - c[j], a, 0, 11, t, 6 * ph[1], j),
  proof_require: ∀ d : Int32,
    d >= 0 && d <= 10 → 0 <= a[11 + d] && a[11 + d] <= 3,
  proof_ensure: res => res.length() == 47,
  proof_ensure: res => res[0] == ph[0] && res[1] == ph[1] && res[2] == n,
  proof_ensure: res => 0 <= res[1] && res[1] < 6 && res[2] == t[6 * res[1]],
  proof_ensure: res => ∀ x : Int32, x >= 0 && x < 22 → res[3 + x] == a[x],
  proof_ensure: res => ∀ x : Int32, x >= 0 && x < 8 → res[25 + x] == fg[x],
  proof_ensure: res => ∀ x : Int32, x >= 0 && x < 5 → res[36 + x] == g[x],
  proof_ensure: res => res[33] == c[n] && res[34] == k,
  proof_ensure: res => ∀ x : Int32, x >= 0 && x < 6 → res[41 + x] == c[x],
  proof_ensure: res => is_pick(res, 3, 14, t, 6 * res[1], res[2], res[34]),
  proof_ensure: res => {
    (res[34] == -1 && res[35] == -1) ||
    (res[34] >= 0 && res[35] == t[6 * res[1] + 1 + res[34]])
  },
  proof_ensure: res => {
    ∀ j : Int32,
      j >= 0 && j < res[2] →
      cand(res, 3, 14, t, 6 * res[1], j) →
      res[42 + j] - res[41 + j] == 1
  },
  proof_ensure: res => {
    ∀ j : Int32,
      j >= 0 && j < res[2] →
      noncand(res, 3, 14, t, 6 * res[1], j) →
      res[42 + j] - res[41 + j] == 0
  },
} {
  let b = 6 * ph[1]
  let dom = if k >= 0 { t[b + 1 + k] } else { -1 }
  let p = pack(three(ph[0], ph[1], n), a, fg, three(c[n], k, dom), g, c)
  proof_assert p[34] == k
  proof_assert p[1] == ph[1] && p[2] == n
  proof_assert b == 6 * p[1]
  lemma_pick_transfer(a, p, t, b, n, k, 6 * p[1], p[2], p[34])
  lemma_row(t, n, ph[1], p[1])
  p
}

///|
/// Lemma: the row length read through equal row indexes is the same.
pub fn lemma_row(
  t : FixedArray[Int32],
  n : Int32,
  c1 : Int32,
  c2 : Int32,
) -> Unit where {
  proof_require: t.length() == 36 &&
  0 <= c1 &&
  c1 < 6 &&
  c1 == c2 &&
  n == t[6 * c1],
  proof_ensure: n == t[6 * c2],
} {
  ()
}

///|
/// The training, required-hours and pre-solo figures, in result order (slots 25 .. 32).
pub fn figs8(
  tr : FixedArray[Int32],
  rq : FixedArray[Int32],
  sv : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: tr.length() == 3 && rq.length() == 5 && sv.length() == 3,
  proof_ensure: res => res.length() == 8,
  proof_ensure: res => res[0] == tr[1] && res[1] == tr[2],
  proof_ensure: res => {
    res[2] == rq[1] && res[3] == rq[2] && res[4] == rq[3] && res[5] == rq[4]
  },
  proof_ensure: res => res[6] == sv[1] && res[7] == sv[2],
} {
  let r = FixedArray::make(8, 0)
  r[0] = tr[1]
  r[1] = tr[2]
  r[2] = rq[1]
  r[3] = rq[2]
  r[4] = rq[3]
  r[5] = rq[4]
  r[6] = sv[1]
  r[7] = sv[2]
  r
}

///|
/// Three values in a fresh array.
pub fn three(
  x : Int32,
  y : Int32,
  z : Int32,
) -> FixedArray[Int32] where {
  proof_ensure: res => {
    res.length() == 3 && res[0] == x && res[1] == y && res[2] == z
  },
} {
  let r = FixedArray::make(3, 0)
  r[0] = x
  r[1] = y
  r[2] = z
  r
}

///|
/// The 47-value result from its parts: hd -> 0 .. 2, sp -> 3 .. 24, fg -> 25 .. 32, tl -> 33 .. 35,
/// g -> 36 .. 40, c -> 41 .. 46.
pub fn pack(
  hd : FixedArray[Int32],
  sp : FixedArray[Int32],
  fg : FixedArray[Int32],
  tl : FixedArray[Int32],
  g : FixedArray[Int32],
  c : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: hd.length() == 3 &&
  sp.length() == 22 &&
  fg.length() == 8 &&
  tl.length() == 3 &&
  g.length() == 5 &&
  c.length() == 6,
  proof_ensure: res => res.length() == 47,
  proof_ensure: res => ∀ x : Int32, x >= 0 && x < 3 → res[x] == hd[x],
  proof_ensure: res => ∀ x : Int32, x >= 0 && x < 22 → res[3 + x] == sp[x],
  proof_ensure: res => ∀ x : Int32, x >= 0 && x < 8 → res[25 + x] == fg[x],
  proof_ensure: res => ∀ x : Int32, x >= 0 && x < 3 → res[33 + x] == tl[x],
  proof_ensure: res => ∀ x : Int32, x >= 0 && x < 5 → res[36 + x] == g[x],
  proof_ensure: res => ∀ x : Int32, x >= 0 && x < 6 → res[41 + x] == c[x],
} {
  let r = FixedArray::make(47, 0)
  for k = 0; k < 3; k = k + 1 {
    r[k] = hd[k]
  } where {
    proof_invariant: k >= 0 && k <= 3 && r.length() == 47,
    proof_invariant: ∀ x : Int32, x >= 0 && x < k → r[x] == hd[x],
  }
  for k = 0; k < 22; k = k + 1 {
    r[3 + k] = sp[k]
  } where {
    proof_invariant: k >= 0 && k <= 22 && r.length() == 47,
    proof_invariant: ∀ x : Int32, x >= 0 && x < 3 → r[x] == hd[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < k → r[3 + x] == sp[x],
  }
  for k = 0; k < 8; k = k + 1 {
    r[25 + k] = fg[k]
  } where {
    proof_invariant: k >= 0 && k <= 8 && r.length() == 47,
    proof_invariant: ∀ x : Int32, x >= 0 && x < 3 → r[x] == hd[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < 22 → r[3 + x] == sp[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < k → r[25 + x] == fg[x],
  }
  for k = 0; k < 3; k = k + 1 {
    r[33 + k] = tl[k]
  } where {
    proof_invariant: k >= 0 && k <= 3 && r.length() == 47,
    proof_invariant: ∀ x : Int32, x >= 0 && x < 3 → r[x] == hd[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < 22 → r[3 + x] == sp[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < 8 → r[25 + x] == fg[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < k → r[33 + x] == tl[x],
  }
  for k = 0; k < 5; k = k + 1 {
    r[36 + k] = g[k]
  } where {
    proof_invariant: k >= 0 && k <= 5 && r.length() == 47,
    proof_invariant: ∀ x : Int32, x >= 0 && x < 3 → r[x] == hd[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < 22 → r[3 + x] == sp[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < 8 → r[25 + x] == fg[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < 3 → r[33 + x] == tl[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < k → r[36 + x] == g[x],
  }
  for k = 0; k < 6; k = k + 1 {
    r[41 + k] = c[k]
  } where {
    proof_invariant: k >= 0 && k <= 6 && r.length() == 47,
    proof_invariant: ∀ x : Int32, x >= 0 && x < 3 → r[x] == hd[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < 22 → r[3 + x] == sp[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < 8 → r[25 + x] == fg[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < 3 → r[33 + x] == tl[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < 5 → r[36 + x] == g[x],
    proof_invariant: ∀ x : Int32, x >= 0 && x < k → r[41 + x] == c[x],
  }
  r
}

///|
/// Lemma: logging more never lowers a training domain. With more total, dual, solo and
/// cross-country time and more day landings, each of the three student domains' status never goes
/// down and no deficit grows. (Percent monotonicity is tested, not proven: nonlinear for Z3.)
pub fn lemma_student_monotone(
  t1 : Int32,
  t2 : Int32,
  a1 : FixedArray[Int32],
  a2 : FixedArray[Int32],
  q1 : FixedArray[Int32],
  q2 : FixedArray[Int32],
  s1 : FixedArray[Int32],
  s2 : FixedArray[Int32],
  dual1 : Int32,
  dual2 : Int32,
  solo1 : Int32,
  solo2 : Int32,
  xc1 : Int32,
  xc2 : Int32,
  l1 : Int32,
  l2 : Int32,
) -> Unit where {
  proof_require: a1.length() == 3 &&
  a2.length() == 3 &&
  q1.length() == 5 &&
  q2.length() == 5 &&
  s1.length() == 3 &&
  s2.length() == 3 &&
  t1 <= t2 &&
  dual1 <= dual2 &&
  solo1 <= solo2 &&
  xc1 <= xc2 &&
  l1 <= l2 &&
  is_training(a1[0], a1[1], a1[2], t1) &&
  is_training(a2[0], a2[1], a2[2], t2) &&
  is_required(q1[0], q1[1], q1[2], q1[3], q1[4], dual1, solo1, xc1) &&
  is_required(q2[0], q2[1], q2[2], q2[3], q2[4], dual2, solo2, xc2) &&
  is_solo(s1[0], s1[1], s1[2], t1, l1) &&
  is_solo(s2[0], s2[1], s2[2], t2, l2),
  proof_ensure: a1[0] <= a2[0] && a2[2] <= a1[2],
  proof_ensure: q1[0] <= q2[0] &&
  q2[1] <= q1[1] &&
  q2[2] <= q1[2] &&
  q2[3] <= q1[3],
  proof_ensure: s1[0] <= s2[0] && s2[1] <= s1[1] && s2[2] <= s1[2],
} {
  ()
}

///|
/// Lemma: the gates never close when things improve. More requirements met (out of the same
/// number), more ACS tasks proficient (out of the same table) and training statuses that only go
/// up never lower a gate, the gate count or ready.
pub fn lemma_gates_monotone(
  g : FixedArray[Int32],
  h : FixedArray[Int32],
  met1 : Int32,
  met2 : Int32,
  tot : Int32,
  prof1 : Int32,
  prof2 : Int32,
  tasks : Int32,
  a7 : Int32,
  b7 : Int32,
  a8 : Int32,
  b8 : Int32,
  a9 : Int32,
  b9 : Int32,
) -> Unit where {
  proof_require: g.length() == 5 &&
  h.length() == 5 &&
  met1 <= met2 &&
  prof1 <= prof2 &&
  1 <= a7 &&
  a7 <= b7 &&
  b7 <= 2 &&
  1 <= a8 &&
  a8 <= b8 &&
  b8 <= 2 &&
  1 <= a9 &&
  a9 <= b9 &&
  b9 <= 2 &&
  is_gates(g[0], g[1], g[2], g[3], g[4], met1, tot, prof1, tasks, a7, a8, a9) &&
  is_gates(h[0], h[1], h[2], h[3], h[4], met2, tot, prof2, tasks, b7, b8, b9),
  proof_ensure: g[0] <= h[0] &&
  g[1] <= h[1] &&
  g[2] <= h[2] &&
  g[3] <= h[3] &&
  g[4] <= h[4],
} {
  ()
}
