///|
/// Prototype computation, not an FAA determination. ACS progress for the student record: a task
/// mark is 0 not started, 1 introduced, 2 proficient; the ACS table (areas and tasks) is data
/// held in JS and checked against the published task list by tests. This kernel is generic over
/// any table of up to 64 tasks in up to 16 non-empty areas. Counts, area completion, whole-percent
/// ratios (in integers) and the disclosure mask are machine-proven; the table itself and turning
/// stored marks into 0 / 1 / 2 happen in the JS adapter and are tested, not proven.

///|
/// Running counts of tasks marked v: res[k] = number of i < k with a[i] == v.
pub fn prefix_ind(
  a : FixedArray[Int32],
  v : Int32,
) -> FixedArray[Int32] where {
  proof_require: marks_ok(a) && 0 <= v && v <= 2,
  proof_ensure: res => is_prefix_ind(a, res, v),
  proof_ensure: res => {
    ∀ i : Int32, i >= 0 && i <= 64 → 0 <= res[i] && res[i] <= i
  },
} {
  let p = FixedArray::make(65, 0)
  for k = 0; k < 64; k = k + 1 {
    p[k + 1] = p[k] + (if a[k] == v { 1 } else { 0 })
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: p.length() == 65 && p[0] == 0,
    proof_invariant: ∀ i : Int32,
      i >= 0 && i < k → is_ind(p[i + 1] - p[i], a[i], v),
    proof_invariant: ∀ i : Int32, i >= 0 && i <= k → 0 <= p[i] && p[i] <= i,
  }
  p
}

///|
/// Lemma: every task has exactly one status, so the three counts always add up to the tasks seen.
pub fn lemma_partition(
  a : FixedArray[Int32],
  p0 : FixedArray[Int32],
  p1 : FixedArray[Int32],
  p2 : FixedArray[Int32],
) -> Unit where {
  proof_require: marks_ok(a) &&
  is_prefix_ind(a, p0, 0) &&
  is_prefix_ind(a, p1, 1) &&
  is_prefix_ind(a, p2, 2),
  proof_ensure: ∀ i : Int32, i >= 0 && i <= 64 → p0[i] + p1[i] + p2[i] == i,
} {
  for k = 0; k < 64; k = k + 1 {
    proof_assert p0[k + 1] - p0[k] + (p1[k + 1] - p1[k]) + (p2[k + 1] - p2[k]) ==
      1
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: ∀ i : Int32,
      i >= 0 && i <= k → p0[i] + p1[i] + p2[i] == i,
  }
}

///|
/// Lemma: counts over any range lo .. hi - 1 are between 0 and the number of tasks in it.
pub fn lemma_range(
  a : FixedArray[Int32],
  p : FixedArray[Int32],
  v : Int32,
  lo : Int32,
  hi : Int32,
) -> Unit where {
  proof_require: marks_ok(a) &&
  is_prefix_ind(a, p, v) &&
  0 <= lo &&
  lo <= hi &&
  hi <= 64,
  proof_ensure: 0 <= p[hi] - p[lo] && p[hi] - p[lo] <= hi - lo,
} {
  for k = lo; k < hi; k = k + 1 {
    proof_assert is_ind(p[k + 1] - p[k], a[k], v)
  } where {
    proof_invariant: k >= lo && k <= hi,
    proof_invariant: 0 <= p[k] - p[lo] && p[k] - p[lo] <= k - lo,
  }
}

///|
/// Area complete: 1 exactly when every task in lo .. hi - 1 is proficient (count == size).
pub fn area_complete(
  a : FixedArray[Int32],
  p2 : FixedArray[Int32],
  lo : Int32,
  hi : Int32,
) -> Int32 where {
  proof_require: marks_ok(a) &&
  is_prefix_ind(a, p2, 2) &&
  0 <= lo &&
  lo < hi &&
  hi <= 64,
  proof_ensure: res => is_complete(a, lo, hi, res),
  proof_ensure: res => res == 1 → p2[hi] - p2[lo] == hi - lo,
  proof_ensure: res => p2[hi] - p2[lo] == hi - lo → res == 1,
} {
  for k = lo; k < hi; k = k + 1 {
    proof_assert is_ind(p2[k + 1] - p2[k], a[k], 2)
  } where {
    proof_invariant: k >= lo && k <= hi,
    proof_invariant: 0 <= p2[k] - p2[lo] && p2[k] - p2[lo] <= k - lo,
    proof_invariant: p2[k] - p2[lo] == k - lo →
    (∀ j : Int32, lo <= j && j < k → a[j] == 2),
    proof_invariant: (∀ j : Int32, lo <= j && j < k → a[j] == 2) →
    p2[k] - p2[lo] == k - lo,
  }
  if p2[hi] - p2[lo] == hi - lo {
    1
  } else {
    0
  }
}

///|
/// Whole-percent ratio c / t, nearest, halves up, 100 once c == t.
pub fn ratio_pct(
  c : Int32,
  t : Int32,
) -> Int32 where {
  proof_require: 0 < t && t <= 64 && 0 <= c && c <= t,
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
/// One area: [proficient, introduced, tasks, complete, percent] for the tasks lo .. hi - 1.
pub fn area_slot(
  marks : FixedArray[Int32],
  p0 : FixedArray[Int32],
  p1 : FixedArray[Int32],
  p2 : FixedArray[Int32],
  lo : Int32,
  hi : Int32,
) -> FixedArray[Int32] where {
  proof_require: marks_ok(marks) &&
  is_prefix_ind(marks, p0, 0) &&
  is_prefix_ind(marks, p1, 1) &&
  is_prefix_ind(marks, p2, 2) &&
  (∀ i : Int32, i >= 0 && i <= 64 → p0[i] + p1[i] + p2[i] == i) &&
  0 <= lo &&
  lo < hi &&
  hi <= 64,
  proof_ensure: res => res.length() == 5,
  proof_ensure: res => {
    figs_ok(res[0], res[1], res[2], res[3], res[4], marks, lo, hi)
  },
  proof_ensure: res => res[0] == p2[hi] - p2[lo] && res[1] == p1[hi] - p1[lo],
} {
  lemma_range(marks, p0, 0, lo, hi)
  lemma_range(marks, p1, 1, lo, hi)
  lemma_range(marks, p2, 2, lo, hi)
  let comp = area_complete(marks, p2, lo, hi)
  let c2 = p2[hi] - p2[lo]
  let c1 = p1[hi] - p1[lo]
  let r = FixedArray::make(5, 0)
  r[0] = c2
  r[1] = c1
  r[2] = hi - lo
  r[3] = comp
  r[4] = ratio_pct(c2, hi - lo)
  r
}

///|
/// Everything the record shows, for a table of na areas over starts[na] tasks. Result (86 values):
///   0 not started, 1 introduced, 2 proficient, 3 tasks, 4 percent proficient (nearest, halves up),
///   5 areas complete, then per area i, column-major: proficient at 6 + i, introduced at 22 + i,
///   tasks at 38 + i, complete (1 / 0) at 54 + i, percent proficient at 70 + i; unused area slots are 0.
/// Proves: the three counts add up to the tasks; every area slot is consistent (counts within the
/// area, an area is complete exactly when all of its tasks are proficient, percent is the exact
/// integer ratio); unused slots are zero; the complete-area count is na exactly when every area is.
pub fn checked_acs(
  marks : FixedArray[Int32],
  starts : FixedArray[Int32],
  na : Int32,
) -> FixedArray[Int32] where {
  proof_require: marks_ok(marks) && starts_ok(starts, na),
  proof_ensure: res => res.length() == 86,
  proof_ensure: res => res[3] == starts[na] && 1 <= res[3] && res[3] <= 64,
  proof_ensure: res => 0 <= res[0] && 0 <= res[1] && 0 <= res[2],
  proof_ensure: res => res[0] + res[1] + res[2] == res[3],
  proof_ensure: res => is_pct(res[4], res[3], res[2]),
  proof_ensure: res => 0 <= res[5] && res[5] <= na,
  proof_ensure: res => {
    ∀ i : Int32, i >= 0 && i < na → slot_ok(res, marks, starts, i)
  },
  proof_ensure: res => ∀ i : Int32, i >= na && i < 16 → slot_zero(res, i),
  proof_ensure: res => {
    res[5] == na → (∀ i : Int32, i >= 0 && i < na → res[54 + i] == 1)
  },
  proof_ensure: res => {
    (∀ i : Int32, i >= 0 && i < na → res[54 + i] == 1) → res[5] == na
  },
} {
  let p0 = prefix_ind(marks, 0)
  let p1 = prefix_ind(marks, 1)
  let p2 = prefix_ind(marks, 2)
  lemma_partition(marks, p0, p1, p2)
  let nt = starts[na]
  let out = FixedArray::make(86, 0)
  out[0] = p0[nt]
  out[1] = p1[nt]
  out[2] = p2[nt]
  out[3] = nt
  out[4] = ratio_pct(p2[nt], nt)
  for a = 0; a < na; a = a + 1 {
    let s = area_slot(marks, p0, p1, p2, starts[a], starts[a + 1])
    proof_assert ∀ i : Int32, i > a && i < 16 → slot_zero(out, i)
    proof_assert figs_ok(
      s[0],
      s[1],
      s[2],
      s[3],
      s[4],
      marks,
      starts[a],
      starts[a + 1],
    )
    out[6 + a] = s[0]
    out[22 + a] = s[1]
    out[38 + a] = s[2]
    out[54 + a] = s[3]
    out[70 + a] = s[4]
    proof_assert out[6 + a] == s[0] &&
      out[22 + a] == s[1] &&
      out[38 + a] == s[2] &&
      out[54 + a] == s[3] &&
      out[70 + a] == s[4]
    proof_assert slot_ok(out, marks, starts, a)
    proof_assert ∀ i : Int32, i > a && i < 16 → out[6 + i] == 0
    proof_assert ∀ i : Int32, i > a && i < 16 → out[22 + i] == 0
    proof_assert ∀ i : Int32, i > a && i < 16 → out[38 + i] == 0
    proof_assert ∀ i : Int32, i > a && i < 16 → out[54 + i] == 0
    proof_assert ∀ i : Int32, i > a && i < 16 → out[70 + i] == 0
    proof_assert ∀ i : Int32, i > a && i < 16 → slot_zero(out, i)
  } where {
    proof_invariant: a >= 0 && a <= na,
    proof_invariant: out.length() == 86,
    proof_invariant: out[3] == nt &&
    out[2] == p2[nt] &&
    out[1] == p1[nt] &&
    out[0] == p0[nt],
    proof_invariant: is_pct(out[4], out[3], out[2]),
    proof_invariant: ∀ i : Int32,
      i >= 0 && i < a → slot_ok(out, marks, starts, i),
    proof_invariant: ∀ i : Int32, i >= a && i < 16 → slot_zero(out, i),
  }
  let mut ncomp = 0
  for a = 0; a < na; a = a + 1 {
    if out[54 + a] == 1 {
      ncomp = ncomp + 1
    }
  } where {
    proof_invariant: a >= 0 && a <= na,
    proof_invariant: out.length() == 86,
    proof_invariant: 0 <= ncomp && ncomp <= a,
    proof_invariant: ncomp == a →
    (∀ i : Int32, i >= 0 && i < a → out[54 + i] == 1),
    proof_invariant: (∀ i : Int32, i >= 0 && i < a → out[54 + i] == 1) →
    ncomp == a,
  }
  out[5] = ncomp
  out
}

///|
/// Disclosure mask: only what the student ticked leaves, everything else is 0.
pub fn mask_figures(
  vals : FixedArray[Int32],
  sel : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: vals.length() == 86 &&
  sel.length() == 86 &&
  (∀ i : Int32, i >= 0 && i < 86 → 0 <= sel[i] && sel[i] <= 1),
  proof_ensure: res => res.length() == 86,
  proof_ensure: res => {
    ∀ i : Int32, i >= 0 && i < 86 → is_mask(res[i], vals[i], sel[i])
  },
} {
  let out = FixedArray::make(86, 0)
  for k = 0; k < 86; k = k + 1 {
    if sel[k] == 1 {
      out[k] = vals[k]
    }
  } where {
    proof_invariant: k >= 0 && k <= 86,
    proof_invariant: out.length() == 86,
    proof_invariant: ∀ i : Int32,
      i >= 0 && i < k → is_mask(out[i], vals[i], sel[i]),
    proof_invariant: ∀ i : Int32, i >= k && i < 86 → out[i] == 0,
  }
  out
}

///|
/// Lemma: nothing unticked can influence what is shared. Two figure vectors that agree on the
/// ticked positions give the same masked result.
pub fn lemma_mask_independent(
  v1 : FixedArray[Int32],
  v2 : FixedArray[Int32],
  sel : FixedArray[Int32],
  r1 : FixedArray[Int32],
  r2 : FixedArray[Int32],
) -> Unit where {
  proof_require: v1.length() == 86 &&
  v2.length() == 86 &&
  sel.length() == 86 &&
  r1.length() == 86 &&
  r2.length() == 86 &&
  (∀ i : Int32, i >= 0 && i < 86 → is_mask(r1[i], v1[i], sel[i])) &&
  (∀ i : Int32, i >= 0 && i < 86 → is_mask(r2[i], v2[i], sel[i])) &&
  (∀ i : Int32, i >= 0 && i < 86 → sel[i] == 1 → v1[i] == v2[i]),
  proof_ensure: ∀ i : Int32, i >= 0 && i < 86 → r1[i] == r2[i],
} {
  ()
}

///|
/// Lemma: marking never lowers any figure. If every task mark in b is at least the mark in a
/// (a task can be introduced, then made proficient, never the other way), then the proficient
/// count never falls, the not-started count never rises, and an area that was complete stays complete.
/// (The introduced-only count can fall when a task is promoted to proficient, by design; the
/// started count, introduced or proficient, never falls.)
pub fn lemma_mark_monotone(
  a : FixedArray[Int32],
  b : FixedArray[Int32],
  pa0 : FixedArray[Int32],
  pb0 : FixedArray[Int32],
  pa2 : FixedArray[Int32],
  pb2 : FixedArray[Int32],
) -> Unit where {
  proof_require: marks_ok(a) &&
  marks_ok(b) &&
  (∀ i : Int32, i >= 0 && i < 64 → a[i] <= b[i]) &&
  is_prefix_ind(a, pa0, 0) &&
  is_prefix_ind(b, pb0, 0) &&
  is_prefix_ind(a, pa2, 2) &&
  is_prefix_ind(b, pb2, 2),
  proof_ensure: ∀ i : Int32, i >= 0 && i <= 64 → pa2[i] <= pb2[i],
  proof_ensure: ∀ i : Int32, i >= 0 && i <= 64 → pb0[i] <= pa0[i],
} {
  for k = 0; k < 64; k = k + 1 {
    proof_assert is_ind(pa2[k + 1] - pa2[k], a[k], 2)
    proof_assert is_ind(pb2[k + 1] - pb2[k], b[k], 2)
    proof_assert is_ind(pa0[k + 1] - pa0[k], a[k], 0)
    proof_assert is_ind(pb0[k + 1] - pb0[k], b[k], 0)
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: ∀ i : Int32, i >= 0 && i <= k → pa2[i] <= pb2[i],
    proof_invariant: ∀ i : Int32, i >= 0 && i <= k → pb0[i] <= pa0[i],
  }
}

///|
/// Lemma: a complete area stays complete when marks only go up.
pub fn lemma_complete_monotone(
  a : FixedArray[Int32],
  b : FixedArray[Int32],
  lo : Int32,
  hi : Int32,
  fa : Int32,
  fb : Int32,
) -> Unit where {
  proof_require: marks_ok(a) &&
  marks_ok(b) &&
  0 <= lo &&
  lo < hi &&
  hi <= 64 &&
  (∀ i : Int32, i >= 0 && i < 64 → a[i] <= b[i]) &&
  is_complete(a, lo, hi, fa) &&
  is_complete(b, lo, hi, fb),
  proof_ensure: fa == 1 → fb == 1,
} {
  ()
}
