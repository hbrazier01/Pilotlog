///|
/// Prototype computation, not an FAA determination. Logbook totals over a fixed chunk of
/// 64 entries, in exact integers (tenths of an hour, or plain counts). The same prefix-sum
/// kernel serves every column; first_invalid and checked_chunk prove that per-entry rules
/// carry over into the totals. Combining chunks (any number of entries) happens in the JS
/// adapter and is tested, not proven.

///|
/// Running sums: res[k] = a[0] + ... + a[k - 1], res[64] is the chunk total.
pub fn prefix64(
  a : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: fld_ok(a),
  proof_ensure: res => is_prefix64(a, res),
  proof_ensure: res => {
    ∀ i : Int32, i >= 0 && i <= 64 → 0 <= res[i] && res[i] <= 1000000 * i
  },
} {
  let p = FixedArray::make(65, 0)
  for k = 0; k < 64; k = k + 1 {
    p[k + 1] = p[k] + a[k]
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: p.length() == 65 && p[0] == 0,
    proof_invariant: ∀ i : Int32, i >= 0 && i < k → p[i + 1] == p[i] + a[i],
    proof_invariant: ∀ i : Int32,
      i >= 0 && i <= k → 0 <= p[i] && p[i] <= 1000000 * i,
    proof_reasoning: "p[k + 1] is written from p[k] + a[k] with 0 <= a[k] <= 1,000,000, so the recurrence and the bounds carry to k + 1.",
  }
  p
}

///|
/// Chunk total accumulated independently of the running-sum array, proven equal to
/// a[0] + ... + a[63] (= p[64]).
pub fn sum64(
  a : FixedArray[Int32],
  p : FixedArray[Int32],
) -> Int32 where {
  proof_require: fld_ok(a) && is_prefix64(a, p),
  proof_ensure: res => res == p[64] && 0 <= res && res <= 64000000,
} {
  let mut acc = 0
  for k = 0; k < 64; k = k + 1 {
    acc = acc + a[k]
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: acc == p[k],
    proof_invariant: 0 <= acc && acc <= 1000000 * k,
  }
  acc
}

///|
/// Index of the first entry that breaks an entry rule, or -1 when every entry is fine.
pub fn first_invalid(
  t : FixedArray[Int32],
  d : FixedArray[Int32],
  s : FixedArray[Int32],
  p : FixedArray[Int32],
  n : FixedArray[Int32],
  x : FixedArray[Int32],
  ai : FixedArray[Int32],
  si : FixedArray[Int32],
) -> Int32 where {
  proof_require: t.length() == 64 &&
  d.length() == 64 &&
  s.length() == 64 &&
  p.length() == 64 &&
  n.length() == 64 &&
  x.length() == 64 &&
  ai.length() == 64 &&
  si.length() == 64,
  proof_ensure: res => res == -1 || (res >= 0 && res < 64),
  proof_ensure: res => res == -1 → all_entries_ok(t, d, s, p, n, x, ai, si),
  proof_ensure: res => {
    res >= 0 →
    !entry_ok(t[res], d[res], s[res], p[res], n[res], x[res], ai[res], si[res])
  },
  proof_ensure: res => {
    res >= 0 →
    (∀ j : Int32,
      j >= 0 && j < res →
      entry_ok(t[j], d[j], s[j], p[j], n[j], x[j], ai[j], si[j]))
  },
} {
  let mut bad = -1
  for k = 0; k < 64; k = k + 1 {
    if bad == -1 {
      if !(0 <= t[k] &&
        t[k] <= 240 &&
        0 <= d[k] &&
        0 <= s[k] &&
        0 <= p[k] &&
        0 <= n[k] &&
        0 <= x[k] &&
        0 <= ai[k] &&
        0 <= si[k] &&
        d[k] + s[k] <= t[k] &&
        p[k] <= t[k] &&
        n[k] <= t[k] &&
        x[k] <= t[k] &&
        ai[k] + si[k] <= t[k]) {
        bad = k
      }
    }
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: bad == -1 || (bad >= 0 && bad < k),
    proof_invariant: bad == -1 →
    (∀ j : Int32,
      j >= 0 && j < k →
      entry_ok(t[j], d[j], s[j], p[j], n[j], x[j], ai[j], si[j])),
    proof_invariant: bad >= 0 →
    !entry_ok(t[bad], d[bad], s[bad], p[bad], n[bad], x[bad], ai[bad], si[bad]),
    proof_invariant: bad >= 0 →
    (∀ j : Int32,
      j >= 0 && j < bad →
      entry_ok(t[j], d[j], s[j], p[j], n[j], x[j], ai[j], si[j])),
    proof_reasoning: "bad stays -1 while every checked entry satisfies entry_ok; the first failing index is recorded once and never overwritten.",
  }
  bad
}

///|
/// Lemma: if a[i] <= c[i] on every entry, the chunk sum of a is at most the chunk sum of c.
pub fn lemma_sum_le(
  a : FixedArray[Int32],
  c : FixedArray[Int32],
  pa : FixedArray[Int32],
  pc : FixedArray[Int32],
) -> Unit where {
  proof_require: fld_ok(a) &&
  fld_ok(c) &&
  is_prefix64(a, pa) &&
  is_prefix64(c, pc) &&
  (∀ i : Int32, i >= 0 && i < 64 → a[i] <= c[i]),
  proof_ensure: pa[64] <= pc[64],
} {
  for k = 0; k < 64; k = k + 1 {
    proof_assert pa[k + 1] == pa[k] + a[k]
    proof_assert pc[k + 1] == pc[k] + c[k]
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: pa[k] <= pc[k],
  }
}

///|
/// Lemma: if a[i] + b[i] <= c[i] on every entry, then sum(a) + sum(b) <= sum(c).
pub fn lemma_sum_le2(
  a : FixedArray[Int32],
  b : FixedArray[Int32],
  c : FixedArray[Int32],
  pa : FixedArray[Int32],
  pb : FixedArray[Int32],
  pc : FixedArray[Int32],
) -> Unit where {
  proof_require: fld_ok(a) &&
  fld_ok(b) &&
  fld_ok(c) &&
  is_prefix64(a, pa) &&
  is_prefix64(b, pb) &&
  is_prefix64(c, pc) &&
  (∀ i : Int32, i >= 0 && i < 64 → a[i] + b[i] <= c[i]),
  proof_ensure: pa[64] + pb[64] <= pc[64],
} {
  for k = 0; k < 64; k = k + 1 {
    proof_assert pa[k + 1] == pa[k] + a[k]
    proof_assert pb[k + 1] == pb[k] + b[k]
    proof_assert pc[k + 1] == pc[k] + c[k]
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: pa[k] + pb[k] <= pc[k],
  }
}

///|
/// Lemma: if every entry is at most 240 tenths (24 h), the chunk total is at most 15,360.
pub fn lemma_sum_cap(
  a : FixedArray[Int32],
  pa : FixedArray[Int32],
) -> Unit where {
  proof_require: fld_ok(a) &&
  is_prefix64(a, pa) &&
  (∀ i : Int32, i >= 0 && i < 64 → a[i] <= 240),
  proof_ensure: pa[64] <= 15360,
} {
  for k = 0; k < 64; k = k + 1 {
    proof_assert pa[k + 1] == pa[k] + a[k]
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: pa[k] <= 240 * k,
  }
}

///|
/// Lemma: if every entry of a is at most the entry of b (a[i] <= b[i]) and b only grows
/// (b2[i] >= b[i]), sums are monotone: adding hours to any entry never lowers a total.
pub fn lemma_sum_monotone(
  a : FixedArray[Int32],
  b : FixedArray[Int32],
  pa : FixedArray[Int32],
  pb : FixedArray[Int32],
) -> Unit where {
  proof_require: fld_ok(a) &&
  fld_ok(b) &&
  is_prefix64(a, pa) &&
  is_prefix64(b, pb) &&
  (∀ i : Int32, i >= 0 && i < 64 → a[i] <= b[i]),
  proof_ensure: pa[64] <= pb[64],
} {
  lemma_sum_le(a, b, pa, pb)
}

///|
/// End to end for one chunk of entries that all satisfy the entry rules: returns
/// [total, dual, solo, pic, night, xc, actual instrument, simulated instrument] chunk
/// sums (each the proven prefix sum), and proves the entry rules carry into the totals:
/// dual + solo <= total, PIC <= total, night <= total, XC <= total, instrument <= total,
/// and total <= 64 * 24 h.
pub fn checked_chunk(
  t : FixedArray[Int32],
  d : FixedArray[Int32],
  s : FixedArray[Int32],
  p : FixedArray[Int32],
  n : FixedArray[Int32],
  x : FixedArray[Int32],
  ai : FixedArray[Int32],
  si : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: all_entries_ok(t, d, s, p, n, x, ai, si),
  proof_ensure: res => {
    res.length() == 8 &&
    res[1] + res[2] <= res[0] &&
    res[3] <= res[0] &&
    res[4] <= res[0] &&
    res[5] <= res[0] &&
    res[6] + res[7] <= res[0] &&
    0 <= res[0] &&
    res[0] <= 15360 &&
    0 <= res[1] &&
    0 <= res[2] &&
    0 <= res[3] &&
    0 <= res[4] &&
    0 <= res[5] &&
    0 <= res[6] &&
    0 <= res[7]
  },
} {
  let pt = prefix64(t)
  let pd = prefix64(d)
  let ps = prefix64(s)
  let pp = prefix64(p)
  let pn = prefix64(n)
  let px = prefix64(x)
  let pai = prefix64(ai)
  let psi = prefix64(si)
  lemma_sum_le2(d, s, t, pd, ps, pt)
  lemma_sum_le(p, t, pp, pt)
  lemma_sum_le(n, t, pn, pt)
  lemma_sum_le(x, t, px, pt)
  lemma_sum_le2(ai, si, t, pai, psi, pt)
  lemma_sum_cap(t, pt)
  [pt[64], pd[64], ps[64], pp[64], pn[64], px[64], pai[64], psi[64]]
}
