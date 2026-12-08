///|
/// Ramp Rush (MoonBit preview) page loop: view state, the per-frame tick + equipment smoothing + draw, input
/// mapping (pointer, keyboard, buttons) and player feedback. Port of the loop half of public/js/ramprush/game.js;
/// the page shell (public/js/ramprush-mb/shell.js) only builds DOM from the JSON this package returns.

///|
priv struct Game {
  mut s : @model.State
  mut running : Bool
  mut paused : Bool
  mut speed : Int32
  mut demo : Bool
  mut selected : Int32?
  mut last_ts : Double
  mut next_auto : Double
  mut flash : @render.Flash?
  eq : Array[@render.Pos]
  mut eq_init : Bool
  toasts : Array[String]
  mut panel_key : String
  mut debrief : Bool
  mut ctx : JsCtx?
  mut frames : Int32
}

///|
let g : Game = {
  s: @model.create_shift(1U, "standard", 0.0),
  running: false,
  paused: false,
  speed: 1,
  demo: false,
  selected: None,
  last_ts: 0.0,
  next_auto: 0.0,
  flash: None,
  eq: [
    { x: 0.0, y: 0.0, },
    { x: 0.0, y: 0.0, },
    { x: 0.0, y: 0.0, },
    { x: 0.0, y: 0.0, },
  ],
  eq_init: false,
  toasts: [],
  panel_key: "",
  debrief: false,
  ctx: None,
  frames: 0,
}

///|
fn toast(kind : String, msg : String) -> Unit {
  g.toasts.push(kind + "|" + msg)
}

///|
fn selected_ac() -> @model.Aircraft? {
  match g.selected {
    None => None
    Some(id) =>
      match @model.aircraft_by_id(g.s, id) {
        Some(a) => if !a.gone && a.phase != TaxiOut { Some(a) } else { None }
        None => None
      }
  }
}

///|
fn feedback(r : @model.ActResult, ac : @model.Aircraft?) -> Unit {
  if r.code == "MAJOR" {
    toast("bad", r.msg)
  } else if r.strike {
    toast("bad", r.msg)
    match ac {
      Some(a) =>
        match a.spot {
          Some(sp) =>
            g.flash = Some({ spot: sp, until: g.s.t + 1.5, bad: true, })
          None => ()
        }
      None => ()
    }
  } else if !r.ok {
    toast(if r.code == "WONT_FIT" { "bad" } else { "" }, r.msg)
  } else if r.caught {
    toast(
      "good", "MISFUEL CATCH · ticket was wrong — fueled to the placard +75",
    )
  }
}

///|
fn tick(dt : Double) -> Unit {
  if !g.running || g.s.done {
    return
  }
  @model.step(g.s, dt)
  if g.demo {
    while g.s.t >= g.next_auto && !g.s.done {
      match @model.autoplay_action(g.s) {
        Some(a) => {
          g.selected = Some(a.id)
          feedback(a.result, @model.aircraft_by_id(g.s, a.id))
        }
        None => ()
      }
      g.next_auto = g.next_auto + 0.7
    }
  }
  if g.s.done {
    g.debrief = true
  }
}

///|
#export_name("rr_attach")
pub fn attach(ctx : JsCtx) -> Unit {
  g.ctx = Some(ctx)
}

///|
#export_name("rr_start")
pub fn start(demo : Bool, length : String, seed : Double) -> Unit {
  let sd = seed.to_uint64().to_uint() // seed arrives as an unsigned 32-bit value
  g.s = @model.create_shift(sd, length, 0.0)
  g.running = true
  g.paused = false
  g.demo = demo
  g.selected = None
  g.next_auto = 0.0
  g.flash = None
  g.debrief = false
  g.panel_key = ""
  toast(
    "good",
    if demo {
      "DEMO SHIFT · watch the lead line tech"
    } else {
      "SHIFT START · Quiet Morning"
    },
  )
}

///|
/// One animation frame. ts = rAF timestamp (ms); cw/ch = canvas backing size. Returns flags:
/// 1 = shift just ended (show the debrief), 2 = dispatch panel changed (re-read rr_panel()).
#export_name("rr_frame")
pub fn frame(ts : Double, cw : Double, ch : Double) -> Int32 {
  let dt0 = if g.last_ts != 0.0 { (ts - g.last_ts) / 1000.0 } else { 0.0 }
  let dt = if dt0 < 0.1 { dt0 } else { 0.1 }
  g.last_ts = ts
  g.frames = g.frames + 1
  if g.running && !g.paused {
    tick(dt * g.speed.to_double())
  }
  let tgt = @render.equipment_targets(g.s)
  let f = if dt * 6.0 < 1.0 { dt * 6.0 } else { 1.0 }
  for k = 0; k < 4; k = k + 1 {
    let p = g.eq[k]
    if !g.eq_init {
      p.x = tgt[k].x
      p.y = tgt[k].y
    }
    p.x = p.x + (tgt[k].x - p.x) * f
    p.y = p.y + (tgt[k].y - p.y) * f
  }
  g.eq_init = true
  match g.ctx {
    Some(c) => {
      c_set_transform(c, cw / @render.w, ch / @render.h)
      @render.draw(c, g.s, g.selected, g.eq, g.flash)
    }
    None => ()
  }
  let mut flags = 0
  if g.debrief {
    g.debrief = false
    flags = flags + 1
  }
  if panel_changed() {
    flags = flags + 2
  }
  flags
}

///|
/// Draw the current state once with un-smoothed equipment positions (render parity tests).
#export_name("rr_draw_now")
pub fn draw_now(ctx : JsCtx) -> Unit {
  @render.draw(ctx, g.s, g.selected, @render.equipment_targets(g.s), g.flash)
}

///|
fn panel_list() -> Array[@model.Aircraft] {
  @model.by_slot(
    @model.active_aircraft(g.s).filter(fn(a) { a.phase != TaxiOut }),
  )
}

///|
fn panel_changed() -> Bool {
  let list = panel_list()
  if g.selected is Some(_) && selected_ac() is None {
    g.selected = None
  }
  if g.selected is None && list.length() > 0 && g.running {
    let mut pick = list[0].id
    for a in list {
      if a.phase == Queued {
        pick = a.id
        break
      }
    }
    g.selected = Some(pick)
  }
  let buf = StringBuilder()
  for a in list {
    buf.write_string(
      "\{a.id},\{a.phase.name()},\{(a.slot_at - g.s.t).ceil().to_int()},\{a.chocked},\{a.fueled},\{a.fueling},\{a.gpu_on},\{a.late};",
    )
  }
  buf.write_string("|\{g.selected.unwrap_or(-1)}|\{g.s.done}|")
  buf.write_string(
    "\{g.s.avgas_truck.busy_with.unwrap_or(-1)},\{g.s.jet_truck.busy_with.unwrap_or(-1)},\{g.s.gpu_with.unwrap_or(-1)},\{g.s.tug.busy_with.unwrap_or(-1)}|\{g.s.events.length()}|\{g.s.t > 0.0}",
  )
  let key = buf.to_string()
  if key == g.panel_key {
    false
  } else {
    g.panel_key = key
    true
  }
}

///|
/// Perform a player action. kind: marshal | chock | fuel | gpu | release; id < 0 = the selected aircraft;
/// arg = spot id (marshal) or grade (fuel). Returns the result as JSON.
#export_name("rr_act")
pub fn act(kind : String, id : Int32, arg : String) -> String {
  act_result(kind, id, arg).json().stringify()
}

///|
fn act_result(kind : String, id : Int32, arg : String) -> @model.ActResult {
  let fail = fn(code : String, msg : String) -> @model.ActResult {
    { ok: false, code, msg, strike: false, caught: false, }
  }
  if !g.running || g.s.done {
    return fail("NOT_RUNNING", "Start a shift first")
  }
  let target = if id >= 0 { Some(id) } else { g.selected }
  let ac = match target {
    Some(i) => @model.aircraft_by_id(g.s, i)
    None => None
  }
  let a = match ac {
    Some(a) => a
    None => {
      let r = fail("NO_SELECTION", "Select an aircraft first")
      feedback(r, None)
      return r
    }
  }
  let r = if kind == "marshal" {
    let r = @model.marshal(g.s, a.id, arg)
    if r.code == "CLEARANCE" || r.code == "WONT_FIT" {
      g.flash = Some({ spot: arg, until: g.s.t + 1.5, bad: true, })
    } else if r.ok {
      g.flash = Some({ spot: arg, until: g.s.t + 1.0, bad: false, })
    }
    r
  } else if kind == "chock" {
    @model.chock(g.s, a.id)
  } else if kind == "fuel" {
    @model.fuel(g.s, a.id, arg)
  } else if kind == "gpu" {
    @model.gpu(g.s, a.id)
  } else if kind == "release" {
    @model.release(g.s, a.id)
  } else {
    fail("UNKNOWN", "Unknown action")
  }
  feedback(r, Some(a))
  // A player action can end the shift (third strike, GPU drive-off): show the debrief right away. (The live JS
  // build only raises its debrief from the clock tick, which skips finished shifts, so there it never appears.)
  if g.s.done {
    g.debrief = true
  }
  g.panel_key = ""
  r
}

///|
/// Pointer / touch on the canvas, in logical 1000 x 640 coordinates.
#export_name("rr_pointer")
pub fn pointer(x : Double, y : Double) -> Unit {
  let hit = @render.hit_test(g.s, x, y)
  if hit.kind == 0 {
    return
  }
  let sel = selected_ac()
  match sel {
    Some(a) =>
      if hit.kind == 2 && a.phase == Queued {
        act_result("marshal", a.id, hit.spot) |> ignore
        return
      }
    None => ()
  }
  if hit.kind == 1 {
    select(hit.id)
  } else {
    match @model.occupant(g.s, hit.spot) {
      Some(o) => select(o.id)
      None => ()
    }
  }
}

///|
#export_name("rr_select")
pub fn select(id : Int32) -> Unit {
  g.selected = if id >= 0 { Some(id) } else { None }
  g.panel_key = ""
}

///|
#export_name("rr_cycle")
pub fn cycle(dir : Int32) -> Unit {
  let list = panel_list()
  if list.length() == 0 {
    g.selected = None
    return
  }
  let mut i = -1
  for j = 0; j < list.length(); j = j + 1 {
    if Some(list[j].id) == g.selected {
      i = j
    }
  }
  let n = list.length()
  g.selected = Some(list[((i + dir) % n + n) % n].id)
  g.panel_key = ""
}

///|
#export_name("rr_set_paused")
pub fn set_paused(v : Bool) -> Bool {
  g.paused = v && g.running && !g.s.done
  g.paused
}

///|
#export_name("rr_set_speed")
pub fn set_speed(v : Int32) -> Int32 {
  g.speed = if v == 2 { 2 } else { 1 }
  g.speed
}

///|
/// Keyboard. k = lower-cased KeyboardEvent.key. Returns 1 = handled + preventDefault, 2 = handled, 0 = ignored.
/// 4 / 8 bits signal that the pause / speed state changed (the shell refreshes those buttons).
#export_name("rr_key")
pub fn key(k : String, shift : Bool) -> Int32 {
  if k == " " || k == "p" {
    set_paused(!g.paused) |> ignore
    return 1 + 4
  }
  if k == "x" {
    set_speed(if g.speed == 2 { 1 } else { 2 }) |> ignore
    return 2 + 8
  }
  if k == "tab" || k == "n" {
    cycle(if shift { -1 } else { 1 })
    return 1
  }
  if !g.running || g.paused {
    return 0
  }
  match selected_ac() {
    Some(a) =>
      if a.phase == Queued && k.length() == 1 {
        let c = k.get_char(0).unwrap_or(' ')
        if c >= '1' && c <= '8' {
          let idx = c.to_int() - '1'.to_int()
          act_result("marshal", a.id, @model.spots[idx].id) |> ignore
          return 2
        }
      }
    None => ()
  }
  if k == "c" {
    act_result("chock", -1, "") |> ignore
  } else if k == "f" {
    act_result("fuel", -1, @model.avgas) |> ignore
  } else if k == "j" {
    act_result("fuel", -1, @model.jeta) |> ignore
  } else if k == "g" {
    act_result("gpu", -1, "") |> ignore
  } else if k == "r" {
    act_result("release", -1, "") |> ignore
  } else {
    return 0
  }
  2
}

///|
/// Advance the simulation instantly by sec simulated seconds (demo autoplay still acts).
#export_name("rr_fast_forward")
pub fn fast_forward(sec : Double) -> Unit {
  let mut left = sec
  while left > 0.0 && g.running && !g.s.done {
    let h = if left < 0.25 { left } else { 0.25 }
    tick(h)
    left = left - h
  }
  g.panel_key = ""
}

///|
/// Spawn an aircraft now (tests). ty = type key or "" for weighted; quick / bad: -1 roll, 0 no, 1 yes.
#export_name("rr_spawn")
pub fn spawn(ty : String, quick : Int32, bad : Int32) -> Int32 {
  let a = @model.spawn_aircraft(g.s, @model.type_index(ty), quick, bad)
  g.panel_key = ""
  a.id
}

///|
#export_name("rr_take_toast")
pub fn take_toast() -> String {
  if g.toasts.length() == 0 {
    ""
  } else {
    let last = g.toasts[g.toasts.length() - 1]
    g.toasts.clear()
    last
  }
}

///|
#export_name("rr_state_json")
pub fn state_json() -> String {
  g.s.json().stringify()
}

///|
#export_name("rr_summary_json")
pub fn summary_json() -> String {
  @model.summary(g.s).json().stringify()
}

///|
#export_name("rr_view_json")
pub fn view_json() -> String {
  let sel : Json = match g.selected {
    Some(i) => Json::number(i.to_double())
    None => Json::null()
  }
  let v : Json = {
    "running": Json::boolean(g.running),
    "paused": Json::boolean(g.paused),
    "speed": Json::number(g.speed.to_double()),
    "demo": Json::boolean(g.demo),
    "selectedId": sel,
    "frames": Json::number(g.frames.to_double()),
  }
  v.stringify()
}

///|
fn fmt_clock(sec : Double) -> String {
  let c = sec.ceil()
  let v = if c > 0.0 { c.to_int() } else { 0 }
  let ss = v % 60
  "\{v / 60}:" + (if ss < 10 { "0" } else { "" }) + "\{ss}"
}

///|
/// HUD line: wave text | wave class | time left | score | combo | strikes.
#export_name("rr_hud")
pub fn hud() -> String {
  let w = @model.wave_at(g.s.t, g.s.duration)
  let label = if g.running {
    (if g.s.done { "SHIFT OVER" } else { w.label.to_upper() }) +
    (if g.demo { " · DEMO" } else { "" })
  } else {
    "READY"
  }
  label +
  "|" +
  (if g.running { w.key } else { "" }) +
  "|" +
  fmt_clock(g.s.duration - g.s.t) +
  "|\{g.s.score}|\{g.s.combo}|\{g.s.strikes}"
}

///|
/// Next sensible step for an aircraft ("" if none): marshal | wait | chock | fuel | gpu | gpuOff | release.
#export_name("rr_next_step")
pub fn next_step(id : Int32) -> String {
  match @model.aircraft_by_id(g.s, id) {
    Some(a) => @model.next_step(a)
    None => ""
  }
}

///|
/// Would marshalling aircraft id to spot be accepted right now (green spot)?
#export_name("rr_spot_ok")
pub fn spot_ok(id : Int32, spot : String) -> Bool {
  match @model.aircraft_by_id(g.s, id) {
    Some(a) => @model.spot_check(g.s, a, spot).ok
    None => false
  }
}

///|
#export_name("rr_occupied")
pub fn occupied(spot : String) -> Bool {
  @model.occupant(g.s, spot) is Some(_)
}

///|
/// Selected aircraft id, or -1.
#export_name("rr_selected")
pub fn selected_id() -> Int32 {
  match selected_ac() {
    Some(a) => a.id
    None => -1
  }
}

///|
/// MoonBit build identifier shown on the preview page.
#export_name("rr_build")
pub fn build_info() -> String {
  "ramprush_mb 0.1.0 · MoonBit → JS"
}

///|
/// True once after the shift ends (clock, strikes or major incident): the shell shows the debrief.
#export_name("rr_take_debrief")
pub fn take_debrief() -> Bool {
  let d = g.debrief
  g.debrief = false
  d
}
