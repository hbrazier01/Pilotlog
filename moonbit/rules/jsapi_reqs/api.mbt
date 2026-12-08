///|
/// Prototype computation, not an FAA determination. JS-facing glue for the proven 61.109(a)-style
/// solo / cross-country requirements kernel. This glue is NOT machine-proven: it splits the flat
/// input into columns, range-checks every value so each kernel call meets its proof_require, and
/// packs results. It is covered by MoonBit tests and by test/moonbit-requirements.test.mjs.

///|
#export_name("kernel_version")
pub fn kernel_version() -> String {
  "pilotlog-rules-requirements/0.1.0"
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
/// flat: 15 columns of 64 entries, column-major (column c, entry i at c * 64 + i):
///   0 total, 1 dual, 2 solo, 3 xc, 4 solo-XC field, 5 night, 6 actual instrument, 7 simulated
///   instrument (tenths of an hour), 8 night takeoffs, 9 night full stops, 10 towered full stops
///   (counts), 11 checkride-prep dual (tenths, already gated by the JS adapter, <= dual),
///   12 XC distance (tenths of a nautical mile), 13 full-stop points (count), 14 longest leg
///   (tenths of a nautical mile). Each value 0..1,000,000; a short chunk is padded with zeros.
/// params: [night XC minimum distance (strictly over), long solo XC minimum distance (at least),
///   minimum full-stop points (at least), minimum longest leg (strictly over)], each 0..1,000,000.
/// Returns [status, sum_0 .. sum_18, first_night_xc, first_long_solo_xc]
///   status: 1 = computed, -1 = invalid input (nothing computed). The sums are those documented on
///   checked_chunk; first_* are entry indexes or -1.
#export_name("reqs_eval")
pub fn reqs_eval(
  flat : FixedArray[Int32],
  params : FixedArray[Int32],
) -> FixedArray[Int32] {
  let invalid : FixedArray[Int32] = FixedArray::make(22, 0)
  invalid[0] = -1
  invalid[20] = -1
  invalid[21] = -1
  if flat.length() != 15 * 64 || params.length() != 4 {
    return invalid
  }
  for i = 0; i < 15 * 64; i = i + 1 {
    if flat[i] < 0 || flat[i] > 1000000 {
      return invalid
    }
  }
  for i = 0; i < 4; i = i + 1 {
    if params[i] < 0 || params[i] > 1000000 {
      return invalid
    }
  }
  let d = column(flat, 1)
  let prep = column(flat, 11)
  for i = 0; i < 64; i = i + 1 {
    if prep[i] > d[i] {
      return invalid
    }
  }
  let s = column(flat, 2)
  let x = column(flat, 3)
  let n = column(flat, 5)
  let sums = @r.checked_chunk(
    column(flat, 0),
    d,
    s,
    x,
    column(flat, 4),
    n,
    column(flat, 6),
    column(flat, 7),
    column(flat, 8),
    column(flat, 9),
    column(flat, 10),
    prep,
  )
  let out = FixedArray::make(22, 0)
  out[0] = 1
  for i = 0; i < 19; i = i + 1 {
    out[1 + i] = sums[i]
  }
  out[20] = @r.first_night_xc(n, d, x, column(flat, 12), params[0])
  out[21] = @r.first_long_solo_xc(
    s,
    x,
    column(flat, 12),
    column(flat, 13),
    column(flat, 14),
    params[1],
    params[2],
    params[3],
  )
  out
}

///|
/// required 0..1,000,000 and actual 0..10,000,000 (tenths of an hour or counts).
/// Returns [status, met (1 / 0), deficit, percent]; status -1 = invalid input.
/// A requirement of 0 is always met at 100 percent (decided here, not by the proven kernel).
#export_name("req_eval")
pub fn req_eval(required : Int32, actual : Int32) -> FixedArray[Int32] {
  if required < 0 || required > 1000000 || actual < 0 || actual > 10000000 {
    return [-1, 0, 0, 0]
  }
  let met = if @r.req_met(required, actual) { 1 } else { 0 }
  let deficit = @r.req_deficit(required, actual)
  let pct = if required == 0 { 100 } else { @r.req_pct(required, actual) }
  [1, met, deficit, pct]
}
