///|
/// Prototype computation, not an FAA determination. 90-day takeoff/landing recency
/// (14 CFR 61.57(a) day / 61.57(b) night full-stop style logic) over a fixed 91-day
/// window of per-day landing buckets. The same kernel runs twice: once on day landings,
/// once on night full-stop landings. Which landings qualify, and the date -> bucket
/// conversion, are decided by the JS adapter (tested, not proven).

///|
/// Running sums of the window: res[k] = landings in the k most recent days.
pub fn prefix_sums(
  a : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: buckets_ok(a),
  proof_ensure: res => is_prefix(a, res),
  proof_ensure: res => {
    ∀ i : Int32, i >= 0 && i <= 91 → 0 <= res[i] && res[i] <= 10000 * i
  },
  proof_ensure: res => nondecr(res),
} {
  let p = FixedArray::make(92, 0)
  for k = 0; k < 91; k = k + 1 {
    p[k + 1] = p[k] + a[k]
  } where {
    proof_invariant: k >= 0 && k <= 91,
    proof_invariant: p.length() == 92 && p[0] == 0,
    proof_invariant: ∀ i : Int32, i >= 0 && i < k → p[i + 1] == p[i] + a[i],
    proof_invariant: ∀ i : Int32,
      i >= 0 && i <= k → 0 <= p[i] && p[i] <= 10000 * i,
    proof_invariant: ∀ i : Int32,
      ∀ j : Int32, i >= 0 && i <= j && j <= k → p[i] <= p[j],
    proof_reasoning: "p[k + 1] is written from p[k] + a[k] with a[k] >= 0, so the prefix [0, k + 1] keeps the recurrence, the bounds and stays non-decreasing.",
  }
  p
}

///|
/// Total qualifying landings in the 91-day window, accumulated independently of the
/// running-sum array and proven equal to the sum a[0] + ... + a[90] (= p[91]).
pub fn landings_in_window(
  a : FixedArray[Int32],
  p : FixedArray[Int32],
) -> Int32 where {
  proof_require: buckets_ok(a) && is_prefix(a, p),
  proof_ensure: res => res == p[91] && 0 <= res && res <= 910000,
} {
  let mut acc = 0
  for k = 0; k < 91; k = k + 1 {
    acc = acc + a[k]
  } where {
    proof_invariant: k >= 0 && k <= 91,
    proof_invariant: acc == p[k],
    proof_invariant: 0 <= acc && acc <= 10000 * k,
  }
  acc
}

///|
/// Age (days before today) of the third most recent qualifying landing, or -1 when the
/// window holds fewer than three.
pub fn third_recent_age(
  p : FixedArray[Int32],
) -> Int32 where {
  proof_require: p.length() == 92 && nondecr(p),
  proof_ensure: res => is_third_age(p, res),
} {
  let mut g = -1
  for k = 0; k < 91; k = k + 1 {
    if g == -1 && p[k + 1] >= 3 {
      g = k
    }
  } where {
    proof_invariant: k >= 0 && k <= 91,
    proof_invariant: g == -1 || (g >= 0 && g < k),
    proof_invariant: g == -1 →
    (∀ j : Int32, j >= 0 && j < k → p[j + 1] < 3),
    proof_invariant: g >= 0 → p[g + 1] >= 3,
    proof_invariant: g >= 0 →
    (∀ j : Int32, j >= 0 && j < g → p[j + 1] < 3),
    proof_reasoning: "g is set once, at the first age whose running sum reaches 3, and never overwritten.",
  }
  g
}

///|
/// Current iff at least three qualifying landings fall in the window.
pub fn is_current(
  count : Int32,
) -> Bool where {
  proof_require: 0 <= count,
  proof_ensure: res => res == (count >= 3),
} {
  count >= 3
}

///|
/// Days of currency left after today: the third most recent landing (age g) leaves the
/// window after day (today - g) + 90.
pub fn days_left(
  g : Int32,
) -> Int32 where {
  proof_require: g >= 0 && g <= 90,
  proof_ensure: res => res == 90 - g && 0 <= res && res <= 90,
} {
  90 - g
}

///|
/// Last day (integer day number) on which the current landings still give currency:
/// exactly 90 days after the day of the third most recent qualifying landing.
pub fn expiry_day(
  today : Int32,
  g : Int32,
) -> Int32 where {
  proof_require: day_ok(today) && g >= 0 && g <= 90,
  proof_ensure: res => {
    res == today - g + 90 && res >= today && res <= today + 90
  },
} {
  today - g + 90
}

///|
/// 2 = current (> 14 days left), 1 = current, expiring within 14 days, 0 = not current.
pub fn currency_status(
  count : Int32,
  g : Int32,
) -> Int32 where {
  proof_require: 0 <= count &&
  g >= -1 &&
  g <= 90 &&
  status_pre_a(count, g) &&
  status_pre_b(count, g),
  proof_ensure: res => is_status(count, g, res),
  proof_ensure: res => (res >= 1) == (count >= 3),
} {
  if count < 3 {
    0
  } else if g < 76 {
    2
  } else {
    1
  }
}

///|
/// Lemma: "g < 76" in is_status is exactly "more than 14 days left" (days left = 90 - g).
pub fn lemma_status_threshold(
  g : Int32,
) -> Unit where {
  proof_require: g >= 0 && g <= 90,
  proof_ensure: (g < 76) == (90 - g > 14),
} {
  ()
}

///|
/// Lemma: the third-age result agrees with the count (g >= 0 <=> count >= 3).
pub fn lemma_age_iff_current(
  p : FixedArray[Int32],
  g : Int32,
) -> Unit where {
  proof_require: nondecr(p) && is_third_age(p, g),
  proof_ensure: (g >= 0) == (p[91] >= 3),
} {
  ()
}

///|
/// Lemma: currency holds on every day from today through the expiry day (the third most
/// recent landing is still within its 90 days) and is gone the day after.
pub fn lemma_expiry_window(
  today : Int32,
  g : Int32,
  t : Int32,
) -> Unit where {
  proof_require: day_ok(today) && g >= 0 && g <= 90 && t >= today,
  proof_require: t <= today + 1000,
  proof_ensure: t <= today - g + 90 → t - (today - g) <= 90,
  proof_ensure: t > today - g + 90 → t - (today - g) > 90,
} {
  ()
}

///|
/// Lemma: more landings on any day (b[i] >= a[i] everywhere) never lower a running sum.
pub fn lemma_prefix_monotone(
  a : FixedArray[Int32],
  b : FixedArray[Int32],
  pa : FixedArray[Int32],
  pb : FixedArray[Int32],
) -> Unit where {
  proof_require: buckets_ok(a) &&
  buckets_ok(b) &&
  is_prefix(a, pa) &&
  is_prefix(b, pb) &&
  (∀ i : Int32, i >= 0 && i < 91 → a[i] <= b[i]),
  proof_ensure: pointwise_le(pa, pb),
} {
  for k = 0; k < 91; k = k + 1 {
    proof_assert pa[k + 1] == pa[k] + a[k]
    proof_assert pb[k + 1] == pb[k] + b[k]
    proof_assert pa[k + 1] <= pb[k + 1]
  } where {
    proof_invariant: k >= 0 && k <= 91,
    proof_invariant: ∀ i : Int32, i >= 0 && i <= k → pa[i] <= pb[i],
  }
}

///|
/// Lemma: with more landings the third most recent one is never older, so currency never
/// starts later and never expires earlier.
pub fn lemma_third_age_monotone(
  pa : FixedArray[Int32],
  pb : FixedArray[Int32],
  ga : Int32,
  gb : Int32,
) -> Unit where {
  proof_require: pointwise_le(pa, pb) &&
  nondecr(pa) &&
  nondecr(pb) &&
  is_third_age(pa, ga) &&
  is_third_age(pb, gb),
  proof_ensure: ga >= 0 → gb >= 0 && gb <= ga,
} {
  ()
}

///|
/// Lemma: status (0 < 1 < 2) never drops when the count rises and the third age shrinks.
pub fn lemma_status_monotone(
  ca : Int32,
  cb : Int32,
  ga : Int32,
  gb : Int32,
  sa : Int32,
  sb : Int32,
) -> Unit where {
  proof_require: 0 <= ca &&
  ca <= cb &&
  (ca >= 3 → gb >= 0 && gb <= ga) &&
  is_status(ca, ga, sa) &&
  is_status(cb, gb, sb),
  proof_ensure: sa <= sb,
} {
  ()
}

///|
/// End-to-end monotonicity: for any two windows where b has at least as many qualifying
/// landings as a on every day (e.g. b = a plus one more landing), the full kernel
/// pipeline gives b a status, count and days-left no lower than a's. Returns sb - sa.
pub fn lemma_more_landings_never_less_current(
  a : FixedArray[Int32],
  b : FixedArray[Int32],
) -> Int32 where {
  proof_require: buckets_ok(a) &&
  buckets_ok(b) &&
  (∀ i : Int32, i >= 0 && i < 91 → a[i] <= b[i]),
  proof_ensure: res => res >= 0,
} {
  let pa = prefix_sums(a)
  let pb = prefix_sums(b)
  lemma_prefix_monotone(a, b, pa, pb)
  let ca = landings_in_window(a, pa)
  let cb = landings_in_window(b, pb)
  let ga = third_recent_age(pa)
  let gb = third_recent_age(pb)
  lemma_age_iff_current(pa, ga)
  lemma_age_iff_current(pb, gb)
  lemma_third_age_monotone(pa, pb, ga, gb)
  let sa = currency_status(ca, ga)
  let sb = currency_status(cb, gb)
  lemma_status_monotone(ca, cb, ga, gb, sa, sb)
  sb - sa
}
