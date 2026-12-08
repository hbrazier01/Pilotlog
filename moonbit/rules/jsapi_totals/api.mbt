///|
/// Prototype computation, not an FAA determination. JS-facing glue for the proven logbook
/// totals kernel. This glue is NOT machine-proven: it splits the flat input into columns,
/// range-checks every value so each kernel call meets its proof_require, and packs results.
/// It is covered by MoonBit tests and by test/moonbit-totals.test.mjs.

///|
#export_name("kernel_version")
pub fn kernel_version() -> String {
  "pilotlog-rules-totals/0.1.0"
}

///|
fn column(flat : FixedArray[Int32], c : Int32) -> FixedArray[Int32] {
  let a = FixedArray::make(64, 0)
  for i = 0; i < 64; i = i + 1 {
    a[i] = flat[c * 64 + i]
  }
  a
}

///|
/// flat: 13 columns of 64 entries each, column-major (column c, entry i at c * 64 + i), in this order:
///   0 total, 1 dual, 2 solo, 3 pic, 4 night, 5 xc, 6 actual instrument, 7 simulated instrument
///        (tenths of an hour), then counts: 8 day landings, 9 night landings, 10 approaches,
///        11 holds, 12 intercepts. Each value 0..1,000,000. A short chunk is padded with zeros.
/// Returns [status, sum_0 .. sum_12, first_invalid]
///   status: 1 = computed, -1 = invalid input (nothing computed).
///   first_invalid: index of the first entry that breaks an entry rule (dual + solo <= total,
///   pic / night / xc <= total, actual + simulated instrument <= total, total <= 24 h), or -1.
///   Sums are always the exact column sums, whether or not an entry rule is broken.
#export_name("totals_eval")
pub fn totals_eval(flat : FixedArray[Int32]) -> FixedArray[Int32] {
  let invalid : FixedArray[Int32] = FixedArray::make(15, 0)
  invalid[0] = -1
  invalid[14] = -1
  if flat.length() != 13 * 64 {
    return invalid
  }
  for i = 0; i < 13 * 64; i = i + 1 {
    if flat[i] < 0 || flat[i] > 1000000 {
      return invalid
    }
  }
  let t = column(flat, 0)
  let d = column(flat, 1)
  let s = column(flat, 2)
  let p = column(flat, 3)
  let n = column(flat, 4)
  let x = column(flat, 5)
  let ai = column(flat, 6)
  let si = column(flat, 7)
  let out = FixedArray::make(15, 0)
  out[0] = 1
  let bad = @t.first_invalid(t, d, s, p, n, x, ai, si)
  out[14] = bad
  if bad == -1 {
    // every entry is valid: use the sums whose entry-rule invariants are proven
    let c = @t.checked_chunk(t, d, s, p, n, x, ai, si)
    for i = 0; i < 8; i = i + 1 {
      out[1 + i] = c[i]
    }
  } else {
    for i = 0; i < 8; i = i + 1 {
      let a = column(flat, i)
      out[1 + i] = @t.sum64(a, @t.prefix64(a))
    }
  }
  for i = 8; i < 13; i = i + 1 {
    let a = column(flat, i)
    out[1 + i] = @t.sum64(a, @t.prefix64(a))
  }
  out
}
