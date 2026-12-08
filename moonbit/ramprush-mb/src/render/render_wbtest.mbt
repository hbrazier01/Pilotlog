///|
priv struct Rec {
  calls : Array[String]
}

///|
impl Canvas for Rec with fn save(self) {
  self.calls.push("save")
}

///|
impl Canvas for Rec with fn restore(self) {
  self.calls.push("restore")
}

///|
impl Canvas for Rec with fn translate(self, _x, _y) {
  self.calls.push("translate")
}

///|
impl Canvas for Rec with fn rotate(self, _a) {
  self.calls.push("rotate")
}

///|
impl Canvas for Rec with fn set_fill(self, _s) {
  self.calls.push("fill_style")
}

///|
impl Canvas for Rec with fn set_stroke(self, _s) {
  self.calls.push("stroke_style")
}

///|
impl Canvas for Rec with fn set_line_width(self, _v) {
  self.calls.push("lw")
}

///|
impl Canvas for Rec with fn set_dash(self, _a, _b) {
  self.calls.push("dash")
}

///|
impl Canvas for Rec with fn set_font(self, _s) {
  self.calls.push("font")
}

///|
impl Canvas for Rec with fn set_baseline(self, _s) {
  self.calls.push("baseline")
}

///|
impl Canvas for Rec with fn set_align(self, _s) {
  self.calls.push("align")
}

///|
impl Canvas for Rec with fn begin_path(self) {
  self.calls.push("begin")
}

///|
impl Canvas for Rec with fn close_path(self) {
  self.calls.push("close")
}

///|
impl Canvas for Rec with fn move_to(self, _x, _y) {
  self.calls.push("move")
}

///|
impl Canvas for Rec with fn line_to(self, _x, _y) {
  self.calls.push("line")
}

///|
impl Canvas for Rec with fn rect(self, _x, _y, _w, _h) {
  self.calls.push("rect")
}

///|
impl Canvas for Rec with fn fill_rect(self, _x, _y, _w, _h) {
  self.calls.push("fill_rect")
}

///|
impl Canvas for Rec with fn stroke_rect(self, _x, _y, _w, _h) {
  self.calls.push("stroke_rect")
}

///|
impl Canvas for Rec with fn ellipse(self, _x, _y, _a, _b, _c, _d, _e) {
  self.calls.push("ellipse")
}

///|
impl Canvas for Rec with fn arc_to(self, _a, _b, _c, _d, _e) {
  self.calls.push("arc_to")
}

///|
impl Canvas for Rec with fn quadratic_curve_to(self, _a, _b, _c, _d) {
  self.calls.push("quad")
}

///|
impl Canvas for Rec with fn fill(self) {
  self.calls.push("fill")
}

///|
impl Canvas for Rec with fn stroke(self) {
  self.calls.push("stroke")
}

///|
impl Canvas for Rec with fn fill_text(self, s, _x, _y) {
  self.calls.push("text:" + s)
}

///|
impl Canvas for Rec with fn measure_text(self, s) {
  self.calls.push("measure")
  s.length().to_double() * 6.0
}

///|
test "geometry: spot rects, queue positions and hit-testing" {
  let r = spot_rect("J1").unwrap()
  assert_eq(r.cx, 106.0)
  assert_eq(r.cy, 240.0)
  assert_eq(spot_rect("GA4").unwrap().x, 366.0)
  assert_true(spot_rect("X9") is None)
  let s = @model.create_shift(3U, "standard", 0.0)
  let h1 = hit_test(s, 106.0, 240.0)
  assert_eq(h1.kind, 2)
  assert_eq(h1.spot, "J1")
  assert_eq(hit_test(s, 500.0, 10.0).kind, 0)
  let a = @model.spawn_aircraft(s, 0, 0, 0)
  let p = aircraft_pose(s, a)
  assert_eq(p.x, queue_pos(0).x)
  let h2 = hit_test(s, p.x + 3.0, p.y)
  assert_eq(h2.kind, 1)
  assert_eq(h2.id, a.id)
}

///|
test "draw: balanced save/restore, ready text, tags and trucks" {
  let s = @model.create_shift(3U, "standard", 0.0)
  let rec = { calls: [], }
  draw(rec, s, None, equipment_targets(s), None)
  let saves = rec.calls.filter(fn(c) { c == "save" }).length()
  let restores = rec.calls.filter(fn(c) { c == "restore" }).length()
  assert_eq(saves, restores)
  assert_true(rec.calls.contains("text:Press Start shift"))
  assert_true(rec.calls.contains("text:100LL"))
  assert_true(rec.calls.contains("text:TUG"))
  let a = @model.spawn_aircraft(s, 4, 1, 0)
  let rec2 = { calls: [], }
  draw(rec2, s, Some(a.id), equipment_targets(s), None)
  assert_true(rec2.calls.contains("text:" + a.callsign + " QT"))
  assert_true(rec2.calls.contains("text:TOW"))
  assert_false(rec2.calls.contains("text:Press Start shift"))
}
