///|
/// SAMPLE - not for flight planning. Density altitude by the standard rule-of-thumb
/// approximation, in exact integer arithmetic:
///   PA  = field_elevation_ft + (29.92 - altimeter_inHg) * 1000
///   ISA = 15 C - 2 C per 1000 ft of PA        (= 15 - PA / 500)
///   DA  = PA + 120 ft * (OAT_C - ISA_C)
/// Scaled: altimeter in 0.01 inHg, OAT in 0.1 C, ISA deviation in 1/500 C, DA in 0.01 ft.

///|
/// Pressure altitude in feet (exact for altimeter given to 0.01 inHg).
pub fn pressure_altitude_ft(
  elev_ft : Int64,
  altimeter_hundredths : Int64,
) -> Int64 where {
  proof_require: elev_ok(elev_ft) && altimeter_ok(altimeter_hundredths),
  proof_ensure: res => {
    is_pa(res, elev_ft, altimeter_hundredths) && -10000L <= res && res <= 25000L
  },
} {
  elev_ft + (2992L - altimeter_hundredths) * 10L
}

///|
/// ISA temperature deviation (OAT - ISA) in units of 1/500 degree C:
///   500 * (OAT_tenths / 10 - (15 - PA / 500)) = 50 * OAT_tenths - 7500 + PA
pub fn isa_deviation_x500(
  pa_ft : Int64,
  oat_tenths_c : Int64,
) -> Int64 where {
  proof_require: -10000L <= pa_ft && pa_ft <= 25000L && oat_ok(oat_tenths_c),
  proof_ensure: res => res == 50L * oat_tenths_c - 7500L + pa_ft,
} {
  50L * oat_tenths_c - 7500L + pa_ft
}

///|
/// Density altitude in hundredths of a foot:
///   100 * (PA + 120 * dev_x500 / 500) = 100 * PA + 24 * dev_x500
///   (closed form: 124 * PA + 1200 * OAT_tenths - 180000)
pub fn density_altitude_x100(
  pa_ft : Int64,
  oat_tenths_c : Int64,
) -> Int64 where {
  proof_require: -10000L <= pa_ft && pa_ft <= 25000L && oat_ok(oat_tenths_c),
  proof_ensure: res => is_da_x100(res, pa_ft, oat_tenths_c),
} {
  let dev = isa_deviation_x500(pa_ft, oat_tenths_c)
  100L * pa_ft + 24L * dev
}

///|
/// Lemma: at fixed pressure altitude, DA strictly increases with temperature
/// (by exactly 12 ft per 0.1 C). Holds for every d1, d2 the spec admits, so it holds
/// for density_altitude_x100, whose postcondition is is_da_x100.
pub fn lemma_da_monotone_in_temp(
  pa_ft : Int64,
  t1 : Int64,
  t2 : Int64,
  d1 : Int64,
  d2 : Int64,
) -> Unit where {
  proof_require: -10000L <= pa_ft &&
  pa_ft <= 25000L &&
  oat_ok(t1) &&
  oat_ok(t2) &&
  is_da_x100(d1, pa_ft, t1) &&
  is_da_x100(d2, pa_ft, t2) &&
  t1 < t2,
  proof_ensure: d1 < d2 && d2 - d1 == 1200L * (t2 - t1),
} {
  ()
}

///|
/// Lemma: at fixed OAT, DA strictly increases with pressure altitude.
pub fn lemma_da_monotone_in_pa(
  p1 : Int64,
  p2 : Int64,
  t : Int64,
  d1 : Int64,
  d2 : Int64,
) -> Unit where {
  proof_require: -10000L <= p1 &&
  p2 <= 25000L &&
  oat_ok(t) &&
  is_da_x100(d1, p1, t) &&
  is_da_x100(d2, p2, t) &&
  p1 < p2,
  proof_ensure: d1 < d2,
} {
  ()
}

///|
/// Lemma: at fixed field elevation, PA strictly decreases as the altimeter setting rises.
pub fn lemma_pa_antitone_in_altimeter(
  e : Int64,
  a1 : Int64,
  a2 : Int64,
  p1 : Int64,
  p2 : Int64,
) -> Unit where {
  proof_require: elev_ok(e) &&
  altimeter_ok(a1) &&
  altimeter_ok(a2) &&
  is_pa(p1, e, a1) &&
  is_pa(p2, e, a2) &&
  a1 < a2,
  proof_ensure: p2 < p1,
} {
  ()
}

///|
/// Lemma: on a standard day (29.92 inHg and OAT = ISA) DA equals field elevation.
/// Stated for elevations that are multiples of 50 ft, where ISA is a whole 0.1 C.
pub fn lemma_standard_day(
  e : Int64,
  p : Int64,
  d : Int64,
) -> Unit where {
  proof_require: elev_ok(e) &&
  e % 50L == 0L &&
  is_pa(p, e, 2992L) &&
  is_da_x100(d, p, 150L - e / 50L),
  proof_ensure: d == 100L * e,
} {
  ()
}
