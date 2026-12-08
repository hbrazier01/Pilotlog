///|
/// JSON views with the same keys as the JS build's state / summary objects (used by the page shell, the
/// window.__rampRushMb test hook and the Node parity tests).

///|
fn opt_int(x : Int32?) -> Json {
  match x {
    Some(v) => ToJson::to_json(v)
    None => Json::null()
  }
}

///|
fn opt_str(x : String?) -> Json {
  match x {
    Some(v) => ToJson::to_json(v)
    None => Json::null()
  }
}

///|
pub fn ActResult::json(self : ActResult) -> Json {
  let m : Map[String, Json] = {
    "ok": ToJson::to_json(self.ok),
    "code": ToJson::to_json(self.code),
    "msg": ToJson::to_json(self.msg),
  }
  if self.strike {
    m["strike"] = Json::boolean(true)
  }
  if self.code == "OK" && self.msg.has_prefix("Fueling ") {
    m["caught"] = ToJson::to_json(self.caught)
  }
  Json::object(m)
}

///|
pub fn Aircraft::json(self : Aircraft) -> Json {
  let m : Map[String, Json] = {
    "id": ToJson::to_json(self.id),
    "callsign": ToJson::to_json(self.callsign),
    "type": ToJson::to_json(types[self.ty].key),
    "label": ToJson::to_json(self.label()),
    "span": ToJson::to_json(self.span),
    "len": ToJson::to_json(self.len),
    "fuel": ToJson::to_json(self.fuel),
    "ticket": ToJson::to_json(self.ticket),
    "needsGpu": ToJson::to_json(self.needs_gpu),
    "needsTow": ToJson::to_json(self.needs_tow),
    "quick": ToJson::to_json(self.quick),
    "arrivedAt": ToJson::to_json(self.arrived_at),
    "slotAt": ToJson::to_json(self.slot_at),
    "slotSecs": ToJson::to_json(self.slot_secs),
    "phase": ToJson::to_json(self.phase.name()),
    "spot": opt_str(self.spot),
    "busyUntil": ToJson::to_json(self.busy_until),
    "chocked": ToJson::to_json(self.chocked),
    "fueled": ToJson::to_json(self.fueled),
    "fueling": ToJson::to_json(self.fueling),
    "gpu": Json::string(if self.gpu_on { "on" } else { "none" }),
    "gpuDone": ToJson::to_json(self.gpu_done),
    "towed": ToJson::to_json(self.towed),
    "late": ToJson::to_json(self.late),
    "clean": ToJson::to_json(self.clean),
    "gone": ToJson::to_json(self.gone),
    "outcome": opt_str(self.outcome),
  }
  match self.points {
    Some(p) => m["points"] = ToJson::to_json(p)
    None => ()
  }
  Json::object(m)
}

///|
fn truck_json(t : Truck) -> Json {
  { "busyWith": opt_int(t.busy_with), "until": ToJson::to_json(t.until) }
}

///|
pub fn Event::json(self : Event) -> Json {
  let m : Map[String, Json] = {
    "t": ToJson::to_json(self.t),
    "kind": ToJson::to_json(self.kind),
    "msg": ToJson::to_json(self.msg),
  }
  match self.code {
    Some(c) => m["code"] = ToJson::to_json(c)
    None => ()
  }
  if self.kind != "end" {
    m["id"] = opt_int(self.id)
  }
  match self.pts {
    Some(p) => m["pts"] = ToJson::to_json(p)
    None => ()
  }
  Json::object(m)
}

///|
pub fn State::json(self : State) -> Json {
  let st = self.stats
  {
    "seed": ToJson::to_json(self.seed.to_double()),
    "rng": ToJson::to_json(self.rng.to_double()),
    "t": ToJson::to_json(self.t),
    "duration": ToJson::to_json(self.duration),
    "nextId": ToJson::to_json(self.next_id),
    "nextSpawnAt": ToJson::to_json(self.next_spawn_at),
    "callIdx": ToJson::to_json(self.call_idx),
    "aircraft": Json::array(self.aircraft.map(fn(a) { a.json() })),
    "equipment": {
      "100LL": truck_json(self.avgas_truck),
      "JET-A": truck_json(self.jet_truck),
      "gpu": { "with": opt_int(self.gpu_with) },
      "tug": truck_json(self.tug),
    },
    "score": ToJson::to_json(self.score),
    "combo": ToJson::to_json(self.combo),
    "bestCombo": ToJson::to_json(self.best_combo),
    "strikes": ToJson::to_json(self.strikes),
    "done": ToJson::to_json(self.done),
    "endReason": opt_str(self.end_reason),
    "majorIncident": opt_str(self.major_incident),
    "stats": {
      "arrived": ToJson::to_json(st.arrived),
      "onTime": ToJson::to_json(st.on_time),
      "late": ToJson::to_json(st.late),
      "missedSlots": ToJson::to_json(st.missed_slots),
      "diverted": ToJson::to_json(st.diverted),
      "misfuelStops": ToJson::to_json(st.misfuel_stops),
      "clearanceStops": ToJson::to_json(st.clearance_stops),
      "wrongSpot": ToJson::to_json(st.wrong_spot),
      "catches": ToJson::to_json(st.catches),
      "served": ToJson::to_json(st.served),
      "cleanTurns": ToJson::to_json(st.clean_turns),
    },
    "events": Json::array(self.events.map(fn(e) { e.json() })),
  }
}

///|
pub fn Summary::json(self : Summary) -> Json {
  {
    "score": ToJson::to_json(self.score),
    "rank": ToJson::to_json(self.rank),
    "rankKey": ToJson::to_json(self.rank_key),
    "endReason": opt_str(self.end_reason),
    "seconds": ToJson::to_json(self.seconds),
    "onTime": ToJson::to_json(self.on_time),
    "late": ToJson::to_json(self.late),
    "missedSlots": ToJson::to_json(self.missed_slots),
    "diverted": ToJson::to_json(self.diverted),
    "served": ToJson::to_json(self.served),
    "cleanTurns": ToJson::to_json(self.clean_turns),
    "arrived": ToJson::to_json(self.arrived),
    "leftOnRamp": ToJson::to_json(self.left_on_ramp),
    "strikes": ToJson::to_json(self.strikes),
    "misfuelStops": ToJson::to_json(self.misfuel_stops),
    "clearanceStops": ToJson::to_json(self.clearance_stops),
    "wrongSpot": ToJson::to_json(self.wrong_spot),
    "catches": ToJson::to_json(self.catches),
    "bestCombo": ToJson::to_json(self.best_combo),
    "majorIncident": opt_str(self.major_incident),
    "safetyClean": ToJson::to_json(self.safety_clean),
  }
}
