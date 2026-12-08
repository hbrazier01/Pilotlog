///|
/// Prototype computation, not an FAA determination. JS-facing glue for the proven ACS progress
/// kernel. This glue is NOT machine-proven: it range-checks every value so each kernel call meets
/// its proof_require and packs results. It is covered by MoonBit tests and by
/// test/moonbit-acs.test.mjs.

///|
#export_name("kernel_version")
pub fn kernel_version() -> String {
  "pilotlog-rules-acs/0.1.0"
}

///|
/// marks: 64 task marks (0 not started, 1 introduced, 2 proficient; unused tasks 0).
/// starts: 17 area boundaries (starts[0] = 0, strictly increasing up to starts[na] = number of
/// tasks, 1 <= na <= 16, tasks <= 64). na: number of areas.
/// Returns [status, 86 figures] as documented on checked_acs; status 1 = computed, -1 = invalid
/// input (nothing computed, figures all 0).
#export_name("acs_eval")
pub fn acs_eval(
  marks : FixedArray[Int32],
  starts : FixedArray[Int32],
  na : Int32,
) -> FixedArray[Int32] {
  let invalid : FixedArray[Int32] = FixedArray::make(87, 0)
  invalid[0] = -1
  if marks.length() != 64 || starts.length() != 17 || na < 1 || na > 16 {
    return invalid
  }
  for i = 0; i < 64; i = i + 1 {
    if marks[i] < 0 || marks[i] > 2 {
      return invalid
    }
  }
  if starts[0] != 0 || starts[na] < 1 || starts[na] > 64 {
    return invalid
  }
  for i = 0; i <= na; i = i + 1 {
    if starts[i] < 0 || starts[i] > 64 {
      return invalid
    }
  }
  for i = 0; i < na; i = i + 1 {
    if starts[i] >= starts[i + 1] {
      return invalid
    }
  }
  let figs = @a.checked_acs(marks, starts, na)
  let out : FixedArray[Int32] = FixedArray::make(87, 0)
  out[0] = 1
  for i = 0; i < 86; i = i + 1 {
    out[1 + i] = figs[i]
  }
  out
}

///|
/// vals: 86 figures (0 .. 1,000,000), sel: 86 flags (1 = the student ticked it, 0 = not).
/// Returns [status, 86 values]: the ticked figures, 0 everywhere else; status -1 = invalid input.
#export_name("acs_mask")
pub fn acs_mask(
  vals : FixedArray[Int32],
  sel : FixedArray[Int32],
) -> FixedArray[Int32] {
  let invalid : FixedArray[Int32] = FixedArray::make(87, 0)
  invalid[0] = -1
  if vals.length() != 86 || sel.length() != 86 {
    return invalid
  }
  for i = 0; i < 86; i = i + 1 {
    if sel[i] < 0 || sel[i] > 1 || vals[i] < 0 || vals[i] > 1000000 {
      return invalid
    }
  }
  let m = @a.mask_figures(vals, sel)
  let out : FixedArray[Int32] = FixedArray::make(87, 0)
  out[0] = 1
  for i = 0; i < 86; i = i + 1 {
    out[1 + i] = m[i]
  }
  out
}
