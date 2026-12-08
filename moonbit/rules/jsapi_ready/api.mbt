///|
/// Prototype computation, not an FAA determination. JS-facing glue for the proven checkride
/// readiness composition kernel. This glue is NOT machine-proven: it range-checks every value so
/// the kernel call meets its proof_require and packs the result. It is covered by MoonBit tests
/// and by test/moonbit-readiness.test.mjs.

///|
#export_name("kernel_version")
pub fn kernel_version() -> String {
  "pilotlog-rules-readiness/0.1.0"
}

///|
/// inputs: 34 values (see inputs_ok in moonbit/rules/ready), table: 36 values (6 phase rows of
/// [n, d0 .. d4]). Returns [status, 47 figures] as documented on checked_ready; status 1 =
/// computed, -1 = invalid input (nothing computed, figures all 0).
#export_name("ready_eval")
pub fn ready_eval(
  inputs : FixedArray[Int32],
  table : FixedArray[Int32],
) -> FixedArray[Int32] {
  let invalid : FixedArray[Int32] = FixedArray::make(48, 0)
  invalid[0] = -1
  if inputs.length() != 34 || table.length() != 36 {
    return invalid
  }
  if inputs[0] < 0 || inputs[0] > 6 {
    return invalid
  }
  for k = 1; k <= 5; k = k + 1 {
    if inputs[k] < 0 || inputs[k] > 100000000 {
      return invalid
    }
  }
  for k = 6; k <= 18; k = k + 1 {
    if inputs[k] < 0 || inputs[k] > 2 {
      return invalid
    }
  }
  for k = 19; k <= 29; k = k + 1 {
    if inputs[k] < 0 || inputs[k] > 3 {
      return invalid
    }
  }
  if inputs[30] < 0 || inputs[30] > inputs[31] || inputs[31] > 1000 {
    return invalid
  }
  if inputs[32] < 0 || inputs[32] > inputs[33] || inputs[33] > 64 {
    return invalid
  }
  for k = 0; k < 36; k = k + 1 {
    if table[k] < 0 || table[k] > 10 {
      return invalid
    }
  }
  for r = 0; r < 6; r = r + 1 {
    if table[6 * r] < 1 || table[6 * r] > 5 {
      return invalid
    }
  }
  let figs = @r.checked_ready(inputs, table)
  let out : FixedArray[Int32] = FixedArray::make(48, 0)
  out[0] = 1
  for k = 0; k < 47; k = k + 1 {
    out[1 + k] = figs[k]
  }
  out
}
