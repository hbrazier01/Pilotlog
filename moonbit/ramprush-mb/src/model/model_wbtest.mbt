///|
/// Shift with automatic traffic switched off, so tests control every arrival.
fn quiet(seed : UInt32) -> State {
  let s = create_shift(seed, "standard", 0.0)
  s.next_spawn_at = 1.0e9
  s
}

///|
fn park(s : State, ty : String, spot : String, bad : Int32) -> Aircraft raise {
  let a = spawn_aircraft(s, type_index(ty), 0, bad)
  assert_true(marshal(s, a.id, spot).ok)
  assert_true(a.phase == TaxiIn)
  step(s, time_taxi_in)
  assert_true(a.phase == Parked)
  a
}

///|
test "state transitions: queued -> taxiIn -> parked -> taxiOut -> gone" {
  let s = quiet(5)
  let a = spawn_aircraft(s, type_index("single"), 0, 0)
  assert_true(a.phase == Queued)
  assert_eq(marshal(s, a.id, "GA1").code, "OK")
  assert_eq(chock(s, a.id).code, "BUSY")
  step(s, 2.9)
  assert_true(a.phase == TaxiIn)
  step(s, 0.2)
  assert_true(a.phase == Parked)
  assert_eq(fuel(s, a.id, avgas).code, "NO_CHOCKS")
  assert_true(chock(s, a.id).ok)
  step(s, time_chocks)
  assert_true(fuel(s, a.id, avgas).ok)
  assert_eq(release(s, a.id).code, "NOT_READY")
  step(s, 6.0)
  assert_true(a.fueled)
  assert_eq(next_step(a), "release")
  assert_true(release(s, a.id).ok)
  assert_true(a.phase == TaxiOut)
  step(s, time_taxi_out)
  assert_true(a.gone)
  assert_eq(s.stats.served, 1)
}

///|
test "fuel matching: wrong grade is a MISFUEL safety strike, right grade fuels" {
  let s = quiet(9)
  let pis = park(s, "single", "GA1", 0)
  assert_true(chock(s, pis.id).ok)
  step(s, 1.5)
  let r = fuel(s, pis.id, jeta)
  assert_eq(r.code, "MISFUEL")
  assert_true(r.strike)
  assert_eq(s.strikes, 1)
  assert_eq(s.score, pts_misfuel)
  assert_eq(s.stats.misfuel_stops, 1)
  assert_false(pis.fueling)
  assert_true(fuel(s, pis.id, avgas).ok)
  let tp = park(s, "turboprop", "J1", 0)
  assert_true(chock(s, tp.id).ok)
  step(s, 1.5)
  assert_eq(fuel(s, tp.id, avgas).code, "MISFUEL")
  assert_eq(s.strikes, 2)
  assert_eq(fuel(s, tp.id, "DIESEL").code, "NO_TRUCK")
}

///|
test "bad ticket: fueling to the placard is a catch (+75)" {
  let s = quiet(11)
  let a = park(s, "lightjet", "J2", 1)
  assert_eq(a.ticket, avgas)
  assert_true(chock(s, a.id).ok)
  step(s, 1.5)
  let before = s.score
  let r = fuel(s, a.id, jeta)
  assert_true(r.ok && r.caught)
  assert_eq(s.score - before, pts_catch_bonus)
  assert_eq(s.stats.catches, 1)
}

///|
test "three strikes end the shift" {
  let s = quiet(13)
  let a = park(s, "twin", "GA2", 0)
  assert_true(chock(s, a.id).ok)
  step(s, 1.5)
  for _i = 0; _i < 3; _i = _i + 1 {
    fuel(s, a.id, jeta) |> ignore
  }
  assert_true(s.done)
  assert_eq(s.end_reason, Some("strikes"))
  assert_eq(fuel(s, a.id, avgas).code, "SHIFT_OVER")
}

///|
test "GPU still connected at release is a major incident that ends the shift" {
  let s = quiet(17)
  let a = park(s, "lightjet", "J1", 0)
  assert_eq(gpu(s, a.id).code, "NO_CHOCKS")
  assert_true(chock(s, a.id).ok)
  step(s, 1.5)
  assert_true(fuel(s, a.id, jeta).ok)
  assert_true(gpu(s, a.id).ok)
  step(s, 10.0)
  assert_eq(next_step(a), "gpuOff")
  let r = release(s, a.id)
  assert_eq(r.code, "MAJOR")
  assert_true(s.done)
  assert_eq(s.major_incident, Some("GPU_DRIVE_OFF"))
  assert_eq(summary(s).rank_key, "rookie")
}

///|
test "wingtip clearance and won't-fit" {
  let s = quiet(19)
  park(s, "midjet", "J1", 0) |> ignore
  let b = spawn_aircraft(s, type_index("midjet"), 0, 0)
  let r = marshal(s, b.id, "J2")
  assert_eq(r.code, "CLEARANCE")
  assert_eq(s.strikes, 1)
  assert_eq(s.stats.clearance_stops, 1)
  let r2 = marshal(s, b.id, "GA1")
  assert_eq(r2.code, "WONT_FIT")
  assert_eq(s.strikes, 1)
  assert_eq(s.stats.wrong_spot, 1)
  assert_true(marshal(s, b.id, "J3").ok)
  assert_eq(
    compatible_spots(s, spawn_aircraft(s, type_index("single"), 0, 0)).length(),
    6,
  )
}

///|
test "slot timer: missed slot (-60, combo reset), late pay 25%, divert after +15 s" {
  let s = quiet(23)
  let a = spawn_aircraft(s, type_index("single"), 0, 0)
  assert_eq(a.slot_secs, 50)
  let q = spawn_aircraft(s, type_index("twin"), 0, 0)
  assert_true(marshal(s, a.id, "GA1").ok)
  step(s, 3.0)
  assert_true(chock(s, a.id).ok)
  step(s, 1.5)
  assert_true(fuel(s, a.id, avgas).ok)
  s.combo = 4
  step(s, 46.0) // t = 50.5 > slot
  assert_true(a.late)
  assert_eq(s.combo, 0)
  assert_eq(s.stats.missed_slots, 1)
  let before = s.score
  assert_true(release(s, a.id).ok)
  assert_eq(a.outcome, Some("late"))
  assert_eq(s.score - before, 25)
  step(s, 4.0) // twin slot 54: late at 54, diverts after 69
  assert_true(q.late)
  assert_false(q.gone)
  step(s, 15.0)
  assert_true(q.gone)
  assert_eq(q.outcome, Some("diverted"))
}

///|
test "scoring: on-time pay = base x quick mult + 2/s left, times combo multiplier" {
  let s = quiet(29)
  let a = park(s, "single", "GA1", 0)
  assert_true(chock(s, a.id).ok)
  step(s, 1.5)
  assert_true(fuel(s, a.id, avgas).ok)
  step(s, 6.0)
  let remain = a.slot_at - s.t
  assert_true(release(s, a.id).ok)
  assert_eq(a.points, Some(js_round(100.0 + remain * 2.0).to_int()))
  assert_eq(s.combo, 1)
  let b = spawn_aircraft(s, type_index("turboprop"), 1, 0)
  assert_eq(b.slot_secs, 46)
  assert_true(marshal(s, b.id, "J1").ok)
  step(s, 3.0)
  assert_true(chock(s, b.id).ok)
  step(s, 1.5)
  assert_true(fuel(s, b.id, jeta).ok)
  step(s, 9.0)
  let remain2 = b.slot_at - s.t
  assert_true(release(s, b.id).ok)
  assert_eq(
    b.points,
    Some(js_round((180.0 * 1.5 + remain2 * 2.0) * combo_multiplier(1)).to_int()),
  )
  assert_eq(s.best_combo, 2)
}

///|
test "midsize jet: GPU + pushback with the tug" {
  let s = quiet(31)
  let a = park(s, "midjet", "J4", 0)
  assert_true(chock(s, a.id).ok)
  step(s, 1.5)
  assert_true(fuel(s, a.id, jeta).ok)
  assert_eq(release(s, a.id).code, "NOT_READY")
  step(s, 12.0)
  assert_true(gpu(s, a.id).ok)
  step(s, 2.0)
  assert_true(gpu(s, a.id).ok)
  step(s, 1.0)
  assert_true(release(s, a.id).ok)
  assert_true(a.phase == Tow)
  step(s, time_tow)
  assert_true(a.phase == TaxiOut)
  assert_true(a.towed)
}

///|
test "deterministic: same seed, same shift; demo autoplay seed 7 matches the JS build" {
  let run = fn(seed : UInt32) -> State {
    let s = create_shift(seed, "standard", 0.0)
    let mut next = 0.0
    while !s.done {
      step(s, 0.25)
      while s.t >= next && !s.done {
        autoplay_action(s) |> ignore
        next = next + 0.7
      }
    }
    s
  }
  let a = run(7)
  let b = run(7)
  assert_eq(a.json().stringify(), b.json().stringify())
  let sm = summary(a)
  // Reference values from public/js/ramprush/model.js + autoplay.js with seed 7 (see test/ramp-rush-mb.test.mjs).
  assert_eq(sm.score, 7642)
  assert_eq(sm.on_time, 17)
  assert_eq(sm.rank, "Lead Line")
  assert_true(sm.safety_clean)
}
