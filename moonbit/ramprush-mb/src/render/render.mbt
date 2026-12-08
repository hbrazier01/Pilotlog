///|
/// Ramp Rush canvas renderer + ramp geometry (port of public/js/ramprush/render.js).
/// Geometry helpers are pure; draw() only talks to the abstract Canvas trait, so tests can record the exact
/// draw-call stream and the web package binds it to a real CanvasRenderingContext2D through JS FFI.
/// Logical canvas = 1000 x 640.

///|
pub let w : Double = 1000.0

///|
pub let h : Double = 640.0

///|
pub let px_per_ft : Double = 2.15

///|
let taxi_y : Double = 92.0

///|
let pi : Double = 3.141592653589793

///|
pub(all) struct Pos {
  mut x : Double
  mut y : Double
}

///|
/// Equipment order everywhere: 0 = 100LL truck, 1 = JET-A truck, 2 = GPU cart, 3 = tug.
pub let homes : Array[Pos] = [
  { x: 880.0, y: 190.0, },
  { x: 950.0, y: 190.0, },
  { x: 860.0, y: 560.0, },
  { x: 940.0, y: 560.0, },
]

///|
let exit_x : Double = 1060.0

///|
pub struct Rect {
  x : Double
  y : Double
  w : Double
  h : Double
  cx : Double
  cy : Double
}

///|
pub fn spot_rect(id : String) -> Rect? {
  match @model.spot_by_id(id) {
    None => None
    Some(s) => {
      let i = s.index.to_double()
      if s.jet {
        Some({
          x: 30.0 + i * 160.0,
          y: 160.0,
          w: 152.0,
          h: 160.0,
          cx: 30.0 + i * 160.0 + 76.0,
          cy: 240.0,
        })
      } else {
        Some({
          x: 30.0 + i * 112.0,
          y: 366.0,
          w: 104.0,
          h: 118.0,
          cx: 30.0 + i * 112.0 + 52.0,
          cy: 425.0,
        })
      }
    }
  }
}

///|
pub fn queue_pos(i : Int32) -> Pos {
  { x: 110.0 + i.to_double() * 150.0, y: taxi_y, }
}

///|
fn lerp(a : Double, b : Double, f : Double) -> Double {
  let c = if f < 1.0 { f } else { 1.0 }
  let c = if c > 0.0 { c } else { 0.0 }
  a + (b - a) * c
}

///|
pub struct Pose {
  x : Double
  y : Double
  rot : Double
  scale : Double
}

///|
pub fn aircraft_pose(s : @model.State, ac : @model.Aircraft) -> Pose {
  if ac.phase == Queued {
    let q = @model.queued_aircraft(s)
    let mut idx = 0
    for i = 0; i < q.length(); i = i + 1 {
      if q[i].id == ac.id {
        idx = i
      }
    }
    let p = queue_pos(idx)
    return { x: p.x, y: p.y, rot: pi / 2.0, scale: 0.55, }
  }
  let (rcx, rcy) = match ac.spot.map(spot_rect) {
    Some(Some(r)) => (r.cx, r.cy)
    _ => (exit_x, taxi_y)
  }
  match ac.phase {
    TaxiIn => {
      let f = 1.0 - (ac.busy_until - s.t) / @model.time_taxi_in
      let from = queue_pos(0)
      if f < 0.5 {
        {
          x: lerp(from.x, rcx, f * 2.0),
          y: taxi_y,
          rot: pi / 2.0,
          scale: lerp(0.55, 0.8, f * 2.0),
        }
      } else {
        {
          x: rcx,
          y: lerp(taxi_y, rcy, (f - 0.5) * 2.0),
          rot: pi,
          scale: lerp(0.8, 1.0, (f - 0.5) * 2.0),
        }
      }
    }
    Tow => {
      let f = 1.0 - (ac.busy_until - s.t) / @model.time_tow
      { x: rcx, y: lerp(rcy, rcy - 40.0, f), rot: pi, scale: 1.0, }
    }
    TaxiOut => {
      let f = 1.0 - (ac.busy_until - s.t) / @model.time_taxi_out
      let y0 = if ac.towed { rcy - 40.0 } else { rcy }
      if f < 0.4 {
        {
          x: rcx,
          y: lerp(y0, taxi_y, f / 0.4),
          rot: 0.0,
          scale: lerp(1.0, 0.8, f / 0.4),
        }
      } else {
        {
          x: lerp(rcx, exit_x, (f - 0.4) / 0.6),
          y: taxi_y,
          rot: pi / 2.0,
          scale: 0.8,
        }
      }
    }
    _ => { x: rcx, y: rcy, rot: pi, scale: 1.0, }
  }
}

///|
fn find_active(s : @model.State, id : Int32?) -> @model.Aircraft? {
  match id {
    None => None
    Some(i) => {
      for a in s.aircraft {
        if a.id == i && !a.gone {
          return Some(a)
        }
      }
      None
    }
  }
}

///|
fn equipment_with(s : @model.State, k : Int32) -> Int32? {
  match k {
    0 => s.avgas_truck.busy_with
    1 => s.jet_truck.busy_with
    2 => s.gpu_with
    _ => s.tug.busy_with
  }
}

///|
/// Equipment target positions (truck beside the wing, GPU at the nose, tug on the nosewheel).
pub fn equipment_targets(s : @model.State) -> Array[Pos] {
  let out : Array[Pos] = []
  for k = 0; k < 4; k = k + 1 {
    match find_active(s, equipment_with(s, k)) {
      None => out.push({ x: homes[k].x, y: homes[k].y, })
      Some(ac) => {
        let p = aircraft_pose(s, ac)
        let half = ac.span.to_double() * px_per_ft / 2.0
        let len = ac.len.to_double()
        if k == 2 {
          out.push({ x: p.x - 26.0, y: p.y + len * px_per_ft / 2.0 - 6.0, })
        } else if k == 3 {
          out.push({ x: p.x, y: p.y - len * px_per_ft / 2.0 - 12.0, })
        } else {
          out.push({ x: p.x + half * 0.55, y: p.y + 30.0, })
        }
      }
    }
  }
  out
}

///|
/// Hit test in logical coords. Aircraft win over spots. kind: 0 = none, 1 = aircraft (id), 2 = spot (spot).
pub struct Hit {
  kind : Int32
  id : Int32
  spot : String
}

///|
pub fn hit_test(s : @model.State, x : Double, y : Double) -> Hit {
  let mut best = -1
  let mut best_d = 1.0e300
  for ac in @model.active_aircraft(s) {
    let p = aircraft_pose(s, ac)
    let r0 = ac.span.to_double() * px_per_ft * p.scale / 2.2
    let r = if r0 > 26.0 { r0 } else { 26.0 }
    let dx = x - p.x
    let dy = y - p.y
    let d = (dx * dx + dy * dy).sqrt()
    if d < r && d < best_d {
      best = ac.id
      best_d = d
    }
  }
  if best >= 0 {
    return { kind: 1, id: best, spot: "", }
  }
  for sp in @model.spots {
    match spot_rect(sp.id) {
      Some(r) =>
        if x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h {
          return { kind: 2, id: -1, spot: sp.id, }
        }
      None => ()
    }
  }
  { kind: 0, id: -1, spot: "", }
}

///|
/// The 2D drawing surface. Mirrors the subset of CanvasRenderingContext2D the JS renderer uses.
pub(open) trait Canvas {
  fn save(Self) -> Unit
  fn restore(Self) -> Unit
  fn translate(Self, Double, Double) -> Unit
  fn rotate(Self, Double) -> Unit
  fn set_fill(Self, String) -> Unit
  fn set_stroke(Self, String) -> Unit
  fn set_line_width(Self, Double) -> Unit
  fn set_dash(Self, Double, Double) -> Unit // (0, 0) clears the dash
  fn set_font(Self, String) -> Unit
  fn set_baseline(Self, String) -> Unit
  fn set_align(Self, String) -> Unit
  fn begin_path(Self) -> Unit
  fn close_path(Self) -> Unit
  fn move_to(Self, Double, Double) -> Unit
  fn line_to(Self, Double, Double) -> Unit
  fn rect(Self, Double, Double, Double, Double) -> Unit
  fn fill_rect(Self, Double, Double, Double, Double) -> Unit
  fn stroke_rect(Self, Double, Double, Double, Double) -> Unit
  fn ellipse(Self, Double, Double, Double, Double, Double, Double, Double) -> Unit
  fn arc_to(Self, Double, Double, Double, Double, Double) -> Unit
  fn quadratic_curve_to(Self, Double, Double, Double, Double) -> Unit
  fn fill(Self) -> Unit
  fn stroke(Self) -> Unit
  fn fill_text(Self, String, Double, Double) -> Unit
  fn measure_text(Self, String) -> Double
}

///|
fn type_color(key : String) -> String {
  match key {
    "single" => "#e6edf7"
    "twin" => "#c7d2fe"
    "turboprop" => "#fde68a"
    "lightjet" => "#f5f5f5"
    _ => "#e2e8f0"
  }
}

///|
fn[C : Canvas] draw_plane(ctx : C, ac : @model.Aircraft, p : Pose) -> Unit {
  let tt = @model.types[ac.ty]
  let sc = px_per_ft * p.scale
  let span = tt.span.to_double() * sc
  let len = tt.len.to_double() * sc
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.rotate(p.rot)
  ctx.set_fill("rgba(0,0,0,.35)")
  ctx.begin_path()
  ctx.ellipse(6.0, 8.0, span / 2.0, len / 2.4, 0.0, 0.0, pi * 2.0)
  ctx.fill()
  ctx.set_fill(type_color(tt.key))
  ctx.set_stroke("#0b0f16")
  ctx.set_line_width(1.5)
  let jet = tt.turbine && tt.key != "turboprop"
  let wing_y = if jet { -len * 0.02 } else { -len * 0.18 }
  ctx.begin_path()
  if jet {
    ctx.move_to(-len * 0.06, wing_y - len * 0.08)
    ctx.line_to(-span / 2.0, wing_y + len * 0.16)
    ctx.line_to(-span / 2.0, wing_y + len * 0.22)
    ctx.line_to(0.0, wing_y + len * 0.1)
    ctx.line_to(span / 2.0, wing_y + len * 0.22)
    ctx.line_to(span / 2.0, wing_y + len * 0.16)
    ctx.line_to(len * 0.06, wing_y - len * 0.08)
  } else {
    ctx.rect(-span / 2.0, wing_y - len * 0.06, span, len * 0.13)
  }
  ctx.close_path()
  ctx.fill()
  ctx.stroke()
  ctx.begin_path()
  let fw = len * 0.075
  ctx.ellipse(
    0.0,
    0.0,
    if fw > 3.0 {
      fw
    } else {
      3.0
    },
    len / 2.0,
    0.0,
    0.0,
    pi * 2.0,
  )
  ctx.fill()
  ctx.stroke()
  ctx.begin_path()
  ctx.rect(-span * 0.18, len * 0.38, span * 0.36, len * 0.08)
  ctx.fill()
  ctx.stroke()
  ctx.set_fill("#334155")
  if tt.key == "single" {
    ctx.fill_rect(-len * 0.2, -len / 2.0 - 2.0, len * 0.4, 2.5)
  } else if tt.key == "twin" || tt.key == "turboprop" {
    for sx in [-1.0, 1.0] {
      ctx.fill_rect(sx * span * 0.22 - 3.0, wing_y - len * 0.16, 6.0, len * 0.2)
      ctx.fill_rect(
        sx * span * 0.22 - len * 0.14,
        wing_y - len * 0.17,
        len * 0.28,
        2.0,
      )
    }
  } else {
    for sx in [-1.0, 1.0] {
      ctx.begin_path()
      ctx.ellipse(
        sx * len * 0.11,
        len * 0.22,
        len * 0.045,
        len * 0.1,
        0.0,
        0.0,
        pi * 2.0,
      )
      ctx.fill()
    }
  }
  ctx.restore()
}

///|
fn[C : Canvas] round_rect(
  ctx : C,
  x : Double,
  y : Double,
  rw : Double,
  rh : Double,
  r : Double,
) -> Unit {
  ctx.begin_path()
  ctx.move_to(x + r, y)
  ctx.arc_to(x + rw, y, x + rw, y + rh, r)
  ctx.arc_to(x + rw, y + rh, x, y + rh, r)
  ctx.arc_to(x, y + rh, x, y, r)
  ctx.arc_to(x, y, x + rw, y, r)
  ctx.close_path()
}

///|
fn clamp(v : Double, lo : Double, hi : Double) -> Double {
  let a = if v < hi { v } else { hi }
  if a > lo {
    a
  } else {
    lo
  }
}

///|
fn[C : Canvas] chip(
  ctx : C,
  ix : Ref[Double],
  iy : Double,
  label : String,
  bg : String,
  fg : String,
  done : Bool,
) -> Unit {
  ctx.set_font("700 9px ui-monospace,Menlo,monospace")
  let tw = ctx.measure_text(label) + 8.0
  round_rect(ctx, ix.val, iy, tw, 12.0, 3.0)
  ctx.set_fill(if done { "#34f5a0" } else { bg })
  ctx.fill()
  ctx.set_fill(if done { "#06281c" } else { fg })
  ctx.fill_text(label, ix.val + 4.0, iy + 2.0)
  ix.val = ix.val + tw + 3.0
}

///|
fn[C : Canvas] draw_tag(
  ctx : C,
  s : @model.State,
  ac : @model.Aircraft,
  p : Pose,
  selected : Bool,
) -> Unit {
  let remain = ac.slot_at - s.t
  let tw = 124.0
  let th = 34.0
  let x = clamp(p.x - tw / 2.0, 4.0, w - tw - 4.0)
  let y0 = p.y - (if ac.phase == Queued { 52.0 } else { 82.0 })
  let y = if y0 > 40.0 { y0 } else { 40.0 }
  ctx.save()
  round_rect(ctx, x, y, tw, th, 6.0)
  ctx.set_fill(if selected { "rgba(40,52,8,.95)" } else { "rgba(3,6,15,.86)" })
  ctx.fill()
  ctx.set_line_width(if selected { 2.0 } else { 1.0 })
  ctx.set_stroke(
    if selected {
      "#d7ff3a"
    } else if ac.late {
      "#ff4d5e"
    } else {
      "rgba(215,255,58,.35)"
    },
  )
  ctx.stroke()
  ctx.set_font("800 11px ui-monospace,Menlo,monospace")
  ctx.set_fill("#e6edf7")
  ctx.set_baseline("top")
  ctx.fill_text(
    ac.callsign + (if ac.quick { " QT" } else { "" }),
    x + 6.0,
    y + 4.0,
  )
  let secs = remain.ceil()
  let tm = if ac.late {
    "LATE"
  } else {
    let v = if secs > 0.0 { secs.to_int() } else { 0 }
    "\{v}s"
  }
  ctx.set_fill(
    if ac.late || remain < 10.0 {
      "#ff4d5e"
    } else if remain < 20.0 {
      "#fbbf24"
    } else {
      "#34f5a0"
    },
  )
  ctx.set_align("right")
  ctx.fill_text(tm, x + tw - 6.0, y + 4.0)
  ctx.set_align("left")
  let ix = Ref::{ val: x + 6.0, }
  let iy = y + 19.0
  let av = ac.fuel == @model.avgas
  chip(
    ctx,
    ix,
    iy,
    if av {
      "100LL"
    } else {
      "JET-A"
    },
    if av {
      "#1d4ed8"
    } else {
      "#05070c"
    },
    "#fff",
    ac.fueled,
  )
  if ac.needs_gpu {
    chip(ctx, ix, iy, "GPU", "#3b2a05", "#fbbf24", ac.gpu_done && !ac.gpu_on)
  }
  if ac.needs_tow {
    chip(ctx, ix, iy, "TOW", "#2a0b3b", "#f472d0", ac.towed)
  }
  if ac.chocked {
    chip(ctx, ix, iy, "▲", "#4a1d06", "#fb923c", false)
  }
  ctx.restore()
}

///|
fn[C : Canvas] draw_truck(
  ctx : C,
  x : Double,
  y : Double,
  kind : Int32,
) -> Unit {
  ctx.save()
  ctx.translate(x, y)
  if kind == 2 {
    ctx.set_fill("#facc15")
    ctx.fill_rect(-12.0, -9.0, 24.0, 18.0)
    ctx.set_fill("#0b0f16")
    ctx.set_font("900 8px ui-monospace,Menlo,monospace")
    ctx.set_align("center")
    ctx.set_baseline("middle")
    ctx.fill_text("GPU", 0.0, 0.0)
  } else if kind == 3 {
    ctx.set_fill("#f97316")
    ctx.fill_rect(-11.0, -14.0, 22.0, 28.0)
    ctx.set_fill("#0b0f16")
    ctx.fill_rect(-7.0, -8.0, 14.0, 8.0)
    ctx.set_font("900 7px ui-monospace,Menlo,monospace")
    ctx.set_align("center")
    ctx.set_fill("#0b0f16")
    ctx.fill_text("TUG", 0.0, 10.0)
  } else {
    let av = kind == 0
    ctx.set_fill(if av { "#1d4ed8" } else { "#05070c" })
    ctx.set_stroke(if av { "#93c5fd" } else { "#e6edf7" })
    ctx.set_line_width(1.5)
    ctx.fill_rect(-14.0, -26.0, 28.0, 52.0)
    ctx.stroke_rect(-14.0, -26.0, 28.0, 52.0)
    ctx.set_fill("#cbd5e1")
    ctx.fill_rect(-12.0, -24.0, 24.0, 9.0)
    ctx.save()
    ctx.rotate(-pi / 2.0)
    ctx.set_fill("#fff")
    ctx.set_font("900 9px ui-monospace,Menlo,monospace")
    ctx.set_align("center")
    ctx.set_baseline("middle")
    ctx.fill_text(if av { "100LL" } else { "JET-A" }, -6.0, 0.0)
    ctx.restore()
  }
  ctx.restore()
}

///|
pub(all) struct Flash {
  spot : String
  until : Double
  bad : Bool
}

///|
/// Draw a full frame. selected = selected aircraft id; eq = smoothed equipment positions (4 entries).
pub fn[C : Canvas] draw(
  ctx : C,
  s : @model.State,
  selected : Int32?,
  eq : Array[Pos],
  flash : Flash?,
) -> Unit {
  ctx.save()
  ctx.set_fill("#151a22")
  ctx.fill_rect(0.0, 0.0, w, h)
  ctx.set_fill("#1b212b")
  for i = 0; i < 26; i = i + 1 {
    ctx.fill_rect(
      (i * 97 % 1000).to_double(),
      (i * 53 % 640).to_double(),
      60.0,
      2.0,
    )
  }
  ctx.set_fill("#10141b")
  ctx.fill_rect(0.0, taxi_y - 38.0, w, 76.0)
  ctx.set_stroke("#facc15")
  ctx.set_line_width(2.0)
  ctx.set_dash(0.0, 0.0)
  ctx.begin_path()
  ctx.move_to(0.0, taxi_y)
  ctx.line_to(w, taxi_y)
  ctx.stroke()
  ctx.set_stroke("rgba(250,204,21,.8)")
  ctx.set_dash(10.0, 8.0)
  ctx.begin_path()
  ctx.move_to(0.0, taxi_y - 38.0)
  ctx.line_to(w, taxi_y - 38.0)
  ctx.move_to(0.0, taxi_y + 38.0)
  ctx.line_to(w, taxi_y + 38.0)
  ctx.stroke()
  ctx.set_dash(0.0, 0.0)
  ctx.set_font("800 10px ui-monospace,Menlo,monospace")
  ctx.set_fill("#facc15")
  ctx.set_baseline("middle")
  ctx.fill_text("◀ TWY A · ENTRY", 8.0, taxi_y - 26.0)
  ctx.set_align("right")
  ctx.fill_text("TO RUNWAY ▶", w - 8.0, taxi_y - 26.0)
  ctx.set_align("left")
  let sel = find_active(s, selected)
  for sp in @model.spots {
    let r = spot_rect(sp.id).unwrap()
    let mut col = "rgba(250,204,21,.75)"
    match sel {
      Some(a) =>
        if a.phase == Queued {
          col = if @model.spot_check(s, a, sp.id).ok {
            "rgba(52,245,160,.95)"
          } else {
            "rgba(255,77,94,.55)"
          }
        }
      None => ()
    }
    match flash {
      Some(fl) =>
        if fl.spot == sp.id && fl.until > s.t {
          col = if fl.bad { "#ff4d5e" } else { "#34f5a0" }
        }
      None => ()
    }
    ctx.set_stroke(col)
    ctx.set_line_width(2.0)
    if sp.jet {
      ctx.set_dash(0.0, 0.0)
    } else {
      ctx.set_dash(6.0, 4.0)
    }
    ctx.stroke_rect(r.x, r.y, r.w, r.h)
    ctx.set_dash(0.0, 0.0)
    ctx.set_stroke("rgba(250,204,21,.45)")
    ctx.begin_path()
    ctx.move_to(r.cx, r.y)
    ctx.line_to(r.cx, r.y + r.h - 18.0)
    ctx.move_to(r.cx - 14.0, r.y + r.h - 18.0)
    ctx.line_to(r.cx + 14.0, r.y + r.h - 18.0)
    ctx.stroke()
    ctx.set_fill(col)
    ctx.set_font("900 12px ui-monospace,Menlo,monospace")
    ctx.fill_text(sp.id, r.x + 6.0, r.y + r.h - 9.0)
    ctx.set_fill("rgba(125,138,165,.9)")
    ctx.set_font("700 8px ui-monospace,Menlo,monospace")
    ctx.set_align("right")
    ctx.fill_text("≤\{sp.max_span} FT", r.x + r.w - 5.0, r.y + r.h - 9.0)
    ctx.set_align("left")
  }
  ctx.set_fill("rgba(125,138,165,.9)")
  ctx.set_font("800 10px ui-monospace,Menlo,monospace")
  ctx.fill_text("JET ROW · 72 FT CENTRES", 30.0, 150.0)
  ctx.fill_text("GA ROW · 50 FT CENTRES", 30.0, 356.0)
  ctx.set_fill("#0d1118")
  ctx.fill_rect(840.0, 130.0, 150.0, 120.0)
  ctx.set_stroke("rgba(255,77,94,.6)")
  ctx.set_dash(4.0, 4.0)
  ctx.stroke_rect(840.0, 130.0, 150.0, 120.0)
  ctx.set_dash(0.0, 0.0)
  ctx.set_fill("#ff4d5e")
  ctx.fill_text("FUEL FARM · NO SMOKING", 846.0, 142.0)
  ctx.set_fill("#0f1a2e")
  ctx.fill_rect(0.0, 590.0, 820.0, 50.0)
  ctx.set_fill("#d7ff3a")
  ctx.set_font("900 12px ui-monospace,Menlo,monospace")
  ctx.fill_text("FBO · LINE OFFICE · CUSTOMER LOUNGE", 16.0, 614.0)
  ctx.set_stroke("rgba(215,255,58,.4)")
  ctx.stroke_rect(830.0, 520.0, 160.0, 80.0)
  ctx.set_fill("rgba(215,255,58,.7)")
  ctx.set_font("800 9px ui-monospace,Menlo,monospace")
  ctx.fill_text("GSE PARKING", 836.0, 530.0)
  let list = @model.active_aircraft(s)
  let poses = list.map(fn(ac) { aircraft_pose(s, ac) })
  for i = 0; i < list.length(); i = i + 1 {
    let ac = list[i]
    let p = poses[i]
    draw_plane(ctx, ac, p)
    if ac.chocked && ac.phase == Parked {
      ctx.set_fill("#fb923c")
      for dx in [-30.0, 30.0] {
        ctx.begin_path()
        ctx.move_to(p.x + dx, p.y - 46.0)
        ctx.line_to(p.x + dx - 5.0, p.y - 38.0)
        ctx.line_to(p.x + dx + 5.0, p.y - 38.0)
        ctx.close_path()
        ctx.fill()
      }
    }
  }
  draw_truck(ctx, eq[0].x, eq[0].y, 0)
  draw_truck(ctx, eq[1].x, eq[1].y, 1)
  draw_truck(ctx, eq[2].x, eq[2].y, 2)
  draw_truck(ctx, eq[3].x, eq[3].y, 3)
  for k = 0; k < 2; k = k + 1 {
    match equipment_with(s, k) {
      Some(id) =>
        for i = 0; i < list.length(); i = i + 1 {
          if list[i].id == id {
            let p = poses[i]
            ctx.set_stroke(if k == 0 { "#60a5fa" } else { "#e6edf7" })
            ctx.set_line_width(2.0)
            ctx.begin_path()
            ctx.move_to(eq[k].x, eq[k].y)
            ctx.quadratic_curve_to(p.x + 10.0, p.y + 30.0, p.x + 6.0, p.y)
            ctx.stroke()
            break
          }
        }
      None => ()
    }
  }
  match s.gpu_with {
    Some(id) =>
      for i = 0; i < list.length(); i = i + 1 {
        if list[i].id == id {
          let p = poses[i]
          ctx.set_stroke("#facc15")
          ctx.set_line_width(2.0)
          ctx.begin_path()
          ctx.move_to(eq[2].x, eq[2].y)
          ctx.line_to(p.x - 6.0, p.y + 10.0)
          ctx.stroke()
          break
        }
      }
    None => ()
  }
  for i = 0; i < list.length(); i = i + 1 {
    let ac = list[i]
    if ac.phase == TaxiOut {
      continue
    }
    let is_sel = match selected {
      Some(id) => id == ac.id
      None => false
    }
    draw_tag(ctx, s, ac, poses[i], is_sel)
  }
  if list.length() == 0 && !s.done {
    ctx.set_fill("rgba(125,138,165,.8)")
    ctx.set_font("700 13px ui-monospace,Menlo,monospace")
    ctx.set_align("center")
    ctx.fill_text(
      if s.t > 0.0 {
        "Ramp clear — traffic inbound…"
      } else {
        "Press Start shift"
      },
      w / 2.0,
      520.0,
    )
    ctx.set_align("left")
  }
  ctx.restore()
}
