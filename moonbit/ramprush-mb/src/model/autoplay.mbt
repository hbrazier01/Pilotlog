///|
/// Demo autoplay — a pure, deterministic "lead line tech" policy (port of public/js/ramprush/autoplay.js).
/// Each call performs at most one action, choosing the aircraft whose slot closes first. It always fuels to the
/// placard (never the ticket) and always stows the GPU before release.
pub struct AutoAction {
  kind : String
  id : Int32
  result : ActResult
}

///|
/// Prefer the smallest spot that fits so jet spots stay free for jets.
fn best_spot(s : State, ac : Aircraft) -> String? {
  let ok = compatible_spots(s, ac)
  for id in ok {
    if id.has_prefix("GA") {
      return Some(id)
    }
  }
  for sp in spots {
    if sp.jet && ok.contains(sp.id) {
      return Some(sp.id)
    }
  }
  None
}

///|
pub fn autoplay_action(s : State) -> AutoAction? {
  if s.done {
    return None
  }
  let list = by_slot(active_aircraft(s))
  for ac in list {
    let st = next_step(ac)
    let r : AutoAction? = if st == "marshal" {
      match best_spot(s, ac) {
        Some(spot) =>
          Some({ kind: "marshal", id: ac.id, result: marshal(s, ac.id, spot), })
        None => None
      }
    } else if st == "chock" {
      Some({ kind: "chock", id: ac.id, result: chock(s, ac.id), })
    } else if st == "fuel" {
      Some({ kind: "fuel", id: ac.id, result: fuel(s, ac.id, ac.fuel), })
    } else if st == "gpu" || st == "gpuOff" {
      Some({ kind: st, id: ac.id, result: gpu(s, ac.id), })
    } else if st == "release" {
      Some({ kind: "release", id: ac.id, result: release(s, ac.id), })
    } else {
      None
    }
    match r {
      Some(a) => if a.result.ok { return r }
      None => ()
    }
  }
  None
}
