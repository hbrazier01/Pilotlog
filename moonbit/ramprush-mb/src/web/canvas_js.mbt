///|
/// CanvasRenderingContext2D handle (any object with the same methods works, e.g. a recording mock in tests).
#external
pub type JsCtx

///|
extern "js" fn c_save(c : JsCtx) -> Unit =
  #| (c) => c.save()

///|
extern "js" fn c_restore(c : JsCtx) -> Unit =
  #| (c) => c.restore()

///|
extern "js" fn c_translate(c : JsCtx, x : Double, y : Double) -> Unit =
  #| (c, x, y) => c.translate(x, y)

///|
extern "js" fn c_rotate(c : JsCtx, a : Double) -> Unit =
  #| (c, a) => c.rotate(a)

///|
extern "js" fn c_fill_style(c : JsCtx, s : String) -> Unit =
  #| (c, s) => { c.fillStyle = s; }

///|
extern "js" fn c_stroke_style(c : JsCtx, s : String) -> Unit =
  #| (c, s) => { c.strokeStyle = s; }

///|
extern "js" fn c_line_width(c : JsCtx, v : Double) -> Unit =
  #| (c, v) => { c.lineWidth = v; }

///|
extern "js" fn c_dash(c : JsCtx, a : Double, b : Double) -> Unit =
  #| (c, a, b) => c.setLineDash(a === 0 && b === 0 ? [] : [a, b])

///|
extern "js" fn c_font(c : JsCtx, s : String) -> Unit =
  #| (c, s) => { c.font = s; }

///|
extern "js" fn c_baseline(c : JsCtx, s : String) -> Unit =
  #| (c, s) => { c.textBaseline = s; }

///|
extern "js" fn c_align(c : JsCtx, s : String) -> Unit =
  #| (c, s) => { c.textAlign = s; }

///|
extern "js" fn c_begin_path(c : JsCtx) -> Unit =
  #| (c) => c.beginPath()

///|
extern "js" fn c_close_path(c : JsCtx) -> Unit =
  #| (c) => c.closePath()

///|
extern "js" fn c_move_to(c : JsCtx, x : Double, y : Double) -> Unit =
  #| (c, x, y) => c.moveTo(x, y)

///|
extern "js" fn c_line_to(c : JsCtx, x : Double, y : Double) -> Unit =
  #| (c, x, y) => c.lineTo(x, y)

///|
extern "js" fn c_rect(
  c : JsCtx,
  x : Double,
  y : Double,
  w : Double,
  h : Double,
) -> Unit =
  #| (c, x, y, w, h) => c.rect(x, y, w, h)

///|
extern "js" fn c_fill_rect(
  c : JsCtx,
  x : Double,
  y : Double,
  w : Double,
  h : Double,
) -> Unit =
  #| (c, x, y, w, h) => c.fillRect(x, y, w, h)

///|
extern "js" fn c_stroke_rect(
  c : JsCtx,
  x : Double,
  y : Double,
  w : Double,
  h : Double,
) -> Unit =
  #| (c, x, y, w, h) => c.strokeRect(x, y, w, h)

///|
extern "js" fn c_ellipse(
  c : JsCtx,
  x : Double,
  y : Double,
  rx : Double,
  ry : Double,
  rot : Double,
  a0 : Double,
  a1 : Double,
) -> Unit =
  #| (c, x, y, rx, ry, rot, a0, a1) => c.ellipse(x, y, rx, ry, rot, a0, a1)

///|
extern "js" fn c_arc_to(
  c : JsCtx,
  x1 : Double,
  y1 : Double,
  x2 : Double,
  y2 : Double,
  r : Double,
) -> Unit =
  #| (c, x1, y1, x2, y2, r) => c.arcTo(x1, y1, x2, y2, r)

///|
extern "js" fn c_quad(
  c : JsCtx,
  cx : Double,
  cy : Double,
  x : Double,
  y : Double,
) -> Unit =
  #| (c, cx, cy, x, y) => c.quadraticCurveTo(cx, cy, x, y)

///|
extern "js" fn c_fill(c : JsCtx) -> Unit =
  #| (c) => c.fill()

///|
extern "js" fn c_stroke(c : JsCtx) -> Unit =
  #| (c) => c.stroke()

///|
extern "js" fn c_fill_text(
  c : JsCtx,
  s : String,
  x : Double,
  y : Double,
) -> Unit =
  #| (c, s, x, y) => c.fillText(s, x, y)

///|
extern "js" fn c_measure(c : JsCtx, s : String) -> Double =
  #| (c, s) => c.measureText(s).width

///|
extern "js" fn c_set_transform(c : JsCtx, sx : Double, sy : Double) -> Unit =
  #| (c, sx, sy) => c.setTransform(sx, 0, 0, sy, 0, 0)

///|
pub impl @render.Canvas for JsCtx with fn save(self) {
  c_save(self)
}

///|
pub impl @render.Canvas for JsCtx with fn restore(self) {
  c_restore(self)
}

///|
pub impl @render.Canvas for JsCtx with fn translate(self, x, y) {
  c_translate(self, x, y)
}

///|
pub impl @render.Canvas for JsCtx with fn rotate(self, a) {
  c_rotate(self, a)
}

///|
pub impl @render.Canvas for JsCtx with fn set_fill(self, s) {
  c_fill_style(self, s)
}

///|
pub impl @render.Canvas for JsCtx with fn set_stroke(self, s) {
  c_stroke_style(self, s)
}

///|
pub impl @render.Canvas for JsCtx with fn set_line_width(self, v) {
  c_line_width(self, v)
}

///|
pub impl @render.Canvas for JsCtx with fn set_dash(self, a, b) {
  c_dash(self, a, b)
}

///|
pub impl @render.Canvas for JsCtx with fn set_font(self, s) {
  c_font(self, s)
}

///|
pub impl @render.Canvas for JsCtx with fn set_baseline(self, s) {
  c_baseline(self, s)
}

///|
pub impl @render.Canvas for JsCtx with fn set_align(self, s) {
  c_align(self, s)
}

///|
pub impl @render.Canvas for JsCtx with fn begin_path(self) {
  c_begin_path(self)
}

///|
pub impl @render.Canvas for JsCtx with fn close_path(self) {
  c_close_path(self)
}

///|
pub impl @render.Canvas for JsCtx with fn move_to(self, x, y) {
  c_move_to(self, x, y)
}

///|
pub impl @render.Canvas for JsCtx with fn line_to(self, x, y) {
  c_line_to(self, x, y)
}

///|
pub impl @render.Canvas for JsCtx with fn rect(self, x, y, w, h) {
  c_rect(self, x, y, w, h)
}

///|
pub impl @render.Canvas for JsCtx with fn fill_rect(self, x, y, w, h) {
  c_fill_rect(self, x, y, w, h)
}

///|
pub impl @render.Canvas for JsCtx with fn stroke_rect(self, x, y, w, h) {
  c_stroke_rect(self, x, y, w, h)
}

///|
pub impl @render.Canvas for JsCtx with fn ellipse(
  self,
  x,
  y,
  rx,
  ry,
  rot,
  a0,
  a1,
) {
  c_ellipse(self, x, y, rx, ry, rot, a0, a1)
}

///|
pub impl @render.Canvas for JsCtx with fn arc_to(self, x1, y1, x2, y2, r) {
  c_arc_to(self, x1, y1, x2, y2, r)
}

///|
pub impl @render.Canvas for JsCtx with fn quadratic_curve_to(self, cx, cy, x, y) {
  c_quad(self, cx, cy, x, y)
}

///|
pub impl @render.Canvas for JsCtx with fn fill(self) {
  c_fill(self)
}

///|
pub impl @render.Canvas for JsCtx with fn stroke(self) {
  c_stroke(self)
}

///|
pub impl @render.Canvas for JsCtx with fn fill_text(self, s, x, y) {
  c_fill_text(self, s, x, y)
}

///|
pub impl @render.Canvas for JsCtx with fn measure_text(self, s) {
  c_measure(self, s)
}
