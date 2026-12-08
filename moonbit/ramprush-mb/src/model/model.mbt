///|
/// Ramp Rush — pure, deterministic FBO line-service model (no DOM, no clock, no host randomness).
/// A line-for-line port of public/js/ramprush/model.js: same Mulberry32 PRNG, same sub-stepped clock, same
/// messages and scoring, so a seed produces the same shift in both builds (checked by the Node parity test).
/// Safety decisions go through the proven integer kernel (@kernel).

///|
pub let avgas : String = "100LL"

///|
pub let jeta : String = "JET-A"

///|
pub let queue_limit : Int32 = 4

///|
pub struct AircraftType {
  key : String
  label : String
  span : Int32
  len : Int32
  fuel : String
  gpu : Bool
  tow : Bool
  slot : Int32
  quick_slot : Int32
  fuel_secs : Int32
  points : Int32
  turbine : Bool
}

///|
pub let types : Array[AircraftType] = [
  {
    key: "single",
    label: "Piston Single",
    span: 36,
    len: 27,
    fuel: "100LL",
    gpu: false,
    tow: false,
    slot: 50,
    quick_slot: 40,
    fuel_secs: 6,
    points: 100,
    turbine: false,
  },
  {
    key: "twin",
    label: "Piston Twin",
    span: 38,
    len: 30,
    fuel: "100LL",
    gpu: false,
    tow: false,
    slot: 54,
    quick_slot: 44,
    fuel_secs: 8,
    points: 140,
    turbine: false,
  },
  {
    key: "turboprop",
    label: "Turboprop",
    span: 54,
    len: 44,
    fuel: "JET-A",
    gpu: false,
    tow: false,
    slot: 58,
    quick_slot: 46,
    fuel_secs: 9,
    points: 180,
    turbine: true,
  },
  {
    key: "lightjet",
    label: "Light Jet",
    span: 50,
    len: 48,
    fuel: "JET-A",
    gpu: true,
    tow: false,
    slot: 62,
    quick_slot: 48,
    fuel_secs: 10,
    points: 240,
    turbine: true,
  },
  {
    key: "midjet",
    label: "Midsize Jet",
    span: 63,
    len: 60,
    fuel: "JET-A",
    gpu: true,
    tow: true,
    slot: 74,
    quick_slot: 58,
    fuel_secs: 12,
    points: 320,
    turbine: true,
  },
]

///|
pub fn type_index(key : String) -> Int32 {
  for i = 0; i < types.length(); i = i + 1 {
    if types[i].key == key {
      return i
    }
  }
  -1
}

///|
pub struct Spot {
  id : String
  jet : Bool
  max_span : Int32
  index : Int32
  pitch : Int32
}

///|
pub let spots : Array[Spot] = [
  { id: "GA1", jet: false, max_span: 45, index: 0, pitch: 50, },
  { id: "GA2", jet: false, max_span: 45, index: 1, pitch: 50, },
  { id: "GA3", jet: false, max_span: 45, index: 2, pitch: 50, },
  { id: "GA4", jet: false, max_span: 45, index: 3, pitch: 50, },
  { id: "J1", jet: true, max_span: 70, index: 0, pitch: 72, },
  { id: "J2", jet: true, max_span: 70, index: 1, pitch: 72, },
  { id: "J3", jet: true, max_span: 70, index: 2, pitch: 72, },
  { id: "J4", jet: true, max_span: 70, index: 3, pitch: 72, },
]

///|
pub fn spot_by_id(id : String) -> Spot? {
  for s in spots {
    if s.id == id {
      return Some(s)
    }
  }
  None
}

///|
pub fn neighbours(id : String) -> Array[Spot] {
  match spot_by_id(id) {
    None => []
    Some(s) =>
      spots.filter(fn(o) {
        o.jet == s.jet && @kernel.adjacent(o.index, s.index)
      })
  }
}

///|
pub let time_taxi_in : Double = 3.0

///|
pub let time_chocks : Double = 1.5

///|
pub let time_gpu_connect : Double = 2.0

///|
pub let time_gpu_disconnect : Double = 1.0

///|
pub let time_tow : Double = 4.0

///|
pub let time_taxi_out : Double = 3.0

///|
pub struct Wave {
  key : String
  label : String
  from : Double
  to : Double
  gap_lo : Double
  gap_hi : Double
  quick : Double
  bad_ticket : Double
  weights : Array[Int32] // in `types` order
}

///|
pub let waves : Array[Wave] = [
  {
    key: "quiet",
    label: "Quiet Morning",
    from: 0.0,
    to: 0.25,
    gap_lo: 13.0,
    gap_hi: 17.0,
    quick: 0.1,
    bad_ticket: 0.0,
    weights: [5, 3, 2, 1, 0],
  },
  {
    key: "rush",
    label: "Quick-Turn Rush",
    from: 0.25,
    to: 0.6,
    gap_lo: 7.0,
    gap_hi: 9.0,
    quick: 0.45,
    bad_ticket: 0.12,
    weights: [3, 2, 3, 3, 2],
  },
  {
    key: "peak",
    label: "Peak Push",
    from: 0.6,
    to: 1.0,
    gap_lo: 5.0,
    gap_hi: 7.0,
    quick: 0.35,
    bad_ticket: 0.15,
    weights: [2, 2, 3, 3, 3],
  },
]

///|
pub fn wave_at(t : Double, duration : Double) -> Wave {
  let f = if duration > 0.0 {
    let x = t / duration
    let x = if x < 0.9999 { x } else { 0.9999 }
    if x > 0.0 {
      x
    } else {
      0.0
    }
  } else {
    0.0
  }
  for w in waves {
    if f >= w.from && f < w.to {
      return w
    }
  }
  waves[waves.length() - 1]
}

///|
pub let callsigns : Array[String] = [
  "N412A", "N880J", "N27Q", "N615RX", "N903LT", "N48K", "N731PF", "N150GA", "N2214",
  "N77FX", "N560TB", "N318M", "N94WD", "N606LN", "N12RR", "N845CJ", "N390V", "N71BX",
  "N528H", "N466Z", "N233JT", "N802DR", "N19YK", "N655S",
]

///|
pub let rank_labels : Array[String] = [
  "Ramp Rookie", "Line Tech", "Lead Line", "Ramp Boss",
]

///|
pub let rank_keys : Array[String] = ["rookie", "tech", "lead", "boss"]

///|
pub fn rank_for(score : Int32, strikes : Int32, major : Bool) -> Int32 {
  @kernel.rank_index(score, strikes, if major { 1 } else { 0 })
}

///|
pub let pts_time_bonus_per_sec : Double = 2.0

///|
pub let pts_quick_turn_mult : Double = 1.5

///|
pub let pts_misfuel : Int32 = -150

///|
pub let pts_clearance : Int32 = -120

///|
pub let pts_wrong_spot : Int32 = -25

///|
pub let pts_missed_slot : Int32 = -60

///|
pub let pts_catch_bonus : Int32 = 75

///|
pub let pts_gpu_incident : Int32 = -300

///|
pub fn combo_multiplier(combo : Int32) -> Double {
  1.0 + 0.1 * @kernel.combo_steps(combo).to_double()
}

///|
/// JS Math.round for the non-negative / ordinary values this game produces.
pub fn js_round(x : Double) -> Double {
  (x + 0.5).floor()
}

///|
#derive(Eq)
pub(all) enum Phase {
  Queued
  TaxiIn
  Parked
  Tow
  TaxiOut
}

///|
pub fn Phase::name(self : Phase) -> String {
  match self {
    Queued => "queued"
    TaxiIn => "taxiIn"
    Parked => "parked"
    Tow => "tow"
    TaxiOut => "taxiOut"
  }
}

///|
pub struct Aircraft {
  id : Int32
  callsign : String
  ty : Int32
  span : Int32
  len : Int32
  fuel : String
  ticket : String
  needs_gpu : Bool
  needs_tow : Bool
  quick : Bool
  arrived_at : Double
  slot_at : Double
  slot_secs : Int32
  mut phase : Phase
  mut spot : String?
  mut busy_until : Double
  mut chocked : Bool
  mut fueled : Bool
  mut fueling : Bool
  mut gpu_on : Bool
  mut gpu_done : Bool
  mut towed : Bool
  mut late : Bool
  mut clean : Bool
  mut gone : Bool
  mut outcome : String?
  mut points : Int32?
}

///|
pub fn Aircraft::label(self : Aircraft) -> String {
  types[self.ty].label
}

///|
pub struct Truck {
  mut busy_with : Int32?
  mut until : Double
}

///|
pub struct Stats {
  mut arrived : Int32
  mut on_time : Int32
  mut late : Int32
  mut missed_slots : Int32
  mut diverted : Int32
  mut misfuel_stops : Int32
  mut clearance_stops : Int32
  mut wrong_spot : Int32
  mut catches : Int32
  mut served : Int32
  mut clean_turns : Int32
}

///|
pub struct Event {
  t : Double
  kind : String
  msg : String
  code : String?
  id : Int32?
  pts : Int32?
}

///|
pub struct State {
  seed : UInt32
  mut rng : UInt32
  mut t : Double
  duration : Double
  mut next_id : Int32
  mut next_spawn_at : Double
  mut call_idx : Int32
  aircraft : Array[Aircraft]
  avgas_truck : Truck
  jet_truck : Truck
  mut gpu_with : Int32?
  tug : Truck
  mut score : Int32
  mut combo : Int32
  mut best_combo : Int32
  mut strikes : Int32
  mut done : Bool
  mut end_reason : String?
  mut major_incident : String?
  stats : Stats
  events : Array[Event]
}

///|
pub fn shift_seconds(length : String) -> Double {
  if length == "short" {
    120.0
  } else {
    180.0
  }
}

///|
/// createShift({ seed, length, duration }). duration <= 0 means "from length".
pub fn create_shift(seed : UInt32, length : String, duration : Double) -> State {
  let d = if duration > 0.0 { duration } else { shift_seconds(length) }
  {
    seed,
    rng: if seed == 0U {
      1U
    } else {
      seed
    },
    t: 0.0,
    duration: d,
    next_id: 1,
    next_spawn_at: 2.0,
    call_idx: 0,
    aircraft: [],
    avgas_truck: { busy_with: None, until: 0.0, },
    jet_truck: { busy_with: None, until: 0.0, },
    gpu_with: None,
    tug: { busy_with: None, until: 0.0, },
    score: 0,
    combo: 0,
    best_combo: 0,
    strikes: 0,
    done: false,
    end_reason: None,
    major_incident: None,
    stats: {
      arrived: 0,
      on_time: 0,
      late: 0,
      missed_slots: 0,
      diverted: 0,
      misfuel_stops: 0,
      clearance_stops: 0,
      wrong_spot: 0,
      catches: 0,
      served: 0,
      clean_turns: 0,
    },
    events: [],
  }
}

///|
pub fn State::truck(self : State, grade : String) -> Truck {
  if grade == avgas {
    self.avgas_truck
  } else {
    self.jet_truck
  }
}

///|
/// Mulberry32 over the 32-bit state (bit-identical to the JS version).
pub fn next_random(s : State) -> Double {
  let a0 = s.rng + 0x6d2b79f5U
  s.rng = a0
  let mut a = (a0 ^ (a0 >> 15)) * (a0 | 1U)
  a = a ^ (a + (a ^ (a >> 7)) * (a | 61U))
  (a ^ (a >> 14)).to_double() / 4294967296.0
}

///|
fn pick_weighted(s : State, weights : Array[Int32]) -> Int32 {
  let mut total = 0
  let mut last = 0
  for i = 0; i < weights.length(); i = i + 1 {
    if weights[i] > 0 {
      total = total + weights[i]
      last = i
    }
  }
  let mut r = next_random(s) * total.to_double()
  for i = 0; i < weights.length(); i = i + 1 {
    if weights[i] > 0 {
      r = r - weights[i].to_double()
      if r < 0.0 {
        return i
      }
    }
  }
  last
}

///|
fn round1(t : Double) -> Double {
  js_round(t * 10.0) / 10.0
}

///|
fn log(
  s : State,
  kind : String,
  msg : String,
  id : Int32?,
  code : Int32?,
  pts : Int32?,
) -> Unit {
  ignore(code)
  log_code(s, kind, msg, id, None, pts)
}

///|
fn log_code(
  s : State,
  kind : String,
  msg : String,
  id : Int32?,
  code : String?,
  pts : Int32?,
) -> Unit {
  s.events.push({ t: round1(s.t), kind, msg, code, id, pts, })
  if s.events.length() > 60 {
    s.events.remove(0) |> ignore
  }
}

///|
/// Spawn one aircraft now. ty = -1 for weighted pick; quick / bad_ticket: -1 = roll, 0 = no, 1 = yes.
pub fn spawn_aircraft(
  s : State,
  ty : Int32,
  quick : Int32,
  bad_ticket : Int32,
) -> Aircraft {
  let wave = wave_at(s.t, s.duration)
  let key = if ty >= 0 && ty < types.length() {
    ty
  } else {
    pick_weighted(s, wave.weights)
  }
  let tt = types[key]
  let is_quick = if quick >= 0 {
    quick == 1
  } else {
    next_random(s) < wave.quick && tt.turbine
  }
  let wrong = if bad_ticket >= 0 {
    bad_ticket == 1
  } else {
    next_random(s) < wave.bad_ticket
  }
  let callsign = callsigns[s.call_idx % callsigns.length()]
  s.call_idx = s.call_idx + 1
  let slot = if is_quick { tt.quick_slot } else { tt.slot }
  let ac : Aircraft = {
    id: s.next_id,
    callsign,
    ty: key,
    span: tt.span,
    len: tt.len,
    fuel: tt.fuel,
    ticket: if wrong {
      if tt.fuel == avgas {
        jeta
      } else {
        avgas
      }
    } else {
      tt.fuel
    },
    needs_gpu: tt.gpu,
    needs_tow: tt.tow,
    quick: is_quick,
    arrived_at: s.t,
    slot_at: s.t + slot.to_double(),
    slot_secs: slot,
    phase: Queued,
    spot: None,
    busy_until: 0.0,
    chocked: false,
    fueled: false,
    fueling: false,
    gpu_on: false,
    gpu_done: false,
    towed: false,
    late: false,
    clean: true,
    gone: false,
    outcome: None,
    points: None,
  }
  s.next_id = s.next_id + 1
  s.aircraft.push(ac)
  s.stats.arrived = s.stats.arrived + 1
  log(
    s,
    "arrive",
    callsign +
    " " +
    tt.label +
    " inbound" +
    (if is_quick { " · QUICK TURN" } else { "" }),
    Some(ac.id),
    None,
    None,
  )
  ac
}

///|
pub fn active_aircraft(s : State) -> Array[Aircraft] {
  s.aircraft.filter(fn(a) { !a.gone })
}

///|
pub fn queued_aircraft(s : State) -> Array[Aircraft] {
  s.aircraft.filter(fn(a) { !a.gone && a.phase == Queued })
}

///|
pub fn aircraft_by_id(s : State, id : Int32) -> Aircraft? {
  for a in s.aircraft {
    if a.id == id {
      return Some(a)
    }
  }
  None
}

///|
pub fn occupant(s : State, spot_id : String) -> Aircraft? {
  for a in s.aircraft {
    if !a.gone {
      match a.spot {
        Some(x) => if x == spot_id { return Some(a) }
        None => ()
      }
    }
  }
  None
}

///|
pub(all) struct ActResult {
  ok : Bool
  code : String
  msg : String
  strike : Bool
  caught : Bool
}

///|
fn res(ok : Bool, code : String, msg : String) -> ActResult {
  { ok, code, msg, strike: false, caught: false, }
}

///|
pub fn spot_check(s : State, ac : Aircraft, spot_id : String) -> ActResult {
  let sp = match spot_by_id(spot_id) {
    None => return res(false, "NO_SPOT", "Unknown spot")
    Some(x) => x
  }
  match occupant(s, spot_id) {
    Some(occ) =>
      if occ.id != ac.id {
        return res(false, "OCCUPIED", sp.id + " is occupied by " + occ.callsign)
      }
    None => ()
  }
  if !@kernel.spot_fits(ac.span, sp.max_span) {
    return res(
      false,
      "WONT_FIT",
      ac.label() +
      " (\{ac.span} ft span) won't fit " +
      sp.id +
      " (max \{sp.max_span} ft)",
    )
  }
  for n in neighbours(spot_id) {
    match occupant(s, n.id) {
      Some(o) =>
        if o.id != ac.id && !@kernel.clearance_ok(ac.span, o.span, sp.pitch) {
          return res(
            false,
            "CLEARANCE",
            "Wingtip clearance: \{ac.span} ft next to " +
            o.callsign +
            " (\{o.span} ft) in " +
            n.id +
            " leaves < \{@kernel.clearance_buffer_ft} ft",
          )
        }
      None => ()
    }
  }
  res(true, "OK", sp.id + " clear")
}

///|
pub fn compatible_spots(s : State, ac : Aircraft) -> Array[String] {
  let out = []
  for sp in spots {
    if spot_check(s, ac, sp.id).ok {
      out.push(sp.id)
    }
  }
  out
}

///|
fn end_shift(s : State, reason : String) -> Unit {
  if s.done {
    return
  }
  s.done = true
  s.end_reason = Some(reason)
  log(
    s,
    "end",
    if reason == "time" {
      "Shift complete"
    } else if reason == "strikes" {
      "Three safety strikes — shift stopped"
    } else {
      "Major incident — shift stopped"
    },
    None,
    None,
    None,
  )
}

///|
fn strike(
  s : State,
  ac : Aircraft,
  code : String,
  msg : String,
  penalty : Int32,
) -> ActResult {
  s.strikes = @kernel.add_strike(s.strikes)
  s.combo = 0
  s.score = s.score + penalty
  ac.clean = false
  log_code(s, "strike", msg, Some(ac.id), Some(code), None)
  if @kernel.strikes_end_shift(s.strikes) {
    end_shift(s, "strikes")
  }
  { ok: false, code, msg, strike: true, caught: false, }
}

///|
fn check_ac(s : State, id : Int32) -> Result[Aircraft, ActResult] {
  if s.done {
    return Err(res(false, "SHIFT_OVER", "Shift is over"))
  }
  match aircraft_by_id(s, id) {
    None => Err(res(false, "NO_AIRCRAFT", "No such aircraft on the ramp"))
    Some(ac) =>
      if ac.gone {
        Err(res(false, "NO_AIRCRAFT", "No such aircraft on the ramp"))
      } else if ac.busy_until > s.t + 1.0e-9 {
        Err(res(false, "BUSY", ac.callsign + " is busy"))
      } else {
        Ok(ac)
      }
  }
}

///|
pub fn marshal(s : State, id : Int32, spot_id : String) -> ActResult {
  let ac = match check_ac(s, id) {
    Err(r) => return r
    Ok(a) => a
  }
  if ac.phase != Queued {
    return res(false, "NOT_QUEUED", ac.callsign + " is already parked")
  }
  let chk = spot_check(s, ac, spot_id)
  if chk.code == "CLEARANCE" {
    s.stats.clearance_stops = s.stats.clearance_stops + 1
    return strike(
      s,
      ac,
      "CLEARANCE",
      "WINGTIP CLEARANCE — STOP. " + chk.msg,
      pts_clearance,
    )
  }
  if chk.code == "WONT_FIT" {
    s.stats.wrong_spot = s.stats.wrong_spot + 1
    s.score = s.score + pts_wrong_spot
    ac.clean = false
    log(s, "warn", chk.msg, Some(id), None, None)
    return res(false, chk.code, chk.msg)
  }
  if !chk.ok {
    return res(false, chk.code, chk.msg)
  }
  ac.phase = TaxiIn
  ac.spot = Some(spot_id)
  ac.busy_until = s.t + time_taxi_in
  log(
    s,
    "marshal",
    ac.callsign + " marshalled to " + spot_id,
    Some(id),
    None,
    None,
  )
  res(true, "OK", "Marshalling " + ac.callsign + " to " + spot_id)
}

///|
pub fn chock(s : State, id : Int32) -> ActResult {
  let ac = match check_ac(s, id) {
    Err(r) => return r
    Ok(a) => a
  }
  if ac.phase != Parked {
    return res(false, "NOT_PARKED", ac.callsign + " isn't parked yet")
  }
  if ac.chocked {
    return res(false, "DONE", "Chocks & cones already set")
  }
  ac.chocked = true
  ac.busy_until = s.t + time_chocks
  log(s, "chock", ac.callsign + " chocked & coned", Some(id), None, None)
  res(true, "OK", "Chocks in, cones out")
}

///|
fn grade_code(g : String) -> Int32 {
  if g == avgas {
    0
  } else {
    1
  }
}

///|
pub fn fuel(s : State, id : Int32, grade : String) -> ActResult {
  let ac = match check_ac(s, id) {
    Err(r) => return r
    Ok(a) => a
  }
  if grade != avgas && grade != jeta {
    return res(false, "NO_TRUCK", "Unknown truck")
  }
  if ac.phase != Parked {
    return res(false, "NOT_PARKED", ac.callsign + " isn't parked yet")
  }
  if !ac.chocked {
    return res(false, "NO_CHOCKS", "Chocks & cones before fueling")
  }
  if ac.fueled {
    return res(false, "DONE", "Already fueled")
  }
  if ac.fueling {
    return res(false, "FUELING", "Already fueling")
  }
  let engine = if types[ac.ty].turbine { 1 } else { 0 }
  if !@kernel.fuel_matches(engine, grade_code(grade)) {
    s.stats.misfuel_stops = s.stats.misfuel_stops + 1
    return strike(
      s,
      ac,
      "MISFUEL",
      "MISFUEL PREVENTED — SAFETY STOP. " +
      ac.label() +
      " " +
      ac.callsign +
      " takes " +
      ac.fuel +
      " only, not " +
      grade +
      ".",
      pts_misfuel,
    )
  }
  let truck = s.truck(grade)
  if truck.busy_with is Some(_) {
    return res(false, "TRUCK_BUSY", grade + " truck is busy")
  }
  let secs = types[ac.ty].fuel_secs
  truck.busy_with = Some(ac.id)
  truck.until = s.t + secs.to_double()
  ac.fueling = true
  let caught = ac.ticket != ac.fuel
  if caught {
    s.stats.catches = s.stats.catches + 1
    s.score = s.score + pts_catch_bonus
    log(
      s,
      "catch",
      "CAUGHT: ticket said " +
      ac.ticket +
      ", placard says " +
      ac.fuel +
      ". Fueled to the placard.",
      Some(id),
      None,
      None,
    )
  }
  log(s, "fuel", grade + " truck fueling " + ac.callsign, Some(id), None, None)
  {
    ok: true,
    code: "OK",
    msg: "Fueling " + ac.callsign + " with " + grade,
    strike: false,
    caught,
  }
}

///|
pub fn gpu(s : State, id : Int32) -> ActResult {
  let ac = match check_ac(s, id) {
    Err(r) => return r
    Ok(a) => a
  }
  if ac.phase != Parked {
    return res(false, "NOT_PARKED", ac.callsign + " isn't parked yet")
  }
  if ac.gpu_on {
    ac.gpu_on = false
    s.gpu_with = None
    ac.busy_until = s.t + time_gpu_disconnect
    log(s, "gpu", "GPU disconnected from " + ac.callsign, Some(id), None, None)
    return res(true, "OK", "GPU disconnected & stowed")
  }
  if !ac.needs_gpu {
    return res(false, "NOT_REQUESTED", "No GPU requested")
  }
  if ac.gpu_done {
    return res(false, "DONE", "GPU service already done")
  }
  if !ac.chocked {
    return res(false, "NO_CHOCKS", "Chocks & cones before the GPU")
  }
  if s.gpu_with is Some(_) {
    return res(false, "GPU_BUSY", "GPU cart is on another aircraft")
  }
  ac.gpu_on = true
  ac.gpu_done = true
  s.gpu_with = Some(ac.id)
  ac.busy_until = s.t + time_gpu_connect
  log(s, "gpu", "GPU connected to " + ac.callsign, Some(id), None, None)
  res(true, "OK", "GPU connected")
}

///|
pub fn readiness(ac : Aircraft) -> Array[String] {
  let missing = []
  if ac.phase != Parked {
    missing.push("parked")
  }
  if !ac.chocked {
    missing.push("chocks")
  }
  if !ac.fueled {
    missing.push("fuel")
  }
  if ac.needs_gpu && !ac.gpu_done {
    missing.push("gpu")
  }
  missing
}

///|
fn join(xs : Array[String], sep : String) -> String {
  let mut out = ""
  for i = 0; i < xs.length(); i = i + 1 {
    if i > 0 {
      out = out + sep
    }
    out = out + xs[i]
  }
  out
}

///|
pub fn release(s : State, id : Int32) -> ActResult {
  let ac = match check_ac(s, id) {
    Err(r) => return r
    Ok(a) => a
  }
  if ac.phase != Parked {
    return res(false, "NOT_PARKED", ac.callsign + " isn't parked yet")
  }
  let missing = readiness(ac)
  let outcome = @kernel.release_outcome(
    missing.length(),
    if ac.gpu_on {
      1
    } else {
      0
    },
  )
  if outcome == 0 {
    return res(
      false,
      "NOT_READY",
      ac.callsign + " not ready: " + join(missing, ", "),
    )
  }
  if outcome == 1 {
    s.score = s.score + pts_gpu_incident
    s.combo = 0
    ac.clean = false
    s.major_incident = Some("GPU_DRIVE_OFF")
    log(
      s,
      "major",
      "MAJOR INCIDENT — " +
      ac.callsign +
      " released with the GPU still connected (cable drive-off).",
      Some(id),
      None,
      None,
    )
    end_shift(s, "major")
    return {
      ok: false,
      code: "MAJOR",
      msg: "MAJOR INCIDENT — released with GPU connected. Shift over.",
      strike: true,
      caught: false,
    }
  }
  if ac.needs_tow {
    if s.tug.busy_with is Some(_) {
      return res(false, "TUG_BUSY", "Tug is busy")
    }
    s.tug.busy_with = Some(ac.id)
    s.tug.until = s.t + time_tow
    ac.phase = Tow
    ac.busy_until = s.t + time_tow
    log(s, "tow", "Tug pushing back " + ac.callsign, Some(id), None, None)
    return res(true, "OK", "Pushback for " + ac.callsign)
  }
  start_departure(s, ac)
  res(true, "OK", ac.callsign + " released")
}

///|
fn start_departure(s : State, ac : Aircraft) -> Unit {
  ac.phase = TaxiOut
  ac.busy_until = s.t + time_taxi_out
  ac.chocked = false
  ac.towed = ac.needs_tow
  let tt = types[ac.ty]
  if !ac.late && s.t <= ac.slot_at {
    let remain0 = ac.slot_at - s.t
    let remain = if remain0 > 0.0 { remain0 } else { 0.0 }
    let base = tt.points.to_double() *
      (if ac.quick { pts_quick_turn_mult } else { 1.0 }) +
      remain * pts_time_bonus_per_sec
    let pts = js_round(base * combo_multiplier(s.combo)).to_int()
    s.score = s.score + pts
    s.combo = s.combo + 1
    if s.combo > s.best_combo {
      s.best_combo = s.combo
    }
    s.stats.on_time = s.stats.on_time + 1
    if ac.clean {
      s.stats.clean_turns = s.stats.clean_turns + 1
    }
    ac.outcome = Some("onTime")
    ac.points = Some(pts)
    log(
      s,
      "depart",
      ac.callsign +
      " off the blocks ON TIME +\{pts}" +
      (if s.combo > 1 { " · COMBO ×\{s.combo}" } else { "" }),
      Some(ac.id),
      None,
      Some(pts),
    )
  } else {
    let pts = @kernel.late_points(tt.points)
    s.score = s.score + pts
    s.stats.late = s.stats.late + 1
    ac.outcome = Some("late")
    ac.points = Some(pts)
    log(
      s,
      "depart",
      ac.callsign + " departed LATE +\{pts}",
      Some(ac.id),
      None,
      Some(pts),
    )
  }
  s.stats.served = s.stats.served + 1
}

///|
/// Advance the simulation by dt seconds (sub-stepped at 0.1 s for determinism).
pub fn step(s : State, dt : Double) -> Unit {
  if s.done {
    return
  }
  let mut left = if dt > 0.0 { dt } else { 0.0 }
  while left > 1.0e-9 && !s.done {
    let h = if left < 0.1 { left } else { 0.1 }
    left = left - h
    s.t = s.t + h
    for grade in [avgas, jeta] {
      let tr = s.truck(grade)
      match tr.busy_with {
        Some(bid) =>
          if s.t >= tr.until - 1.0e-9 {
            tr.busy_with = None
            match aircraft_by_id(s, bid) {
              Some(ac) =>
                if !ac.gone {
                  ac.fueling = false
                  ac.fueled = true
                  log(
                    s,
                    "fuel",
                    ac.callsign + " fueled (" + grade + ")",
                    Some(ac.id),
                    None,
                    None,
                  )
                }
              None => ()
            }
          }
        None => ()
      }
    }
    // index loop: start_departure never adds aircraft, so the array is stable during this pass
    for i = 0; i < s.aircraft.length(); i = i + 1 {
      let ac = s.aircraft[i]
      if ac.gone {
        continue
      }
      if ac.phase == TaxiIn && s.t >= ac.busy_until - 1.0e-9 {
        ac.phase = Parked
        log(
          s,
          "park",
          ac.callsign + " on " + ac.spot.unwrap_or(""),
          Some(ac.id),
          None,
          None,
        )
      } else if ac.phase == Tow && s.t >= ac.busy_until - 1.0e-9 {
        s.tug.busy_with = None
        start_departure(s, ac)
      } else if ac.phase == TaxiOut && s.t >= ac.busy_until - 1.0e-9 {
        ac.gone = true
        ac.spot = None
      }
      if !ac.gone && !ac.late && ac.phase != TaxiOut && s.t > ac.slot_at {
        ac.late = true
        ac.clean = false
        s.stats.missed_slots = s.stats.missed_slots + 1
        s.combo = 0
        s.score = s.score + pts_missed_slot
        log(s, "missed", ac.callsign + " MISSED SLOT", Some(ac.id), None, None)
      }
    }
    for i = 0; i < s.aircraft.length(); i = i + 1 {
      let ac = s.aircraft[i]
      if !ac.gone && ac.phase == Queued && s.t > ac.slot_at + 15.0 {
        ac.gone = true
        ac.outcome = Some("diverted")
        s.stats.diverted = s.stats.diverted + 1
        log(
          s,
          "divert",
          ac.callsign + " diverted to another FBO",
          Some(ac.id),
          None,
          None,
        )
      }
    }
    if s.t >= s.next_spawn_at && s.t < s.duration - 8.0 {
      if queued_aircraft(s).length() < queue_limit {
        spawn_aircraft(s, -1, -1, -1) |> ignore
      }
      let w = wave_at(s.t, s.duration)
      s.next_spawn_at = s.t +
        (w.gap_lo + (w.gap_hi - w.gap_lo) * next_random(s))
    }
    if s.t >= s.duration - 1.0e-6 {
      s.t = s.duration
      end_shift(s, "time")
    }
  }
}

///|
pub struct Summary {
  score : Int32
  rank : String
  rank_key : String
  end_reason : String?
  seconds : Int32
  on_time : Int32
  late : Int32
  missed_slots : Int32
  diverted : Int32
  served : Int32
  clean_turns : Int32
  arrived : Int32
  left_on_ramp : Int32
  strikes : Int32
  misfuel_stops : Int32
  clearance_stops : Int32
  wrong_spot : Int32
  catches : Int32
  best_combo : Int32
  major_incident : String?
  safety_clean : Bool
}

///|
pub fn summary(s : State) -> Summary {
  let r = rank_for(s.score, s.strikes, s.major_incident is Some(_))
  let on_ramp = active_aircraft(s).filter(fn(a) { a.phase != TaxiOut }).length()
  {
    score: s.score,
    rank: rank_labels[r],
    rank_key: rank_keys[r],
    end_reason: s.end_reason,
    seconds: js_round(s.t).to_int(),
    on_time: s.stats.on_time,
    late: s.stats.late,
    missed_slots: s.stats.missed_slots,
    diverted: s.stats.diverted,
    served: s.stats.served,
    clean_turns: s.stats.clean_turns,
    arrived: s.stats.arrived,
    left_on_ramp: on_ramp,
    strikes: s.strikes,
    misfuel_stops: s.stats.misfuel_stops,
    clearance_stops: s.stats.clearance_stops,
    wrong_spot: s.stats.wrong_spot,
    catches: s.stats.catches,
    best_combo: s.best_combo,
    major_incident: s.major_incident,
    safety_clean: s.strikes == 0 && s.major_incident is None,
  }
}

///|
/// Next sensible step: "", "marshal", "wait", "chock", "fuel", "gpu", "gpuOff", "release".
pub fn next_step(ac : Aircraft) -> String {
  if ac.gone {
    return ""
  }
  if ac.phase == Queued {
    return "marshal"
  }
  if ac.phase != Parked {
    return "wait"
  }
  if !ac.chocked {
    return "chock"
  }
  if !ac.fueled && !ac.fueling {
    return "fuel"
  }
  if ac.needs_gpu && !ac.gpu_done {
    return "gpu"
  }
  if ac.fueling {
    return "wait"
  }
  if ac.gpu_on {
    return "gpuOff"
  }
  "release"
}

///|
/// Stable sort of aircraft by slot time (matches Array.prototype.sort stability in the JS build).
pub fn by_slot(list : Array[Aircraft]) -> Array[Aircraft] {
  let out : Array[Aircraft] = []
  for a in list {
    let mut i = out.length()
    while i > 0 && out[i - 1].slot_at > a.slot_at {
      i = i - 1
    }
    out.insert(i, a)
  }
  out
}
