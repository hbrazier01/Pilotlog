///|
/// Prototype computation, not an FAA determination. JS-facing glue for the proven
/// 90-day currency kernel. This glue is NOT machine-proven: it range-checks inputs so
/// every kernel call meets its proof_require preconditions and packs the results.
/// It is covered by MoonBit tests and by test/moonbit-currency.test.mjs.

///|
#export_name("kernel_version")
pub fn kernel_version() -> String {
  "pilotlog-rules-currency/0.1.0"
}

///|
/// buckets: 91 per-day qualifying landing counts, buckets[age] = landings on day
///          (today - age), age 0..90; each count 0..10000.
/// today:   integer day number (UTC days since 1970-01-01), 0..2000000.
/// Returns [status, count, third_age, days_left, expiry_day, needed]
///   status: 2 = current (> 14 days left), 1 = current, expiring within 14 days,
///           0 = not current, -1 = invalid input (nothing computed).
///   third_age / days_left / expiry_day are -1 when not current.
#export_name("currency_eval")
pub fn currency_eval(
  buckets : FixedArray[Int32],
  today : Int32,
) -> FixedArray[Int32] {
  let invalid : FixedArray[Int32] = [-1, 0, -1, -1, -1, 0]
  if buckets.length() != 91 || today < 0 || today > 2000000 {
    return invalid
  }
  for i = 0; i < 91; i = i + 1 {
    if buckets[i] < 0 || buckets[i] > 10000 {
      return invalid
    }
  }
  let p = @c.prefix_sums(buckets)
  let count = @c.landings_in_window(buckets, p)
  let g = @c.third_recent_age(p)
  let status = @c.currency_status(count, g)
  let needed = if count >= 3 { 0 } else { 3 - count }
  if g < 0 {
    [status, count, -1, -1, -1, needed]
  } else {
    [status, count, g, @c.days_left(g), @c.expiry_day(today, g), needed]
  }
}
