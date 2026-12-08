///|
/// Prototype computation, not an FAA determination. 61.109(a)-style solo / cross-country
/// requirements over a fixed chunk of 64 entries, in exact integers (tenths of an hour, tenths of
/// a nautical mile, counts). The per-entry qualifying amounts, the chunk sums, the bounded
/// first-qualifying-flight searches and the requirement arithmetic (met / deficit / percent)
/// are machine-proven. Which flights count (dates, the checkride-prep window) and combining
/// chunks happen in the JS adapter and are tested, not proven.

///|
/// Running sums: res[k] = a[0] + ... + a[k - 1].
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
  }
  p
}

///|
pub fn prefix_dxc(
  d : FixedArray[Int32],
  x : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: fld_ok(d) && fld_ok(x),
  proof_ensure: res => res.length() == 65 && res[0] == 0,
  proof_ensure: res => {
    ∀ i : Int32, i >= 0 && i < 64 → is_dxc(res[i + 1] - res[i], d[i], x[i])
  },
  proof_ensure: res => {
    ∀ i : Int32, i >= 0 && i <= 64 → 0 <= res[i] && res[i] <= 1000000 * i
  },
} {
  let p = FixedArray::make(65, 0)
  for k = 0; k < 64; k = k + 1 {
    let r = if d[k] > 0 && x[k] > 0 {
      if x[k] <= d[k] {
        x[k]
      } else {
        d[k]
      }
    } else {
      0
    }
    p[k + 1] = p[k] + r
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: p.length() == 65 && p[0] == 0,
    proof_invariant: ∀ i : Int32,
      i >= 0 && i < k → is_dxc(p[i + 1] - p[i], d[i], x[i]),
    proof_invariant: ∀ i : Int32,
      i >= 0 && i <= k → 0 <= p[i] && p[i] <= 1000000 * i,
  }
  p
}

///|
pub fn prefix_sxc(
  s : FixedArray[Int32],
  x : FixedArray[Int32],
  c : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: fld_ok(s) && fld_ok(x) && fld_ok(c),
  proof_ensure: res => res.length() == 65 && res[0] == 0,
  proof_ensure: res => {
    ∀ i : Int32,
      i >= 0 && i < 64 → is_sxc(res[i + 1] - res[i], s[i], x[i], c[i])
  },
  proof_ensure: res => {
    ∀ i : Int32, i >= 0 && i <= 64 → 0 <= res[i] && res[i] <= 1000000 * i
  },
} {
  let p = FixedArray::make(65, 0)
  for k = 0; k < 64; k = k + 1 {
    let r = if s[k] > 0 && x[k] > 0 {
      if x[k] <= s[k] {
        x[k]
      } else {
        s[k]
      }
    } else {
      c[k]
    }
    p[k + 1] = p[k] + r
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: p.length() == 65 && p[0] == 0,
    proof_invariant: ∀ i : Int32,
      i >= 0 && i < k → is_sxc(p[i + 1] - p[i], s[i], x[i], c[i]),
    proof_invariant: ∀ i : Int32,
      i >= 0 && i <= k → 0 <= p[i] && p[i] <= 1000000 * i,
  }
  p
}

///|
pub fn prefix_ndual(
  n : FixedArray[Int32],
  d : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: fld_ok(n) && fld_ok(d),
  proof_ensure: res => res.length() == 65 && res[0] == 0,
  proof_ensure: res => {
    ∀ i : Int32,
      i >= 0 && i < 64 → is_ndual(res[i + 1] - res[i], n[i], d[i])
  },
  proof_ensure: res => {
    ∀ i : Int32, i >= 0 && i <= 64 → 0 <= res[i] && res[i] <= 1000000 * i
  },
} {
  let p = FixedArray::make(65, 0)
  for k = 0; k < 64; k = k + 1 {
    let r = if n[k] > 0 && d[k] > 0 {
      if n[k] <= d[k] {
        n[k]
      } else {
        d[k]
      }
    } else {
      0
    }
    p[k + 1] = p[k] + r
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: p.length() == 65 && p[0] == 0,
    proof_invariant: ∀ i : Int32,
      i >= 0 && i < k → is_ndual(p[i + 1] - p[i], n[i], d[i]),
    proof_invariant: ∀ i : Int32,
      i >= 0 && i <= k → 0 <= p[i] && p[i] <= 1000000 * i,
  }
  p
}

///|
pub fn prefix_gate2(
  c : FixedArray[Int32],
  g1 : FixedArray[Int32],
  g2 : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: fld_ok(c) && fld_ok(g1) && fld_ok(g2),
  proof_ensure: res => res.length() == 65 && res[0] == 0,
  proof_ensure: res => {
    ∀ i : Int32,
      i >= 0 && i < 64 → is_gate2(res[i + 1] - res[i], c[i], g1[i], g2[i])
  },
  proof_ensure: res => {
    ∀ i : Int32, i >= 0 && i <= 64 → 0 <= res[i] && res[i] <= 1000000 * i
  },
} {
  let p = FixedArray::make(65, 0)
  for k = 0; k < 64; k = k + 1 {
    let r = if g1[k] > 0 && g2[k] > 0 { c[k] } else { 0 }
    p[k + 1] = p[k] + r
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: p.length() == 65 && p[0] == 0,
    proof_invariant: ∀ i : Int32,
      i >= 0 && i < k → is_gate2(p[i + 1] - p[i], c[i], g1[i], g2[i]),
    proof_invariant: ∀ i : Int32,
      i >= 0 && i <= k → 0 <= p[i] && p[i] <= 1000000 * i,
  }
  p
}

///|
pub fn prefix_gate1(
  c : FixedArray[Int32],
  g : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: fld_ok(c) && fld_ok(g),
  proof_ensure: res => res.length() == 65 && res[0] == 0,
  proof_ensure: res => {
    ∀ i : Int32,
      i >= 0 && i < 64 → is_gate1(res[i + 1] - res[i], c[i], g[i])
  },
  proof_ensure: res => {
    ∀ i : Int32, i >= 0 && i <= 64 → 0 <= res[i] && res[i] <= 1000000 * i
  },
} {
  let p = FixedArray::make(65, 0)
  for k = 0; k < 64; k = k + 1 {
    let r = if g[k] > 0 { c[k] } else { 0 }
    p[k + 1] = p[k] + r
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: p.length() == 65 && p[0] == 0,
    proof_invariant: ∀ i : Int32,
      i >= 0 && i < k → is_gate1(p[i + 1] - p[i], c[i], g[i]),
    proof_invariant: ∀ i : Int32,
      i >= 0 && i <= k → 0 <= p[i] && p[i] <= 1000000 * i,
  }
  p
}

///|
pub fn prefix_instr(
  ai : FixedArray[Int32],
  si : FixedArray[Int32],
  t : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: fld_ok(ai) && fld_ok(si) && fld_ok(t),
  proof_ensure: res => res.length() == 65 && res[0] == 0,
  proof_ensure: res => {
    ∀ i : Int32,
      i >= 0 && i < 64 → is_instr(res[i + 1] - res[i], ai[i], si[i], t[i])
  },
  proof_ensure: res => {
    ∀ i : Int32, i >= 0 && i <= 64 → 0 <= res[i] && res[i] <= 2000000 * i
  },
} {
  let p = FixedArray::make(65, 0)
  for k = 0; k < 64; k = k + 1 {
    let s2 = ai[k] + si[k]
    let r = if t[k] > 0 && s2 > t[k] { t[k] } else { s2 }
    p[k + 1] = p[k] + r
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: p.length() == 65 && p[0] == 0,
    proof_invariant: ∀ i : Int32,
      i >= 0 && i < k → is_instr(p[i + 1] - p[i], ai[i], si[i], t[i]),
    proof_invariant: ∀ i : Int32,
      i >= 0 && i <= k → 0 <= p[i] && p[i] <= 2000000 * i,
  }
  p
}

///|
/// Lemma: if every per-entry increment of pa is at most the entry c[i], then pa's total is
/// at most the total of c.
pub fn lemma_inc_le_col(
  pa : FixedArray[Int32],
  c : FixedArray[Int32],
  pc : FixedArray[Int32],
) -> Unit where {
  proof_require: pa.length() == 65 &&
  pa[0] == 0 &&
  fld_ok(c) &&
  is_prefix64(c, pc) &&
  (∀ i : Int32, i >= 0 && i < 64 → pa[i + 1] - pa[i] <= c[i]),
  proof_ensure: pa[64] <= pc[64],
} {
  for k = 0; k < 64; k = k + 1 {
    proof_assert pc[k + 1] == pc[k] + c[k]
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: pa[k] <= pc[k],
  }
}

///|
/// Lemma: same for an increment bounded by the sum of two columns.
pub fn lemma_inc_le_col2(
  pa : FixedArray[Int32],
  c1 : FixedArray[Int32],
  c2 : FixedArray[Int32],
  p1 : FixedArray[Int32],
  p2 : FixedArray[Int32],
) -> Unit where {
  proof_require: pa.length() == 65 &&
  pa[0] == 0 &&
  fld_ok(c1) &&
  fld_ok(c2) &&
  is_prefix64(c1, p1) &&
  is_prefix64(c2, p2) &&
  (∀ i : Int32, i >= 0 && i < 64 → pa[i + 1] - pa[i] <= c1[i] + c2[i]),
  proof_ensure: pa[64] <= p1[64] + p2[64],
} {
  for k = 0; k < 64; k = k + 1 {
    proof_assert p1[k + 1] == p1[k] + c1[k]
    proof_assert p2[k + 1] == p2[k] + c2[k]
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: pa[k] <= p1[k] + p2[k],
  }
}

///|
/// Chunk sums for 15 columns (hours in tenths, distances in tenths of a nautical mile, counts):
///   t total, d dual, s solo, x cross-country, c solo-XC field, n night, ai actual instrument,
///   si simulated instrument, nto night takeoffs, nfs night full stops, twr towered full stops,
///   prep checkride-prep dual hours (already gated by the JS adapter: prep <= dual).
/// Returns 19 sums: [0 total, 1 dual, 2 solo, 3 xc, 4 soloXC field, 5 night, 6 actual instr,
///   7 simulated instr, 8 night takeoffs raw, 9 night full stops raw, 10 tower raw, 11 prep,
///   12 dual XC, 13 solo XC, 14 night dual, 15 instrument, 16 night takeoffs (night + dual entries),
///   17 night full stops (night + dual entries), 18 tower full stops (solo entries)]
/// and proves the qualifying amounts never exceed what they are drawn from.
pub fn checked_chunk(
  t : FixedArray[Int32],
  d : FixedArray[Int32],
  s : FixedArray[Int32],
  x : FixedArray[Int32],
  c : FixedArray[Int32],
  n : FixedArray[Int32],
  ai : FixedArray[Int32],
  si : FixedArray[Int32],
  nto : FixedArray[Int32],
  nfs : FixedArray[Int32],
  twr : FixedArray[Int32],
  prep : FixedArray[Int32],
) -> FixedArray[Int32] where {
  proof_require: fld_ok(t) &&
  fld_ok(d) &&
  fld_ok(s) &&
  fld_ok(x) &&
  fld_ok(c) &&
  fld_ok(n) &&
  fld_ok(ai) &&
  fld_ok(si) &&
  fld_ok(nto) &&
  fld_ok(nfs) &&
  fld_ok(twr) &&
  fld_ok(prep) &&
  (∀ i : Int32, i >= 0 && i < 64 → prep[i] <= d[i]),
  proof_ensure: res => {
    res.length() == 19 &&
    res[12] <= res[1] &&
    res[12] <= res[3] &&
    res[13] <= res[2] + res[4] &&
    res[14] <= res[1] &&
    res[14] <= res[5] &&
    res[15] <= res[6] + res[7] &&
    res[16] <= res[8] &&
    res[17] <= res[9] &&
    res[18] <= res[10] &&
    res[11] <= res[1] &&
    0 <= res[12] &&
    0 <= res[13] &&
    0 <= res[14] &&
    0 <= res[15] &&
    0 <= res[16] &&
    0 <= res[17] &&
    0 <= res[18]
  },
} {
  let pt = prefix64(t)
  let pd = prefix64(d)
  let ps = prefix64(s)
  let px = prefix64(x)
  let pc = prefix64(c)
  let pn = prefix64(n)
  let pai = prefix64(ai)
  let psi = prefix64(si)
  let pnto = prefix64(nto)
  let pnfs = prefix64(nfs)
  let ptwr = prefix64(twr)
  let pprep = prefix64(prep)
  let qdxc = prefix_dxc(d, x)
  let qsxc = prefix_sxc(s, x, c)
  let qnd = prefix_ndual(n, d)
  let qnto = prefix_gate2(nto, n, d)
  let qnfs = prefix_gate2(nfs, n, d)
  let qtwr = prefix_gate1(twr, s)
  let qins = prefix_instr(ai, si, t)
  lemma_inc_le_col(qdxc, d, pd)
  lemma_inc_le_col(qdxc, x, px)
  lemma_inc_le_col2(qsxc, s, c, ps, pc)
  lemma_inc_le_col(qnd, d, pd)
  lemma_inc_le_col(qnd, n, pn)
  lemma_inc_le_col2(qins, ai, si, pai, psi)
  lemma_inc_le_col(qnto, nto, pnto)
  lemma_inc_le_col(qnfs, nfs, pnfs)
  lemma_inc_le_col(qtwr, twr, ptwr)
  lemma_inc_le_col(pprep, d, pd)
  [
    pt[64],
    pd[64],
    ps[64],
    px[64],
    pc[64],
    pn[64],
    pai[64],
    psi[64],
    pnto[64],
    pnfs[64],
    ptwr[64],
    pprep[64],
    qdxc[64],
    qsxc[64],
    qnd[64],
    qins[64],
    qnto[64],
    qnfs[64],
    qtwr[64],
  ]
}

///|
/// Bounded first-qualifying-flight search for the night cross-country flight (night + dual + XC,
/// distance strictly over mind): -1 when no entry qualifies, else the first one that does.
pub fn first_night_xc(
  n : FixedArray[Int32],
  d : FixedArray[Int32],
  x : FixedArray[Int32],
  dist : FixedArray[Int32],
  mind : Int32,
) -> Int32 where {
  proof_require: fld_ok(n) &&
  fld_ok(d) &&
  fld_ok(x) &&
  fld_ok(dist) &&
  0 <= mind &&
  mind <= 1000000,
  proof_ensure: res => res == -1 || (res >= 0 && res < 64),
  proof_ensure: res => {
    res == -1 →
    (∀ i : Int32,
      i >= 0 && i < 64 → !is_nxc(n[i], d[i], x[i], dist[i], mind))
  },
  proof_ensure: res => {
    res >= 0 → is_nxc(n[res], d[res], x[res], dist[res], mind)
  },
  proof_ensure: res => {
    res >= 0 →
    (∀ j : Int32,
      j >= 0 && j < res → !is_nxc(n[j], d[j], x[j], dist[j], mind))
  },
} {
  let mut hit = -1
  for k = 0; k < 64; k = k + 1 {
    if hit == -1 && n[k] > 0 && d[k] > 0 && x[k] > 0 && dist[k] > mind {
      hit = k
    }
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: hit == -1 || (hit >= 0 && hit < k),
    proof_invariant: hit == -1 →
    (∀ j : Int32, j >= 0 && j < k → !is_nxc(n[j], d[j], x[j], dist[j], mind)),
    proof_invariant: hit >= 0 →
    is_nxc(n[hit], d[hit], x[hit], dist[hit], mind),
    proof_invariant: hit >= 0 →
    (∀ j : Int32,
      j >= 0 && j < hit → !is_nxc(n[j], d[j], x[j], dist[j], mind)),
    proof_reasoning: "hit is set once, at the first qualifying entry, and never overwritten.",
  }
  hit
}

///|
/// Bounded first-qualifying-flight search for the long solo cross-country: -1 when no entry has
/// solo + XC time, distance >= mind, full-stop points >= minp and a leg > minl; else the first.
pub fn first_long_solo_xc(
  s : FixedArray[Int32],
  x : FixedArray[Int32],
  dist : FixedArray[Int32],
  pts : FixedArray[Int32],
  leg : FixedArray[Int32],
  mind : Int32,
  minp : Int32,
  minl : Int32,
) -> Int32 where {
  proof_require: fld_ok(s) &&
  fld_ok(x) &&
  fld_ok(dist) &&
  fld_ok(pts) &&
  fld_ok(leg) &&
  0 <= mind &&
  mind <= 1000000 &&
  0 <= minp &&
  minp <= 1000000 &&
  0 <= minl &&
  minl <= 1000000,
  proof_ensure: res => res == -1 || (res >= 0 && res < 64),
  proof_ensure: res => {
    res == -1 →
    (∀ i : Int32,
      i >= 0 && i < 64 →
      !is_lsx(s[i], x[i], dist[i], pts[i], leg[i], mind, minp, minl))
  },
  proof_ensure: res => {
    res >= 0 →
    is_lsx(s[res], x[res], dist[res], pts[res], leg[res], mind, minp, minl)
  },
  proof_ensure: res => {
    res >= 0 →
    (∀ j : Int32,
      j >= 0 && j < res →
      !is_lsx(s[j], x[j], dist[j], pts[j], leg[j], mind, minp, minl))
  },
} {
  let mut hit = -1
  for k = 0; k < 64; k = k + 1 {
    if hit == -1 &&
      s[k] > 0 &&
      x[k] > 0 &&
      dist[k] >= mind &&
      pts[k] >= minp &&
      leg[k] > minl {
      hit = k
    }
  } where {
    proof_invariant: k >= 0 && k <= 64,
    proof_invariant: hit == -1 || (hit >= 0 && hit < k),
    proof_invariant: hit == -1 →
    (∀ j : Int32,
      j >= 0 && j < k →
      !is_lsx(s[j], x[j], dist[j], pts[j], leg[j], mind, minp, minl)),
    proof_invariant: hit >= 0 →
    is_lsx(s[hit], x[hit], dist[hit], pts[hit], leg[hit], mind, minp, minl),
    proof_invariant: hit >= 0 →
    (∀ j : Int32,
      j >= 0 && j < hit →
      !is_lsx(s[j], x[j], dist[j], pts[j], leg[j], mind, minp, minl)),
    proof_reasoning: "hit is set once, at the first qualifying entry, and never overwritten.",
  }
  hit
}

///|
/// Requirement met: the logged amount reaches the required amount.
pub fn req_met(
  required : Int32,
  actual : Int32,
) -> Bool where {
  proof_require: 0 <= required &&
  required <= 1000000 &&
  0 <= actual &&
  actual <= 10000000,
  proof_ensure: res => res == (actual >= required),
} {
  actual >= required
}

///|
/// Deficit: how much is still missing, 0 exactly when the requirement is met.
pub fn req_deficit(
  required : Int32,
  actual : Int32,
) -> Int32 where {
  proof_require: 0 <= required &&
  required <= 1000000 &&
  0 <= actual &&
  actual <= 10000000,
  proof_ensure: res => 0 <= res && res <= required,
  proof_ensure: res => (res == 0) == (actual >= required),
  proof_ensure: res => res + actual >= required,
  proof_ensure: res => is_deficit(res, required, actual),
} {
  if actual >= required {
    0
  } else {
    required - actual
  }
}

///|
/// Percent complete, rounded to the nearest whole percent (halves up), capped at 100.
pub fn req_pct(
  required : Int32,
  actual : Int32,
) -> Int32 where {
  proof_require: 0 < required &&
  required <= 1000000 &&
  0 <= actual &&
  actual <= 10000000,
  proof_ensure: res => is_pct(res, required, actual),
  proof_ensure: res => 0 <= res && res <= 100,
} {
  if actual >= required {
    100
  } else {
    (200 * actual + required) / (2 * required)
  }
}

///|
/// Lemma: more logged never lowers progress. For any a1 <= a2, with d_i the deficit of a_i:
/// met stays met and the deficit never grows. (Monotonicity of the percent is tested, not proven:
/// Z3 4.13.4 does not close the nonlinear step.)
pub fn lemma_req_monotone(
  required : Int32,
  a1 : Int32,
  a2 : Int32,
  d1 : Int32,
  d2 : Int32,
) -> Unit where {
  proof_require: 0 < required &&
  required <= 1000000 &&
  0 <= a1 &&
  a1 <= a2 &&
  a2 <= 10000000 &&
  is_deficit(d1, required, a1) &&
  is_deficit(d2, required, a2),
  proof_ensure: a1 >= required → a2 >= required,
  proof_ensure: d2 <= d1,
} {
  ()
}
