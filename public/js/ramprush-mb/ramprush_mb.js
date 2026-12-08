var $reinterpret_view = new DataView(new ArrayBuffer(8));
function $i64_reinterpret_f64(a) {
  $reinterpret_view.setBigUint64(0, BigInt.asUintN(64, a), false);
  return $reinterpret_view.getFloat64(0, false);
}
function _M0TP48pilotlog12ramprush__mb3src5model12AircraftType(param0, param1, param2, param3, param4, param5, param6, param7, param8, param9, param10, param11) {
  this.key = param0;
  this.label = param1;
  this.span = param2;
  this.len = param3;
  this.fuel = param4;
  this.gpu = param5;
  this.tow = param6;
  this.slot = param7;
  this.quick_slot = param8;
  this.fuel_secs = param9;
  this.points = param10;
  this.turbine = param11;
}
function _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model12AircraftTypeE(param0, param1) {
  this.buf = param0;
  this.len = param1;
}
function _M0TP48pilotlog12ramprush__mb3src5model4Spot(param0, param1, param2, param3, param4) {
  this.id = param0;
  this.jet = param1;
  this.max_span = param2;
  this.index = param3;
  this.pitch = param4;
}
function _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model4SpotE(param0, param1) {
  this.buf = param0;
  this.len = param1;
}
function _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model4WaveE(param0, param1) {
  this.buf = param0;
  this.len = param1;
}
function _M0TP48pilotlog12ramprush__mb3src5model4Wave(param0, param1, param2, param3, param4, param5, param6, param7, param8) {
  this.key = param0;
  this.label = param1;
  this.from = param2;
  this.to = param3;
  this.gap_lo = param4;
  this.gap_hi = param5;
  this.quick = param6;
  this.bad_ticket = param7;
  this.weights = param8;
}
function _M0TPB5ArrayGiE(param0, param1) {
  this.buf = param0;
  this.len = param1;
}
function _M0TPB5ArrayGsE(param0, param1) {
  this.buf = param0;
  this.len = param1;
}
function _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src6render3PosE(param0, param1) {
  this.buf = param0;
  this.len = param1;
}
function _M0TP48pilotlog12ramprush__mb3src6render3Pos(param0, param1) {
  this.x = param0;
  this.y = param1;
}
function _M0TP48pilotlog12ramprush__mb3src3web4Game(param0, param1, param2, param3, param4, param5, param6, param7, param8, param9, param10, param11, param12, param13, param14, param15) {
  this.s = param0;
  this.running = param1;
  this.paused = param2;
  this.speed = param3;
  this.demo = param4;
  this.selected = param5;
  this.last_ts = param6;
  this.next_auto = param7;
  this.flash = param8;
  this.eq = param9;
  this.eq_init = param10;
  this.toasts = param11;
  this.panel_key = param12;
  this.debrief = param13;
  this.ctx = param14;
  this.frames = param15;
}
function _M0DTPC16option6OptionGRP48pilotlog12ramprush__mb3src3web5JsCtxE4None() {}
_M0DTPC16option6OptionGRP48pilotlog12ramprush__mb3src3web5JsCtxE4None.prototype.$tag = 0;
var _M0DTPC16option6OptionGRP48pilotlog12ramprush__mb3src3web5JsCtxE4None__ = new _M0DTPC16option6OptionGRP48pilotlog12ramprush__mb3src3web5JsCtxE4None();
function _M0DTPC16option6OptionGRP48pilotlog12ramprush__mb3src3web5JsCtxE4Some(param0) {
  this._0 = param0;
}
_M0DTPC16option6OptionGRP48pilotlog12ramprush__mb3src3web5JsCtxE4Some.prototype.$tag = 1;
function _M0TP48pilotlog12ramprush__mb3src5model9ActResult(param0, param1, param2, param3, param4) {
  this.ok = param0;
  this.code = param1;
  this.msg = param2;
  this.strike = param3;
  this.caught = param4;
}
function _M0TPC16string10StringView(param0, param1, param2) {
  this.str = param0;
  this.start = param1;
  this.end = param2;
}
function _M0TP48pilotlog12ramprush__mb3src6render3Hit(param0, param1, param2) {
  this.kind = param0;
  this.id = param1;
  this.spot = param2;
}
function $oob() {
  throw new Error("Index out of bounds");
}
class $PanicError extends Error {}
function $panic(message) {
  throw new $PanicError(message);
}
function _M0TPB13StringBuilder(param0) {
  this.val = param0;
}
var _M0FPB12random__seed = () => {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj != null && typeof cryptoObj.getRandomValues === "function") {
    try {
      const array = new Uint32Array(1);
      cryptoObj.getRandomValues(array);
      return array[0] | 0; // Convert to signed 32
    } catch (_) {
      // The host refuses Web Crypto here, e.g. Workers at module load
    }
  }
  return Math.floor(Math.random() * 0x100000000) | 0; // Fallback to Math.random
};
var _M0FPB19int__to__string__js = (x, radix) => {
  return x.toString(radix);
};
function _M0TPB4IterGUsRPC14json4JsonEE(param0, param1) {
  this.f = param0;
  this.size_hint = param1;
}
function _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src6render4PoseE(param0, param1) {
  this.buf = param0;
  this.len = param1;
}
function _M0DTPC16option6OptionGORP48pilotlog12ramprush__mb3src6render4RectE4None() {}
_M0DTPC16option6OptionGORP48pilotlog12ramprush__mb3src6render4RectE4None.prototype.$tag = 0;
var _M0DTPC16option6OptionGORP48pilotlog12ramprush__mb3src6render4RectE4None__ = new _M0DTPC16option6OptionGORP48pilotlog12ramprush__mb3src6render4RectE4None();
function _M0DTPC16option6OptionGORP48pilotlog12ramprush__mb3src6render4RectE4Some(param0) {
  this._0 = param0;
}
_M0DTPC16option6OptionGORP48pilotlog12ramprush__mb3src6render4RectE4Some.prototype.$tag = 1;
function $make_array_len_and_init(a, b) {
  const arr = new Array(a);
  arr.fill(b);
  return arr;
}
function _M0TPB3MapGsRPC14json4JsonE(param0, param1, param2, param3, param4, param5, param6) {
  this.entries = param0;
  this.size = param1;
  this.capacity = param2;
  this.capacity_mask = param3;
  this.grow_at = param4;
  this.head = param5;
  this.tail = param6;
}
function _M0TPB5EntryGsRPC14json4JsonE(param0, param1, param2, param3, param4, param5) {
  this.prev = param0;
  this.next = param1;
  this.psl = param2;
  this.hash = param3;
  this.key = param4;
  this.value = param5;
}
function _M0TPB8MutLocalGORPB5EntryGsRPC14json4JsonEE(param0) {
  this.val = param0;
}
function _M0TPB8MutLocalGiE(param0) {
  this.val = param0;
}
function _M0DTPC14json4Json4Null() {}
_M0DTPC14json4Json4Null.prototype.$tag = 0;
var _M0DTPC14json4Json4Null__ = new _M0DTPC14json4Json4Null();
function _M0DTPC14json4Json4True() {}
_M0DTPC14json4Json4True.prototype.$tag = 1;
var _M0DTPC14json4Json4True__ = new _M0DTPC14json4Json4True();
function _M0DTPC14json4Json5False() {}
_M0DTPC14json4Json5False.prototype.$tag = 2;
var _M0DTPC14json4Json5False__ = new _M0DTPC14json4Json5False();
function _M0DTPC14json4Json6Number(param0, param1) {
  this._0 = param0;
  this._1 = param1;
}
_M0DTPC14json4Json6Number.prototype.$tag = 3;
function _M0DTPC14json4Json6String(param0) {
  this._0 = param0;
}
_M0DTPC14json4Json6String.prototype.$tag = 4;
function _M0DTPC14json4Json5Array(param0) {
  this._0 = param0;
}
_M0DTPC14json4Json5Array.prototype.$tag = 5;
function _M0DTPC14json4Json6Object(param0) {
  this._0 = param0;
}
_M0DTPC14json4Json6Object.prototype.$tag = 6;
function _M0TPB5ArrayGRPC14json10WriteFrameE(param0, param1) {
  this.buf = param0;
  this.len = param1;
}
function _M0DTPC14json10WriteFrame5Array(param0, param1) {
  this._0 = param0;
  this._1 = param1;
}
_M0DTPC14json10WriteFrame5Array.prototype.$tag = 0;
function _M0DTPC14json10WriteFrame6Object(param0, param1) {
  this._0 = param0;
  this._1 = param1;
}
_M0DTPC14json10WriteFrame6Object.prototype.$tag = 1;
function _M0TP48pilotlog12ramprush__mb3src5model5State(param0, param1, param2, param3, param4, param5, param6, param7, param8, param9, param10, param11, param12, param13, param14, param15, param16, param17, param18, param19, param20) {
  this.seed = param0;
  this.rng = param1;
  this.t = param2;
  this.duration = param3;
  this.next_id = param4;
  this.next_spawn_at = param5;
  this.call_idx = param6;
  this.aircraft = param7;
  this.avgas_truck = param8;
  this.jet_truck = param9;
  this.gpu_with = param10;
  this.tug = param11;
  this.score = param12;
  this.combo = param13;
  this.best_combo = param14;
  this.strikes = param15;
  this.done = param16;
  this.end_reason = param17;
  this.major_incident = param18;
  this.stats = param19;
  this.events = param20;
}
function _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model8AircraftE(param0, param1) {
  this.buf = param0;
  this.len = param1;
}
function _M0TP48pilotlog12ramprush__mb3src5model5Truck(param0, param1) {
  this.busy_with = param0;
  this.until = param1;
}
function _M0TP48pilotlog12ramprush__mb3src5model5Stats(param0, param1, param2, param3, param4, param5, param6, param7, param8, param9, param10) {
  this.arrived = param0;
  this.on_time = param1;
  this.late = param2;
  this.missed_slots = param3;
  this.diverted = param4;
  this.misfuel_stops = param5;
  this.clearance_stops = param6;
  this.wrong_spot = param7;
  this.catches = param8;
  this.served = param9;
  this.clean_turns = param10;
}
function _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model5EventE(param0, param1) {
  this.buf = param0;
  this.len = param1;
}
function $f64_convert_i32_u(a) {
  return a < 0 ? a + 4294967296.0 : a + 0.0;
}
function _M0TP48pilotlog12ramprush__mb3src5model5Event(param0, param1, param2, param3, param4, param5) {
  this.t = param0;
  this.kind = param1;
  this.msg = param2;
  this.code = param3;
  this.id = param4;
  this.pts = param5;
}
function _M0TP48pilotlog12ramprush__mb3src5model8Aircraft(param0, param1, param2, param3, param4, param5, param6, param7, param8, param9, param10, param11, param12, param13, param14, param15, param16, param17, param18, param19, param20, param21, param22, param23, param24, param25, param26) {
  this.id = param0;
  this.callsign = param1;
  this.ty = param2;
  this.span = param3;
  this.len = param4;
  this.fuel = param5;
  this.ticket = param6;
  this.needs_gpu = param7;
  this.needs_tow = param8;
  this.quick = param9;
  this.arrived_at = param10;
  this.slot_at = param11;
  this.slot_secs = param12;
  this.phase = param13;
  this.spot = param14;
  this.busy_until = param15;
  this.chocked = param16;
  this.fueled = param17;
  this.fueling = param18;
  this.gpu_on = param19;
  this.gpu_done = param20;
  this.towed = param21;
  this.late = param22;
  this.clean = param23;
  this.gone = param24;
  this.outcome = param25;
  this.points = param26;
}
function _M0DTPB6ResultGRP48pilotlog12ramprush__mb3src5model8AircraftRP48pilotlog12ramprush__mb3src5model9ActResultE3Err(param0) {
  this._0 = param0;
}
_M0DTPB6ResultGRP48pilotlog12ramprush__mb3src5model8AircraftRP48pilotlog12ramprush__mb3src5model9ActResultE3Err.prototype.$tag = 0;
function _M0DTPB6ResultGRP48pilotlog12ramprush__mb3src5model8AircraftRP48pilotlog12ramprush__mb3src5model9ActResultE2Ok(param0) {
  this._0 = param0;
}
_M0DTPB6ResultGRP48pilotlog12ramprush__mb3src5model8AircraftRP48pilotlog12ramprush__mb3src5model9ActResultE2Ok.prototype.$tag = 1;
function _M0TP48pilotlog12ramprush__mb3src5model7Summary(param0, param1, param2, param3, param4, param5, param6, param7, param8, param9, param10, param11, param12, param13, param14, param15, param16, param17, param18, param19, param20) {
  this.score = param0;
  this.rank = param1;
  this.rank_key = param2;
  this.end_reason = param3;
  this.seconds = param4;
  this.on_time = param5;
  this.late = param6;
  this.missed_slots = param7;
  this.diverted = param8;
  this.served = param9;
  this.clean_turns = param10;
  this.arrived = param11;
  this.left_on_ramp = param12;
  this.strikes = param13;
  this.misfuel_stops = param14;
  this.clearance_stops = param15;
  this.wrong_spot = param16;
  this.catches = param17;
  this.best_combo = param18;
  this.major_incident = param19;
  this.safety_clean = param20;
}
function _M0TPB9ArrayViewGUsRPC14json4JsonEE(param0, param1, param2) {
  this.buf = param0;
  this.start = param1;
  this.end = param2;
}
function _M0TP48pilotlog12ramprush__mb3src5model10AutoAction(param0, param1, param2) {
  this.kind = param0;
  this.id = param1;
  this.result = param2;
}
function _M0TP48pilotlog12ramprush__mb3src6render4Rect(param0, param1, param2, param3, param4, param5) {
  this.x = param0;
  this.y = param1;
  this.w = param2;
  this.h = param3;
  this.cx = param4;
  this.cy = param5;
}
function _M0TP48pilotlog12ramprush__mb3src6render4Pose(param0, param1, param2, param3) {
  this.x = param0;
  this.y = param1;
  this.rot = param2;
  this.scale = param3;
}
function _M0TPC13ref3RefGdE(param0) {
  this.val = param0;
}
function _M0TP48pilotlog12ramprush__mb3src6render5Flash(param0, param1, param2) {
  this.spot = param0;
  this.until = param1;
  this.bad = param2;
}
function $i64_trunc_f64_u(a) {
  if (Number.isNaN(a)) return 0n;
  if (a >= 18446744073709551615) return 18446744073709551615n;
  if (a <= 0) return 0n;
  return BigInt.asUintN(64, BigInt(Math.trunc(a)));
}
var _M0FP48pilotlog12ramprush__mb3src3web17c__set__transform = (c, sx, sy) => c.setTransform(sx, 0, 0, sy, 0, 0);
var _M0FP48pilotlog12ramprush__mb3src3web7c__save = (c) => c.save();
var _M0FP48pilotlog12ramprush__mb3src3web10c__restore = (c) => c.restore();
var _M0FP48pilotlog12ramprush__mb3src3web12c__translate = (c, x, y) => c.translate(x, y);
var _M0FP48pilotlog12ramprush__mb3src3web9c__rotate = (c, a) => c.rotate(a);
var _M0FP48pilotlog12ramprush__mb3src3web14c__fill__style = (c, s) => { c.fillStyle = s; };
var _M0FP48pilotlog12ramprush__mb3src3web16c__stroke__style = (c, s) => { c.strokeStyle = s; };
var _M0FP48pilotlog12ramprush__mb3src3web14c__line__width = (c, v) => { c.lineWidth = v; };
var _M0FP48pilotlog12ramprush__mb3src3web7c__dash = (c, a, b) => c.setLineDash(a === 0 && b === 0 ? [] : [a, b]);
var _M0FP48pilotlog12ramprush__mb3src3web7c__font = (c, s) => { c.font = s; };
var _M0FP48pilotlog12ramprush__mb3src3web11c__baseline = (c, s) => { c.textBaseline = s; };
var _M0FP48pilotlog12ramprush__mb3src3web8c__align = (c, s) => { c.textAlign = s; };
var _M0FP48pilotlog12ramprush__mb3src3web14c__begin__path = (c) => c.beginPath();
var _M0FP48pilotlog12ramprush__mb3src3web14c__close__path = (c) => c.closePath();
var _M0FP48pilotlog12ramprush__mb3src3web11c__move__to = (c, x, y) => c.moveTo(x, y);
var _M0FP48pilotlog12ramprush__mb3src3web11c__line__to = (c, x, y) => c.lineTo(x, y);
var _M0FP48pilotlog12ramprush__mb3src3web7c__rect = (c, x, y, w, h) => c.rect(x, y, w, h);
var _M0FP48pilotlog12ramprush__mb3src3web13c__fill__rect = (c, x, y, w, h) => c.fillRect(x, y, w, h);
var _M0FP48pilotlog12ramprush__mb3src3web15c__stroke__rect = (c, x, y, w, h) => c.strokeRect(x, y, w, h);
var _M0FP48pilotlog12ramprush__mb3src3web10c__ellipse = (c, x, y, rx, ry, rot, a0, a1) => c.ellipse(x, y, rx, ry, rot, a0, a1);
var _M0FP48pilotlog12ramprush__mb3src3web10c__arc__to = (c, x1, y1, x2, y2, r) => c.arcTo(x1, y1, x2, y2, r);
var _M0FP48pilotlog12ramprush__mb3src3web7c__quad = (c, cx, cy, x, y) => c.quadraticCurveTo(cx, cy, x, y);
var _M0FP48pilotlog12ramprush__mb3src3web7c__fill = (c) => c.fill();
var _M0FP48pilotlog12ramprush__mb3src3web9c__stroke = (c) => c.stroke();
var _M0FP48pilotlog12ramprush__mb3src3web13c__fill__text = (c, s, x, y) => c.fillText(s, x, y);
var _M0FP48pilotlog12ramprush__mb3src3web10c__measure = (c, s) => c.measureText(s).width;
var _M0FP092moonbitlang_2fcore_2fbuiltin_2fStringBuilder_24as_24_40moonbitlang_2fcore_2fbuiltin_2eLogger = { method_0: _M0IPB13StringBuilderPB6Logger13write__string, method_1: _M0IP016_24default__implPB6Logger16write__substringGRPB13StringBuilderE, method_2: _M0IPB13StringBuilderPB6Logger11write__view, method_3: _M0IPB13StringBuilderPB6Logger11write__char, method_4: _M0IP016_24default__implPB6Logger28write__string__interpolationGRPB13StringBuilderE, method_5: _M0IP016_24default__implPB6Logger5writeGRPB13StringBuilderE };
var _M0FPB18double__max__value = $i64_reinterpret_f64(9218868437227405311n);
var _M0FPB18double__min__value = $i64_reinterpret_f64(18442240474082181119n);
var _M0MPB4Iter4nextN6constrS250GUsRPC14json4JsonEE = 0;
var _M0MPB4Iter4nextN6constrS251GUsRPC14json4JsonEE = 0;
var _M0MPB4Iter4IterN6constrS260GUsRPC14json4JsonEE = 0;
var _M0FP48pilotlog12ramprush__mb3src6kernel21clearance__buffer__ft = 10;
var _M0FP48pilotlog12ramprush__mb3src5model5avgas = "100LL";
var _M0FP48pilotlog12ramprush__mb3src5model4jeta = "JET-A";
var _M0FP48pilotlog12ramprush__mb3src5model5typesN6recordS758 = new _M0TP48pilotlog12ramprush__mb3src5model12AircraftType("single", "Piston Single", 36, 27, "100LL", false, false, 50, 40, 6, 100, false);
var _M0FP48pilotlog12ramprush__mb3src5model5typesN6recordS759 = new _M0TP48pilotlog12ramprush__mb3src5model12AircraftType("twin", "Piston Twin", 38, 30, "100LL", false, false, 54, 44, 8, 140, false);
var _M0FP48pilotlog12ramprush__mb3src5model5typesN6recordS760 = new _M0TP48pilotlog12ramprush__mb3src5model12AircraftType("turboprop", "Turboprop", 54, 44, "JET-A", false, false, 58, 46, 9, 180, true);
var _M0FP48pilotlog12ramprush__mb3src5model5typesN6recordS761 = new _M0TP48pilotlog12ramprush__mb3src5model12AircraftType("lightjet", "Light Jet", 50, 48, "JET-A", true, false, 62, 48, 10, 240, true);
var _M0FP48pilotlog12ramprush__mb3src5model5typesN6recordS762 = new _M0TP48pilotlog12ramprush__mb3src5model12AircraftType("midjet", "Midsize Jet", 63, 60, "JET-A", true, true, 74, 58, 12, 320, true);
var _M0FP48pilotlog12ramprush__mb3src5model5types = new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model12AircraftTypeE([_M0FP48pilotlog12ramprush__mb3src5model5typesN6recordS758, _M0FP48pilotlog12ramprush__mb3src5model5typesN6recordS759, _M0FP48pilotlog12ramprush__mb3src5model5typesN6recordS760, _M0FP48pilotlog12ramprush__mb3src5model5typesN6recordS761, _M0FP48pilotlog12ramprush__mb3src5model5typesN6recordS762], 5);
var _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS763 = new _M0TP48pilotlog12ramprush__mb3src5model4Spot("GA1", false, 45, 0, 50);
var _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS764 = new _M0TP48pilotlog12ramprush__mb3src5model4Spot("GA2", false, 45, 1, 50);
var _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS765 = new _M0TP48pilotlog12ramprush__mb3src5model4Spot("GA3", false, 45, 2, 50);
var _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS766 = new _M0TP48pilotlog12ramprush__mb3src5model4Spot("GA4", false, 45, 3, 50);
var _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS767 = new _M0TP48pilotlog12ramprush__mb3src5model4Spot("J1", true, 70, 0, 72);
var _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS768 = new _M0TP48pilotlog12ramprush__mb3src5model4Spot("J2", true, 70, 1, 72);
var _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS769 = new _M0TP48pilotlog12ramprush__mb3src5model4Spot("J3", true, 70, 2, 72);
var _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS770 = new _M0TP48pilotlog12ramprush__mb3src5model4Spot("J4", true, 70, 3, 72);
var _M0FP48pilotlog12ramprush__mb3src5model5spots = new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model4SpotE([_M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS763, _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS764, _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS765, _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS766, _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS767, _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS768, _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS769, _M0FP48pilotlog12ramprush__mb3src5model5spotsN6recordS770], 8);
var _M0FP48pilotlog12ramprush__mb3src5model14time__taxi__in = 3;
var _M0FP48pilotlog12ramprush__mb3src5model9time__tow = 4;
var _M0FP48pilotlog12ramprush__mb3src5model15time__taxi__out = 3;
var _M0FP48pilotlog12ramprush__mb3src5model5waves = new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model4WaveE([new _M0TP48pilotlog12ramprush__mb3src5model4Wave("quiet", "Quiet Morning", 0, 0.25, 13, 17, 0.1, 0, new _M0TPB5ArrayGiE([5, 3, 2, 1, 0], 5)), new _M0TP48pilotlog12ramprush__mb3src5model4Wave("rush", "Quick-Turn Rush", 0.25, 0.6, 7, 9, 0.45, 0.12, new _M0TPB5ArrayGiE([3, 2, 3, 3, 2], 5)), new _M0TP48pilotlog12ramprush__mb3src5model4Wave("peak", "Peak Push", 0.6, 1, 5, 7, 0.35, 0.15, new _M0TPB5ArrayGiE([2, 2, 3, 3, 3], 5))], 3);
var _M0FP48pilotlog12ramprush__mb3src5model9callsigns = new _M0TPB5ArrayGsE(["N412A", "N880J", "N27Q", "N615RX", "N903LT", "N48K", "N731PF", "N150GA", "N2214", "N77FX", "N560TB", "N318M", "N94WD", "N606LN", "N12RR", "N845CJ", "N390V", "N71BX", "N528H", "N466Z", "N233JT", "N802DR", "N19YK", "N655S"], 24);
var _M0FP48pilotlog12ramprush__mb3src5model12rank__labels = new _M0TPB5ArrayGsE(["Ramp Rookie", "Line Tech", "Lead Line", "Ramp Boss"], 4);
var _M0FP48pilotlog12ramprush__mb3src5model10rank__keys = new _M0TPB5ArrayGsE(["rookie", "tech", "lead", "boss"], 4);
var _M0FP48pilotlog12ramprush__mb3src6render1w = 1000;
var _M0FP48pilotlog12ramprush__mb3src6render1h = 640;
var _M0FP48pilotlog12ramprush__mb3src6render5homes = new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src6render3PosE([new _M0TP48pilotlog12ramprush__mb3src6render3Pos(880, 190), new _M0TP48pilotlog12ramprush__mb3src6render3Pos(950, 190), new _M0TP48pilotlog12ramprush__mb3src6render3Pos(860, 560), new _M0TP48pilotlog12ramprush__mb3src6render3Pos(940, 560)], 4);
var _M0FP48pilotlog12ramprush__mb3src3web1g = new _M0TP48pilotlog12ramprush__mb3src3web4Game(_M0FP48pilotlog12ramprush__mb3src5model13create__shift(1, "standard", 0), false, false, 1, false, undefined, 0, 0, undefined, new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src6render3PosE([new _M0TP48pilotlog12ramprush__mb3src6render3Pos(0, 0), new _M0TP48pilotlog12ramprush__mb3src6render3Pos(0, 0), new _M0TP48pilotlog12ramprush__mb3src6render3Pos(0, 0), new _M0TP48pilotlog12ramprush__mb3src6render3Pos(0, 0)], 4), false, new _M0TPB5ArrayGsE([], 0), "", false, _M0DTPC16option6OptionGRP48pilotlog12ramprush__mb3src3web5JsCtxE4None__, 0);
var _M0FP48pilotlog12ramprush__mb3src5model16start__departureN6constrS967 = "onTime";
var _M0FP48pilotlog12ramprush__mb3src5model16start__departureN6constrS968 = "late";
var _M0FP48pilotlog12ramprush__mb3src5model4stepN6constrS993 = "diverted";
var _M0FP48pilotlog12ramprush__mb3src5model7releaseN6constrS981 = "GPU_DRIVE_OFF";
var _M0FP48pilotlog12ramprush__mb3src5model7releaseN6recordS982 = new _M0TP48pilotlog12ramprush__mb3src5model9ActResult(false, "MAJOR", "MAJOR INCIDENT — released with GPU connected. Shift over.", true, false);
var _M0FP48pilotlog12ramprush__mb3src5model10best__spotN6recordS1078 = new _M0TPC16string10StringView("GA", 0, 2);
var _M0FPB4seed = _M0FPB12random__seed();
var _M0MP48pilotlog12ramprush__mb3src5model9ActResult4jsonN6recordS1046 = new _M0TPC16string10StringView("Fueling ", 0, 8);
var _M0FP48pilotlog12ramprush__mb3src6render9hit__testN6recordS1161 = new _M0TP48pilotlog12ramprush__mb3src6render3Hit(0, -1, "");
function _M0FPB13consume4__acc(acc, input) {
  const _p = (acc >>> 0) + ((Math.imul(input, -1028477379) | 0) >>> 0) | 0;
  return Math.imul(_p << 17 | (_p >>> 15 | 0), 668265263) | 0;
}
function _M0MPC15array10FixedArray12unsafe__blitGRPB17UnsafeMaybeUninitGRP48pilotlog12ramprush__mb3src6render3PosEE(dst, dst_offset, src, src_offset, len) {
  if (dst === src && dst_offset < src_offset) {
    let _tmp = 0;
    while (true) {
      const i = _tmp;
      if (i < len) {
        const _tmp$2 = dst_offset + i | 0;
        const _tmp$3 = src_offset + i | 0;
        if (_tmp$2 >>> 0 < dst.length) {
          dst[_tmp$2] = _tmp$3 >>> 0 < src.length ? src[_tmp$3] : $oob();
        } else {
          $oob();
        }
        _tmp = i + 1 | 0;
        continue;
      } else {
        return;
      }
    }
  } else {
    let _tmp = len - 1 | 0;
    let _tmp$2 = len > 0;
    while (true) {
      const i = _tmp;
      const _more = _tmp$2;
      if (_more) {
        const _tmp$3 = dst_offset + i | 0;
        const _tmp$4 = src_offset + i | 0;
        if (_tmp$3 >>> 0 < dst.length) {
          dst[_tmp$3] = _tmp$4 >>> 0 < src.length ? src[_tmp$4] : $oob();
        } else {
          $oob();
        }
        _tmp = i - 1 | 0;
        _tmp$2 = i > 0;
        continue;
      } else {
        return;
      }
    }
  }
}
function _M0MPB18UninitializedArray12unsafe__blitGRP48pilotlog12ramprush__mb3src5model5EventE(dst, dst_offset, src, src_offset, len) {
  _M0MPC15array10FixedArray12unsafe__blitGRPB17UnsafeMaybeUninitGRP48pilotlog12ramprush__mb3src6render3PosEE(dst, dst_offset, src, src_offset, len);
}
function _M0MPB18UninitializedArray23unsafe__make__and__blitGRP48pilotlog12ramprush__mb3src5model5EventE(src, allocate_len, src_offset, dst_offset, blit_len) {
  const dst = new Array(allocate_len);
  _M0MPB18UninitializedArray12unsafe__blitGRP48pilotlog12ramprush__mb3src5model5EventE(dst, dst_offset, src, src_offset, blit_len);
  return dst;
}
function _M0MPB13StringBuilder13write__objectGsE(self, obj) {
  _M0IP016_24default__implPB4Show6outputGsE(obj, { self: self, method_table: _M0FP092moonbitlang_2fcore_2fbuiltin_2fStringBuilder_24as_24_40moonbitlang_2fcore_2fbuiltin_2eLogger });
}
function _M0MPB13StringBuilder13write__objectGiE(self, obj) {
  _M0IP016_24default__implPB4Show6outputGiE(obj, { self: self, method_table: _M0FP092moonbitlang_2fcore_2fbuiltin_2fStringBuilder_24as_24_40moonbitlang_2fcore_2fbuiltin_2eLogger });
}
function _M0MPB13StringBuilder13write__objectGdE(self, obj) {
  _M0IP016_24default__implPB4Show6outputGdE(obj, { self: self, method_table: _M0FP092moonbitlang_2fcore_2fbuiltin_2fStringBuilder_24as_24_40moonbitlang_2fcore_2fbuiltin_2eLogger });
}
function _M0MPB13StringBuilder13write__objectGbE(self, obj) {
  _M0IP016_24default__implPB4Show6outputGbE(obj, { self: self, method_table: _M0FP092moonbitlang_2fcore_2fbuiltin_2fStringBuilder_24as_24_40moonbitlang_2fcore_2fbuiltin_2eLogger });
}
function _M0MPB18UninitializedArray23make__and__blit_2einnerGRP48pilotlog12ramprush__mb3src5model5EventE(src, allocate_len, len, src_offset, dst_offset) {
  let _tmp;
  if (allocate_len >= 0) {
    let _tmp$2;
    if (len >= 0) {
      let _tmp$3;
      const _p = src.length;
      if (src_offset >= 0 && src_offset <= (_p - len | 0)) {
        _tmp$3 = dst_offset >= 0 && dst_offset <= (allocate_len - len | 0);
      } else {
        _tmp$3 = false;
      }
      _tmp$2 = _tmp$3;
    } else {
      _tmp$2 = false;
    }
    _tmp = _tmp$2;
  } else {
    _tmp = false;
  }
  if (_tmp) {
    return _M0MPB18UninitializedArray23unsafe__make__and__blitGRP48pilotlog12ramprush__mb3src5model5EventE(src, allocate_len, src_offset, dst_offset, len);
  } else {
    const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
    const _p = "bounds check failed: allocate_len = ";
    _string_builder.val = `${_string_builder.val}${_p}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, allocate_len);
    const _p$2 = ", src_offset = ";
    _string_builder.val = `${_string_builder.val}${_p$2}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, src_offset);
    const _p$3 = ", dst_offset = ";
    _string_builder.val = `${_string_builder.val}${_p$3}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, dst_offset);
    const _p$4 = ", len = ";
    _string_builder.val = `${_string_builder.val}${_p$4}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, len);
    const _p$5 = ", src.length = ";
    _string_builder.val = `${_string_builder.val}${_p$5}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, src.length);
    return $panic(_string_builder.val);
  }
}
function _M0MPB13StringBuilder21StringBuilder_2einner(capacity) {
  return capacity >= 0 ? new _M0TPB13StringBuilder("") : $panic("capacity must be non-negative");
}
function _M0IPB13StringBuilderPB6Logger11write__char(self, ch) {
  self.val = `${self.val}${String.fromCodePoint(ch)}`;
}
function _M0IPB13StringBuilderPB6Logger13write__string(self, str) {
  self.val = `${self.val}${str}`;
}
function _M0FPB32code__point__of__surrogate__pair(leading, trailing) {
  return (((Math.imul(leading - 55296 | 0, 1024) | 0) + trailing | 0) - 56320 | 0) + 65536 | 0;
}
function _M0MPC14byte4Byte7to__hexN14to__hex__digitS213(i) {
  if (i < 10) {
    const _p = (i + 48 | 0) & 255;
    return _p;
  } else {
    const _p = (i + 97 | 0) & 255;
    const _p$2 = (_p - 10 | 0) & 255;
    return _p$2;
  }
}
function _M0MPC14byte4Byte7to__hex(b) {
  const _self = _M0MPB13StringBuilder21StringBuilder_2einner(8);
  _M0IPB13StringBuilderPB6Logger11write__char(_self, _M0MPC14byte4Byte7to__hexN14to__hex__digitS213((b / 16 | 0) & 255));
  _M0IPB13StringBuilderPB6Logger11write__char(_self, _M0MPC14byte4Byte7to__hexN14to__hex__digitS213((b % 16 | 0) & 255));
  const _p = _self;
  return _p.val;
}
function _M0IP016_24default__implPB2Eq10not__equalGRP48pilotlog12ramprush__mb3src5model5PhaseE(x, y) {
  return !_M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(x, y);
}
function _M0FPB14avalanche__acc(acc) {
  let acc$2 = acc;
  acc$2 = acc$2 ^ (acc$2 >>> 15 | 0);
  acc$2 = Math.imul(acc$2, -2048144777) | 0;
  acc$2 = acc$2 ^ (acc$2 >>> 13 | 0);
  acc$2 = Math.imul(acc$2, -1028477379) | 0;
  acc$2 = acc$2 ^ (acc$2 >>> 16 | 0);
  return acc$2;
}
function _M0FPB13finalize__acc(acc) {
  return _M0FPB14avalanche__acc(acc);
}
function _M0IP016_24default__implPB6Logger28write__string__interpolationGRPB13StringBuilderE(self, show) {
  show.method_table.method_0(show.self, { self: self, method_table: _M0FP092moonbitlang_2fcore_2fbuiltin_2fStringBuilder_24as_24_40moonbitlang_2fcore_2fbuiltin_2eLogger });
}
function _M0IP016_24default__implPB6Logger5writeGRPB13StringBuilderE(self, show) {
  show.method_table.method_0(show.self, { self: self, method_table: _M0FP092moonbitlang_2fcore_2fbuiltin_2fStringBuilder_24as_24_40moonbitlang_2fcore_2fbuiltin_2eLogger });
}
function _M0MPC16string6String21clamped__view_2einner(self, start, end) {
  const len = self.length;
  let lo;
  if (start <= 0) {
    lo = 0;
  } else {
    if (start >= len) {
      lo = len;
    } else {
      let _tmp;
      const _p = self.charCodeAt(start);
      if (_p >= 56320 && _p <= 57343) {
        const _p$2 = self.charCodeAt(start - 1 | 0);
        _tmp = _p$2 >= 55296 && _p$2 <= 56319;
      } else {
        _tmp = false;
      }
      if (_tmp) {
        lo = start + 1 | 0;
      } else {
        lo = start;
      }
    }
  }
  let hi;
  if (end === undefined) {
    hi = len;
  } else {
    const _Some = end;
    const _e = _Some;
    if (_e <= 0) {
      hi = 0;
    } else {
      if (_e >= len) {
        hi = len;
      } else {
        let _tmp;
        const _p = self.charCodeAt(_e);
        if (_p >= 56320 && _p <= 57343) {
          const _p$2 = self.charCodeAt(_e - 1 | 0);
          _tmp = _p$2 >= 55296 && _p$2 <= 56319;
        } else {
          _tmp = false;
        }
        if (_tmp) {
          hi = _e - 1 | 0;
        } else {
          hi = _e;
        }
      }
    }
  }
  return lo >= hi ? new _M0TPC16string10StringView(self, lo, lo) : new _M0TPC16string10StringView(self, lo, hi);
}
function _M0IP016_24default__implPB6Logger16write__substringGRPB13StringBuilderE(self, value, start, len) {
  _M0IPB13StringBuilderPB6Logger11write__view(self, _M0MPC16string6String21clamped__view_2einner(value, start, start + len | 0));
}
function _M0IP016_24default__implPB4Show6outputGsE(self, logger) {
  logger.method_table.method_0(logger.self, self);
}
function _M0IP016_24default__implPB4Show6outputGiE(self, logger) {
  logger.method_table.method_0(logger.self, _M0IPC13int3IntPB4Show10to__string(self));
}
function _M0IP016_24default__implPB4Show6outputGdE(self, logger) {
  logger.method_table.method_0(logger.self, _M0IPC16double6DoublePB4Show10to__string(self));
}
function _M0IP016_24default__implPB4Show6outputGbE(self, logger) {
  logger.method_table.method_0(logger.self, self ? "true" : "false");
}
function _M0MPB4Iter4nextGUsRPC14json4JsonEE(self) {
  const _func = self.f;
  const result = _func();
  const _bind = self.size_hint;
  if (result === undefined) {
    self.size_hint = _M0MPB4Iter4nextN6constrS251GUsRPC14json4JsonEE;
  } else {
    if (_bind === undefined) {
    } else {
      const _Some = _bind;
      const _n = _Some;
      self.size_hint = _n > 0 ? _n - 1 | 0 : _M0MPB4Iter4nextN6constrS250GUsRPC14json4JsonEE;
    }
  }
  return result;
}
function _M0MPC13int3Int18to__string_2einner(self, radix) {
  return _M0FPB19int__to__string__js(self, radix);
}
function _M0MPB4Iter4IterGUsRPC14json4JsonEE(f, size_hint) {
  let size_hint$2;
  if (size_hint === undefined) {
    size_hint$2 = undefined;
  } else {
    const _Some = size_hint;
    const _n = _Some;
    size_hint$2 = _n > 0 ? _n : _M0MPB4Iter4IterN6constrS260GUsRPC14json4JsonEE;
  }
  return new _M0TPB4IterGUsRPC14json4JsonEE(f, size_hint$2);
}
function _M0MPC16string10StringView9to__owned(self) {
  return self.str.substring(self.start, self.end);
}
function _M0MPC16string6String20unsafe__range__equal(self, start, other, other_start, len) {
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < len) {
      if (self.charCodeAt(start + i | 0) === other.charCodeAt(other_start + i | 0)) {
      } else {
        return false;
      }
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return true;
}
function _M0MPC16string6String19exact__view_2einner(self, start, end) {
  const len = self.length;
  let end$2;
  if (end === undefined) {
    end$2 = len;
  } else {
    const _Some = end;
    const _end = _Some;
    end$2 = _end;
  }
  if (start >= 0 && (start <= end$2 && end$2 <= len)) {
    if (start < len) {
      const _p = self.charCodeAt(start);
      if (!(_p >= 56320 && _p <= 57343)) {
      } else {
        $panic();
      }
    }
    if (end$2 < len) {
      const _p = self.charCodeAt(end$2);
      if (!(_p >= 56320 && _p <= 57343)) {
      } else {
        $panic();
      }
    }
    return new _M0TPC16string10StringView(self, start, end$2);
  } else {
    return $panic();
  }
}
function _M0IPB13StringBuilderPB6Logger11write__view(self, str) {
  self.val = `${self.val}${_M0MPC16string10StringView9to__owned(str)}`;
}
function _M0MPC16string6String6repeat(self, n) {
  if (n < 0) {
    return $panic("negative repeat count");
  } else {
    if (n === 0) {
      return "";
    } else {
      if (n === 1) {
        return self;
      } else {
        const len = self.length;
        const total = Math.imul(len, n) | 0;
        if (len === 0 || (total / n | 0) === len) {
          const buf = _M0MPB13StringBuilder21StringBuilder_2einner(total);
          const str = self;
          let _tmp = 0;
          while (true) {
            const _ = _tmp;
            if (_ < n) {
              buf.val = `${buf.val}${str}`;
              _tmp = _ + 1 | 0;
              continue;
            } else {
              break;
            }
          }
          return buf.val;
        } else {
          return $panic("repeat result too large");
        }
      }
    }
  }
}
function _M0MPC16string6String8find__by(self, pred) {
  const _p = new _M0TPC16string10StringView(self, 0, self.length);
  const _p$2 = _p.str;
  const _p$3 = _p.start;
  const _p$4 = _p.end;
  let _tmp = _p$3;
  let _tmp$2 = 0;
  while (true) {
    const _p$5 = _tmp;
    const _p$6 = _tmp$2;
    if (_p$5 < _p$4) {
      let _p$7;
      let _p$8;
      _L: {
        const _p$9 = _p$2.charCodeAt(_p$5);
        if (_p$9 >= 55296 && _p$9 <= 56319 && (_p$5 + 1 | 0) < _p$4) {
          const _p$10 = _p$2.charCodeAt(_p$5 + 1 | 0);
          if (_p$10 >= 56320 && _p$10 <= 57343) {
            const _tmp$3 = _p$5 + 2 | 0;
            const _p$11 = (((Math.imul(_p$9 - 55296 | 0, 1024) | 0) + _p$10 | 0) - 56320 | 0) + 65536 | 0;
            _p$7 = _tmp$3;
            _p$8 = _p$11;
            break _L;
          } else {
            const _tmp$3 = _p$5 + 1 | 0;
            const _p$11 = _p$9;
            _p$7 = _tmp$3;
            _p$8 = _p$11;
            break _L;
          }
        } else {
          const _tmp$3 = _p$5 + 1 | 0;
          const _p$10 = _p$9;
          _p$7 = _tmp$3;
          _p$8 = _p$10;
          break _L;
        }
      }
      if (pred(_p$8)) {
        return _p$6;
      }
      _tmp = _p$7;
      const _p$9 = _p$8;
      _tmp$2 = _p$6 + (_p$9 <= 65535 ? 1 : 2) | 0;
      continue;
    } else {
      return undefined;
    }
  }
}
function _M0MPC16string10StringView11has__prefix(self, str) {
  const str_len = str.end - str.start | 0;
  return str_len <= (self.end - self.start | 0) ? (str_len === 0 || self.str.charCodeAt(self.start) === str.str.charCodeAt(str.start) ? _M0MPC16string6String20unsafe__range__equal(self.str, self.start, str.str, str.start, str_len) : false) : false;
}
function _M0MPC16string6String11has__prefix(self, str) {
  return _M0MPC16string10StringView11has__prefix(new _M0TPC16string10StringView(self, 0, self.length), str);
}
function _M0FPB23array__growth__capacity(current, len, required) {
  if (required < len) {
    $panic("Array capacity overflow");
  }
  const start = current === 0 ? 8 : current;
  let _tmp = start;
  while (true) {
    const space = _tmp;
    if (space < required) {
      const next = Math.imul(space, 2) | 0;
      if (next <= space) {
        return required;
      }
      _tmp = next;
      continue;
    } else {
      return space;
    }
  }
}
function _M0MPC15array5Array8capacityGRP48pilotlog12ramprush__mb3src5model5EventE(self) {
  return self.buf.length;
}
function _M0MPC15array5Array14resize__bufferGRP48pilotlog12ramprush__mb3src5model5EventE(self, new_capacity) {
  const old_buf = self.buf;
  self.buf = [];
  const len = self.len;
  const copy_len = len < new_capacity ? len : new_capacity;
  const new_buf = _M0MPB18UninitializedArray23make__and__blit_2einnerGRP48pilotlog12ramprush__mb3src5model5EventE(old_buf, new_capacity, copy_len, 0, 0);
  self.buf = new_buf;
}
function _M0MPC15array5Array7reallocGRP48pilotlog12ramprush__mb3src5model5EventE(self, required) {
  const old_cap = _M0MPC15array5Array8capacityGRP48pilotlog12ramprush__mb3src5model5EventE(self);
  const new_cap = _M0FPB23array__growth__capacity(old_cap, self.len, required);
  _M0MPC15array5Array14resize__bufferGRP48pilotlog12ramprush__mb3src5model5EventE(self, new_cap);
}
function _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(self, value) {
  if (self.len === self.buf.length) {
    _M0MPC15array5Array7reallocGRP48pilotlog12ramprush__mb3src5model5EventE(self, self.len + 1 | 0);
  }
  const length = self.len;
  self.buf[length] = value;
  self.len = length + 1 | 0;
}
function _M0MPC14char4Char20is__ascii__lowercase(self) {
  return self >= 97 && self <= 122;
}
function _M0MPC16string6String9to__upper(self) {
  const _bind = _M0MPC16string6String8find__by(self, (c) => _M0MPC14char4Char20is__ascii__lowercase(c));
  if (_bind === undefined) {
    return self;
  } else {
    const _Some = _bind;
    const _idx = _Some;
    const buf = _M0MPB13StringBuilder21StringBuilder_2einner(self.length);
    const head = new _M0TPC16string10StringView(self, 0, _idx);
    _M0IP016_24default__implPB6Logger16write__substringGRPB13StringBuilderE(buf, head.str, head.start, _idx);
    const _bind_end = self.length;
    let _tmp = _idx;
    while (true) {
      const _string_index = _tmp;
      if (_string_index < _bind_end) {
        let _decoded_next_string_index;
        let _decoded_char;
        _L: {
          const _bind$2 = self.charCodeAt(_string_index);
          if (_bind$2 >= 55296 && _bind$2 <= 56319 && (_string_index + 1 | 0) < _bind_end) {
            const _bind$3 = self.charCodeAt(_string_index + 1 | 0);
            if (_bind$3 >= 56320 && _bind$3 <= 57343) {
              const _tmp$2 = _string_index + 2 | 0;
              const _p = (((Math.imul(_bind$2 - 55296 | 0, 1024) | 0) + _bind$3 | 0) - 56320 | 0) + 65536 | 0;
              _decoded_next_string_index = _tmp$2;
              _decoded_char = _p;
              break _L;
            } else {
              const _tmp$2 = _string_index + 1 | 0;
              const _p = _bind$2;
              _decoded_next_string_index = _tmp$2;
              _decoded_char = _p;
              break _L;
            }
          } else {
            const _tmp$2 = _string_index + 1 | 0;
            const _p = _bind$2;
            _decoded_next_string_index = _tmp$2;
            _decoded_char = _p;
            break _L;
          }
        }
        if (_M0MPC14char4Char20is__ascii__lowercase(_decoded_char)) {
          _M0IPB13StringBuilderPB6Logger11write__char(buf, _decoded_char - 32 | 0);
        } else {
          _M0IPB13StringBuilderPB6Logger11write__char(buf, _decoded_char);
        }
        _tmp = _decoded_next_string_index;
        continue;
      } else {
        break;
      }
    }
    return buf.val;
  }
}
function _M0MPC16string6String9get__char(self, idx) {
  if (idx >= 0 && idx < self.length) {
    const c = self.charCodeAt(idx);
    if (c >= 55296 && c <= 56319) {
      if ((idx + 1 | 0) < self.length) {
        const next = self.charCodeAt(idx + 1 | 0);
        return next >= 56320 && next <= 57343 ? _M0FPB32code__point__of__surrogate__pair(c, next) : -1;
      } else {
        return -1;
      }
    } else {
      return c >= 56320 && c <= 57343 ? -1 : c;
    }
  } else {
    return -1;
  }
}
function _M0IPC13int3IntPB4Show10to__string(self) {
  return _M0MPC13int3Int18to__string_2einner(self, 10);
}
function _M0MPC15array5Array20unsafe__make__uninitGRP48pilotlog12ramprush__mb3src6render4PoseE(len) {
  return new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src6render4PoseE(new Array(len), len);
}
function _M0IPC16option6OptionPB2Eq5equalGiE(self, other) {
  if (self === undefined) {
    return other === undefined;
  } else {
    const _Some = self;
    const _x = _Some;
    if (other === undefined) {
      return false;
    } else {
      const _Some$2 = other;
      const _y = _Some$2;
      return _x === _y;
    }
  }
}
function _M0MPC16option6Option10unwrap__orGcE(self, default$$) {
  if (self === -1) {
    return default$$;
  } else {
    const _Some = self;
    const _t = _Some;
    return _t;
  }
}
function _M0MPC16option6Option10unwrap__orGsE(self, default$$) {
  if (self === undefined) {
    return default$$;
  } else {
    const _Some = self;
    const _t = _Some;
    return _t;
  }
}
function _M0MPC16option6Option10unwrap__orGiE(self, default$$) {
  if (self === undefined) {
    return default$$;
  } else {
    const _Some = self;
    const _t = _Some;
    return _t;
  }
}
function _M0MPC16option6Option3mapGsORP48pilotlog12ramprush__mb3src6render4RectE(self, f) {
  if (self === undefined) {
    return _M0DTPC16option6OptionGORP48pilotlog12ramprush__mb3src6render4RectE4None__;
  } else {
    const _Some = self;
    const _t = _Some;
    return new _M0DTPC16option6OptionGORP48pilotlog12ramprush__mb3src6render4RectE4Some(f(_t));
  }
}
function _M0FPB21calc__grow__threshold(capacity) {
  return (Math.imul(capacity / 16 | 0, 13) | 0) + ((Math.imul(capacity % 16 | 0, 13) | 0) / 16 | 0) | 0;
}
function _M0MPC13int3Int20next__power__of__two(self) {
  if (self >= 0) {
    if (self <= 1) {
      return 1;
    }
    if (self > 1073741824) {
      return 1073741824;
    }
    return (2147483647 >> (Math.clz32(self - 1 | 0) - 1 | 0)) + 1 | 0;
  } else {
    return $panic();
  }
}
function _M0FPB8new__mapGsRPC14json4JsonE(capacity) {
  const capacity$2 = _M0MPC13int3Int20next__power__of__two(capacity);
  const _bind = capacity$2 - 1 | 0;
  const _bind$2 = _M0FPB21calc__grow__threshold(capacity$2);
  const _bind$3 = $make_array_len_and_init(capacity$2, undefined);
  const _bind$4 = undefined;
  return new _M0TPB3MapGsRPC14json4JsonE(_bind$3, 0, capacity$2, _bind, _bind$2, _bind$4, -1);
}
function _M0FPB21capacity__for__length(length) {
  if (length <= _M0FPB21calc__grow__threshold(1073741824)) {
    let capacity = _M0MPC13int3Int20next__power__of__two(length);
    if (length > _M0FPB21calc__grow__threshold(capacity)) {
      capacity = Math.imul(capacity, 2) | 0;
    }
    return capacity;
  } else {
    return $panic("Map capacity overflow");
  }
}
function _M0MPB3Map20add__entry__to__tailGsRPC14json4JsonE(self, idx, entry) {
  const _bind = self.tail;
  if (_bind === -1) {
    self.head = entry;
  } else {
    const _tmp = self.entries;
    const _p = _bind >>> 0 < _tmp.length ? _tmp[_bind] : $oob();
    let _tmp$2;
    if (_p === undefined) {
      _tmp$2 = $panic();
    } else {
      const _p$2 = _p;
      _tmp$2 = _p$2;
    }
    _tmp$2.next = entry;
  }
  self.tail = idx;
  self.entries[idx] = entry;
  self.size = self.size + 1 | 0;
}
function _M0MPB3Map10set__entryGsRPC14json4JsonE(self, entry, new_idx) {
  const _bind = entry.next;
  if (_bind === undefined) {
    self.tail = new_idx;
  } else {
    const _Some = _bind;
    const _next = _Some;
    _next.prev = new_idx;
  }
  self.entries[new_idx] = entry;
}
function _M0MPB3Map10push__awayGsRPC14json4JsonE(self, idx, entry) {
  let _tmp = entry.psl + 1 | 0;
  let _tmp$2 = idx + 1 & self.capacity_mask;
  let _tmp$3 = entry;
  while (true) {
    const psl = _tmp;
    const idx$2 = _tmp$2;
    const entry$2 = _tmp$3;
    const _bind = self.entries[idx$2];
    if (_bind === undefined) {
      entry$2.psl = psl;
      _M0MPB3Map10set__entryGsRPC14json4JsonE(self, entry$2, idx$2);
      return;
    } else {
      const _Some = _bind;
      const _curr_entry = _Some;
      if (psl > _curr_entry.psl) {
        entry$2.psl = psl;
        _M0MPB3Map10set__entryGsRPC14json4JsonE(self, entry$2, idx$2);
        _tmp = _curr_entry.psl + 1 | 0;
        _tmp$2 = idx$2 + 1 & self.capacity_mask;
        _tmp$3 = _curr_entry;
        continue;
      } else {
        _tmp = psl + 1 | 0;
        _tmp$2 = idx$2 + 1 & self.capacity_mask;
        continue;
      }
    }
  }
}
function _M0MPB3Map20rehash__place__entryGsRPC14json4JsonE(self, outer) {
  const hash = outer.hash;
  let _tmp = 0;
  let _tmp$2 = hash & self.capacity_mask;
  while (true) {
    const psl = _tmp;
    const idx = _tmp$2;
    const _bind = self.entries[idx];
    if (_bind === undefined) {
      outer.psl = psl;
      outer.prev = self.tail;
      _M0MPB3Map20add__entry__to__tailGsRPC14json4JsonE(self, idx, outer);
      return undefined;
    } else {
      const _Some = _bind;
      const _curr = _Some;
      if (psl > _curr.psl) {
        _M0MPB3Map10push__awayGsRPC14json4JsonE(self, idx, _curr);
        outer.psl = psl;
        outer.prev = self.tail;
        _M0MPB3Map20add__entry__to__tailGsRPC14json4JsonE(self, idx, outer);
        return undefined;
      } else {
        _tmp = psl + 1 | 0;
        _tmp$2 = idx + 1 & self.capacity_mask;
        continue;
      }
    }
  }
}
function _M0MPB3Map4growGsRPC14json4JsonE(self) {
  const old_head = self.head;
  const new_capacity = self.capacity << 1;
  self.entries = $make_array_len_and_init(new_capacity, undefined);
  self.capacity = new_capacity;
  self.capacity_mask = new_capacity - 1 | 0;
  self.grow_at = _M0FPB21calc__grow__threshold(self.capacity);
  self.size = 0;
  self.head = undefined;
  self.tail = -1;
  let _tmp = old_head;
  while (true) {
    const x = _tmp;
    if (x === undefined) {
      return;
    } else {
      const _Some = x;
      const _e = _Some;
      const next_in_chain = _e.next;
      _e.next = undefined;
      _M0MPB3Map20rehash__place__entryGsRPC14json4JsonE(self, _e);
      _tmp = next_in_chain;
      continue;
    }
  }
}
function _M0MPB3Map15set__with__hashGsRPC14json4JsonE(self, key, value, hash) {
  let _tmp = 0;
  let _tmp$2 = hash & self.capacity_mask;
  while (true) {
    const psl = _tmp;
    const idx = _tmp$2;
    const _bind = self.entries[idx];
    if (_bind === undefined) {
      if (self.size >= self.grow_at) {
        _M0MPB3Map4growGsRPC14json4JsonE(self);
        _tmp = 0;
        _tmp$2 = hash & self.capacity_mask;
        continue;
      }
      const _bind$2 = self.tail;
      const _bind$3 = undefined;
      const entry = new _M0TPB5EntryGsRPC14json4JsonE(_bind$2, _bind$3, psl, hash, key, value);
      _M0MPB3Map20add__entry__to__tailGsRPC14json4JsonE(self, idx, entry);
      return undefined;
    } else {
      const _Some = _bind;
      const _curr_entry = _Some;
      if (_curr_entry.hash === hash && _curr_entry.key === key) {
        _curr_entry.value = value;
        return undefined;
      }
      if (psl > _curr_entry.psl) {
        if (self.size >= self.grow_at) {
          _M0MPB3Map4growGsRPC14json4JsonE(self);
          _tmp = 0;
          _tmp$2 = hash & self.capacity_mask;
          continue;
        }
        _M0MPB3Map10push__awayGsRPC14json4JsonE(self, idx, _curr_entry);
        const _bind$2 = self.tail;
        const _bind$3 = undefined;
        const entry = new _M0TPB5EntryGsRPC14json4JsonE(_bind$2, _bind$3, psl, hash, key, value);
        _M0MPB3Map20add__entry__to__tailGsRPC14json4JsonE(self, idx, entry);
        return undefined;
      }
      _tmp = psl + 1 | 0;
      _tmp$2 = idx + 1 & self.capacity_mask;
      continue;
    }
  }
}
function _M0MPB3Map3setGsRPC14json4JsonE(self, key, value) {
  _M0MPB3Map15set__with__hashGsRPC14json4JsonE(self, key, value, _M0IPC16string6StringPB4Hash4hash(key));
}
function _M0MPB3Map3MapGsRPC14json4JsonE(arr, capacity) {
  const length = arr.end - arr.start | 0;
  let capacity$2;
  if (capacity === undefined) {
    capacity$2 = length === 0 ? 8 : _M0FPB21capacity__for__length(length);
  } else {
    const _Some = capacity;
    const _capacity = _Some;
    capacity$2 = _capacity >= 0 ? _M0FPB21capacity__for__length(_capacity > length ? _capacity : length) : $panic("capacity must be non-negative");
  }
  const m = _M0FPB8new__mapGsRPC14json4JsonE(capacity$2);
  const _bind = arr.end - arr.start | 0;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind) {
      const e = arr.buf[arr.start + _ | 0];
      _M0MPB3Map3setGsRPC14json4JsonE(m, e._0, e._1);
      _tmp = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return m;
}
function _M0MPB3Map4iterGsRPC14json4JsonE(self) {
  const curr_entry = new _M0TPB8MutLocalGORPB5EntryGsRPC14json4JsonEE(self.head);
  const len = self.size;
  const remaining = new _M0TPB8MutLocalGiE(len);
  return _M0MPB4Iter4IterGUsRPC14json4JsonEE(() => {
    _L: {
      if (remaining.val > 0) {
        const _bind = curr_entry.val;
        if (_bind === undefined) {
          break _L;
        } else {
          const _Some = _bind;
          const _x = _Some;
          const _key = _x.key;
          const _value = _x.value;
          const _next = _x.next;
          curr_entry.val = _next;
          remaining.val = remaining.val - 1 | 0;
          return { _0: _key, _1: _value };
        }
      } else {
        break _L;
      }
    }
    return undefined;
  }, len);
}
function _M0IPC16string6StringPB4Hash4hash(self) {
  let acc = (_M0FPB4seed >>> 0) + (374761393 >>> 0) | 0;
  const _bind = self.length;
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < _bind) {
      acc = (acc >>> 0) + (4 >>> 0) | 0;
      const v = self.charCodeAt(i);
      acc = _M0FPB13consume4__acc(acc, v);
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return _M0FPB13finalize__acc(acc);
}
function _M0MPC16double6Double7to__int(self) {
  return self !== self ? 0 : self >= 2147483647 ? 2147483647 : self <= -2147483648 ? -2147483648 : self | 0;
}
function _M0MPC16double6Double4ceil(_tmp) {
  return Math.ceil(_tmp);
}
function _M0MPC16double6Double5floor(_tmp) {
  return Math.floor(_tmp);
}
function _M0IPC16double6DoublePB4Show10to__string(self) {
  return String(self);
}
function _M0MPC15array5Array6removeGRP48pilotlog12ramprush__mb3src5model5EventE(self, index) {
  if (index >= 0 && index < self.len) {
    const value = self.buf[index];
    _M0MPB18UninitializedArray12unsafe__blitGRP48pilotlog12ramprush__mb3src5model5EventE(self.buf, index, self.buf, index + 1 | 0, (self.len - index | 0) - 1 | 0);
    const _p = self.len - 1 | 0;
    if (_p <= self.len) {
      self.len = _p;
    } else {
      $panic();
    }
    return value;
  } else {
    const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
    const _p = "index out of bounds: the len is from 0 to ";
    _string_builder.val = `${_string_builder.val}${_p}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, self.len);
    const _p$2 = " but the index is ";
    _string_builder.val = `${_string_builder.val}${_p$2}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, index);
    return $panic(_string_builder.val);
  }
}
function _M0MPC15array5Array3popGRPC14json10WriteFrameE(self) {
  const len = self.len;
  if (len === 0) {
    return undefined;
  } else {
    const index = len - 1 | 0;
    const v = self.buf[index];
    self.len = index;
    return v;
  }
}
function _M0MPC15array5Array6insertGRP48pilotlog12ramprush__mb3src5model8AircraftE(self, index, value) {
  if (index >= 0 && index <= self.len) {
    if (self.len === self.buf.length) {
      _M0MPC15array5Array7reallocGRP48pilotlog12ramprush__mb3src5model5EventE(self, self.len + 1 | 0);
    }
    _M0MPB18UninitializedArray12unsafe__blitGRP48pilotlog12ramprush__mb3src5model5EventE(self.buf, index + 1 | 0, self.buf, index, self.len - index | 0);
    const length = self.len;
    self.buf[index] = value;
    self.len = length + 1 | 0;
    return;
  } else {
    const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
    const _p = "index out of bounds: the len is from 0 to ";
    _string_builder.val = `${_string_builder.val}${_p}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, self.len);
    const _p$2 = " but the index is ";
    _string_builder.val = `${_string_builder.val}${_p$2}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, index);
    $panic(_string_builder.val);
    return;
  }
}
function _M0MPC15array5Array5clearGsE(self) {
  if (0 <= self.len) {
    self.len = 0;
    return;
  } else {
    $panic();
    return;
  }
}
function _M0MPC15array5Array8containsGsE(self, value) {
  const _bind = self.len;
  const _bind$2 = self.buf;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind) {
      const v = _bind$2[_];
      if (v === value) {
        return true;
      }
      _tmp = _ + 1 | 0;
      continue;
    } else {
      return false;
    }
  }
}
function _M0MPC14json4Json4JsonGdE(value) {
  return _M0IPC16double6DoublePC14json6ToJson8to__json(value);
}
function _M0IPC14bool4BoolPC14json6ToJson8to__json(self) {
  return self ? _M0DTPC14json4Json4True__ : _M0DTPC14json4Json5False__;
}
function _M0IPC13int3IntPC14json6ToJson8to__json(self) {
  const _p = self + 0;
  const _p$2 = undefined;
  return new _M0DTPC14json4Json6Number(_p, _p$2);
}
function _M0IPC16double6DoublePC14json6ToJson8to__json(self) {
  if (self !== self) {
    const _p = "NaN";
    return new _M0DTPC14json4Json6String(_p);
  } else {
    if (self > $i64_reinterpret_f64(9218868437227405311n)) {
      const _p = "Infinity";
      return new _M0DTPC14json4Json6String(_p);
    } else {
      if (self < $i64_reinterpret_f64(18442240474082181119n)) {
        const _p = "-Infinity";
        return new _M0DTPC14json4Json6String(_p);
      } else {
        const _p = undefined;
        return new _M0DTPC14json4Json6Number(self, _p);
      }
    }
  }
}
function _M0FPC14json20need__escape__scalar(str, escape_slash, start, end) {
  let _tmp = start;
  while (true) {
    const i = _tmp;
    if (i < end) {
      const _p = str.charCodeAt(i);
      if (_p === 34 || (_p === 92 || (_p < 32 || escape_slash && _p === 47))) {
        return true;
      }
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return false;
}
function _M0FPC14json12need__escape(str, escape_slash) {
  return _M0FPC14json20need__escape__scalar(str, escape_slash, 0, str.length);
}
function _M0FPC14json13write__escape(buf, code) {
  switch (code) {
    case 34: {
      const _p = "\\\"";
      buf.val = `${buf.val}${_p}`;
      return;
    }
    case 92: {
      const _p$2 = "\\\\";
      buf.val = `${buf.val}${_p$2}`;
      return;
    }
    case 47: {
      const _p$3 = "\\/";
      buf.val = `${buf.val}${_p$3}`;
      return;
    }
    case 10: {
      const _p$4 = "\\n";
      buf.val = `${buf.val}${_p$4}`;
      return;
    }
    case 13: {
      const _p$5 = "\\r";
      buf.val = `${buf.val}${_p$5}`;
      return;
    }
    case 8: {
      const _p$6 = "\\b";
      buf.val = `${buf.val}${_p$6}`;
      return;
    }
    case 9: {
      const _p$7 = "\\t";
      buf.val = `${buf.val}${_p$7}`;
      return;
    }
    case 12: {
      const _p$8 = "\\f";
      buf.val = `${buf.val}${_p$8}`;
      return;
    }
    default: {
      const _p$9 = "\\u00";
      buf.val = `${buf.val}${_p$9}`;
      _M0MPB13StringBuilder13write__objectGsE(buf, _M0MPC14byte4Byte7to__hex(code & 255));
      return;
    }
  }
}
function _M0FPC14json14write__escaped(buf, str, escape_slash) {
  if (!_M0FPC14json12need__escape(str, escape_slash)) {
    buf.val = `${buf.val}${str}`;
    return undefined;
  }
  const _bind = str.length;
  let _tmp = 0;
  let _tmp$2 = 0;
  while (true) {
    const i = _tmp;
    const run_start = _tmp$2;
    if (i < _bind) {
      const code = str.charCodeAt(i);
      if (code === 34 || (code === 92 || (code < 32 || escape_slash && code === 47))) {
        _M0IPB13StringBuilderPB6Logger11write__view(buf, _M0MPC16string6String19exact__view_2einner(str, run_start, i));
        _M0FPC14json13write__escape(buf, code);
        _tmp = i + 1 | 0;
        _tmp$2 = i + 1 | 0;
        continue;
      } else {
        _tmp = i + 1 | 0;
        continue;
      }
    } else {
      _M0IPB13StringBuilderPB6Logger11write__view(buf, _M0MPC16string6String19exact__view_2einner(str, run_start, undefined));
      return;
    }
  }
}
function _M0FPC14json13write__indent(buf, cache, level, indent) {
  while (true) {
    if (cache.len <= level) {
      if (cache.len >= 1) {
        const _bind = cache.len - 1 | 0;
        const _last = cache.buf[_bind];
        _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(cache, `${_last}${_M0MPC16string6String6repeat(" ", indent)}`);
      } else {
        _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(cache, "\n");
      }
      continue;
    } else {
      break;
    }
  }
  if (level < 0 || level >= cache.len) {
    $panic();
  }
  const _p = cache.buf[level];
  buf.val = `${buf.val}${_p}`;
}
function _M0MPC14json4Json17stringify_2einner(self, escape_slash, indent, replacer) {
  const buf = _M0MPB13StringBuilder21StringBuilder_2einner(0);
  const indent_cache = new _M0TPB5ArrayGsE([], 0);
  const stack = new _M0TPB5ArrayGRPC14json10WriteFrameE([], 0);
  let depth = 0;
  let _tmp = self;
  _L: while (true) {
    const x = _tmp;
    if (x === undefined) {
      if (stack.len === 0) {
        break;
      } else {
        const _bind = stack.len - 1 | 0;
        const _x = stack.buf[_bind];
        if (_x.$tag === 0) {
          const _Array = _x;
          const _arr = _Array._0;
          const _i = _Array._1;
          if (_i < _arr.len) {
            if (_i < 0 || _i >= _arr.len) {
              $panic();
            }
            const element = _arr.buf[_i];
            _Array._1 = _i + 1 | 0;
            if (_i > 0) {
              _M0IPB13StringBuilderPB6Logger11write__char(buf, 44);
              if (indent > 0) {
                _M0FPC14json13write__indent(buf, indent_cache, depth, indent);
              }
            }
            _tmp = element;
            continue;
          } else {
            depth = depth - 1 | 0;
            _M0MPC15array5Array3popGRPC14json10WriteFrameE(stack);
            if (indent > 0) {
              _M0FPC14json13write__indent(buf, indent_cache, depth, indent);
            }
            _M0IPB13StringBuilderPB6Logger11write__char(buf, 93);
            _tmp = undefined;
            continue;
          }
        } else {
          const _Object = _x;
          const _iterator = _Object._0;
          const _first = _Object._1;
          const _bind$2 = _M0MPB4Iter4nextGUsRPC14json4JsonEE(_iterator);
          if (_bind$2 === undefined) {
            depth = depth - 1 | 0;
            _M0MPC15array5Array3popGRPC14json10WriteFrameE(stack);
            if (indent > 0 && !_first) {
              _M0FPC14json13write__indent(buf, indent_cache, depth, indent);
            }
            _M0IPB13StringBuilderPB6Logger11write__char(buf, 125);
            _tmp = undefined;
            continue;
          } else {
            const _Some = _bind$2;
            const _x$2 = _Some;
            const _k = _x$2._0;
            const _v = _x$2._1;
            let v2 = _v;
            if (replacer === undefined) {
            } else {
              const _Some$2 = replacer;
              const _replacer = _Some$2;
              const _func = _replacer.f;
              const _bind$3 = _func(_k, _v);
              if (_bind$3 === undefined) {
                _tmp = undefined;
                continue;
              } else {
                const _Some$3 = _bind$3;
                const _v$2 = _Some$3;
                v2 = _v$2;
              }
            }
            if (!_first) {
              _M0IPB13StringBuilderPB6Logger11write__char(buf, 44);
            }
            if (indent > 0) {
              _M0FPC14json13write__indent(buf, indent_cache, depth, indent);
            }
            _M0IPB13StringBuilderPB6Logger11write__char(buf, 34);
            _M0FPC14json14write__escaped(buf, _k, escape_slash);
            const _p = "\":";
            buf.val = `${buf.val}${_p}`;
            if (indent > 0) {
              _M0IPB13StringBuilderPB6Logger11write__char(buf, 32);
            }
            _Object._1 = false;
            _tmp = v2;
            continue;
          }
        }
      }
    } else {
      const _Some = x;
      const _value = _Some;
      switch (_value.$tag) {
        case 6: {
          const _Object = _value;
          const _members = _Object._0;
          if (_members.size === 0) {
            const _p = "{}";
            buf.val = `${buf.val}${_p}`;
          } else {
            depth = depth + 1 | 0;
            _M0IPB13StringBuilderPB6Logger11write__char(buf, 123);
            _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(stack, new _M0DTPC14json10WriteFrame6Object(_M0MPB3Map4iterGsRPC14json4JsonE(_members), true));
          }
          break;
        }
        case 5: {
          const _Array = _value;
          const _arr = _Array._0;
          if (_arr.len === 0) {
            const _p = "[]";
            buf.val = `${buf.val}${_p}`;
          } else {
            depth = depth + 1 | 0;
            _M0IPB13StringBuilderPB6Logger11write__char(buf, 91);
            if (indent > 0) {
              _M0FPC14json13write__indent(buf, indent_cache, depth, indent);
            }
            _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(stack, new _M0DTPC14json10WriteFrame5Array(_arr, 0));
          }
          break;
        }
        case 4: {
          const _String = _value;
          const _s = _String._0;
          _M0IPB13StringBuilderPB6Logger11write__char(buf, 34);
          _M0FPC14json14write__escaped(buf, _s, escape_slash);
          _M0IPB13StringBuilderPB6Logger11write__char(buf, 34);
          break;
        }
        case 3: {
          const _Number = _value;
          const _n = _Number._0;
          const _repr = _Number._1;
          if (_repr === undefined) {
            if (!(_n >= _M0FPB18double__min__value && _n <= _M0FPB18double__max__value)) {
              _tmp = _M0MPC14json4Json4JsonGdE(_n);
              continue _L;
            } else {
              _M0MPB13StringBuilder13write__objectGdE(buf, _n);
            }
          } else {
            const _Some$2 = _repr;
            const _r = _Some$2;
            buf.val = `${buf.val}${_r}`;
          }
          break;
        }
        case 1: {
          const _p = "true";
          buf.val = `${buf.val}${_p}`;
          break;
        }
        case 2: {
          const _p$2 = "false";
          buf.val = `${buf.val}${_p$2}`;
          break;
        }
        default: {
          const _p$3 = "null";
          buf.val = `${buf.val}${_p$3}`;
        }
      }
      _tmp = undefined;
      continue;
    }
  }
  return buf.val;
}
function _M0FP48pilotlog12ramprush__mb3src6kernel11rank__index(score, strikes, major) {
  const base = score >= 8000 ? 3 : score >= 4500 ? 2 : score >= 2000 ? 1 : 0;
  return (strikes >= 3 || major !== 0) && base > 1 ? 1 : base;
}
function _M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(_x_201, _x_202) {
  switch (_x_201) {
    case 0: {
      if (_x_202 === 0) {
        return true;
      } else {
        return false;
      }
    }
    case 1: {
      if (_x_202 === 1) {
        return true;
      } else {
        return false;
      }
    }
    case 2: {
      if (_x_202 === 2) {
        return true;
      } else {
        return false;
      }
    }
    case 3: {
      if (_x_202 === 3) {
        return true;
      } else {
        return false;
      }
    }
    default: {
      if (_x_202 === 4) {
        return true;
      } else {
        return false;
      }
    }
  }
}
function _M0FP48pilotlog12ramprush__mb3src5model11type__index(key) {
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < _M0FP48pilotlog12ramprush__mb3src5model5types.len) {
      if (i < 0 || i >= _M0FP48pilotlog12ramprush__mb3src5model5types.len) {
        $panic();
      }
      if (_M0FP48pilotlog12ramprush__mb3src5model5types.buf[i].key === key) {
        return i;
      }
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return -1;
}
function _M0FP48pilotlog12ramprush__mb3src5model12spot__by__id(id) {
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model5spots.len;
  const _bind$2 = _M0FP48pilotlog12ramprush__mb3src5model5spots.buf;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind) {
      const s = _bind$2[_];
      if (s.id === id) {
        return s;
      }
      _tmp = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return undefined;
}
function _M0FP48pilotlog12ramprush__mb3src5model10neighbours(id) {
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model12spot__by__id(id);
  if (_bind === undefined) {
    return new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model4SpotE([], 0);
  } else {
    const _Some = _bind;
    const _s = _Some;
    const _p = new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model4SpotE([], 0);
    const _p$2 = _M0FP48pilotlog12ramprush__mb3src5model5spots.len;
    const _p$3 = _M0FP48pilotlog12ramprush__mb3src5model5spots.buf;
    let _tmp = 0;
    while (true) {
      const _p$4 = _tmp;
      if (_p$4 < _p$2) {
        const _p$5 = _p$3[_p$4];
        let _tmp$2;
        if (_p$5.jet === _s.jet) {
          const _p$6 = _p$5.index;
          const _p$7 = _s.index;
          _tmp$2 = (_p$6 - _p$7 | 0) === 1 || (_p$7 - _p$6 | 0) === 1;
        } else {
          _tmp$2 = false;
        }
        if (_tmp$2) {
          _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(_p, _p$5);
        }
        _tmp = _p$4 + 1 | 0;
        continue;
      } else {
        return _p;
      }
    }
  }
}
function _M0FP48pilotlog12ramprush__mb3src5model8wave__at(t, duration) {
  let f;
  if (duration > 0) {
    const x = t / duration;
    const x$2 = x < 0.9999 ? x : 0.9999;
    f = x$2 > 0 ? x$2 : 0;
  } else {
    f = 0;
  }
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model5waves.len;
  const _bind$2 = _M0FP48pilotlog12ramprush__mb3src5model5waves.buf;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind) {
      const w = _bind$2[_];
      if (f >= w.from && f < w.to) {
        return w;
      }
      _tmp = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const _bind$3 = _M0FP48pilotlog12ramprush__mb3src5model5waves.len - 1 | 0;
  if (_bind$3 < 0 || _bind$3 >= _M0FP48pilotlog12ramprush__mb3src5model5waves.len) {
    $panic();
  }
  return _M0FP48pilotlog12ramprush__mb3src5model5waves.buf[_bind$3];
}
function _M0FP48pilotlog12ramprush__mb3src5model9rank__for(score, strikes, major) {
  return _M0FP48pilotlog12ramprush__mb3src6kernel11rank__index(score, strikes, major ? 1 : 0);
}
function _M0FP48pilotlog12ramprush__mb3src5model17combo__multiplier(combo) {
  return 1 + 0.1 * ((combo < 0 ? 0 : combo > 10 ? 10 : combo) + 0);
}
function _M0FP48pilotlog12ramprush__mb3src5model9js__round(x) {
  return _M0MPC16double6Double5floor(x + 0.5);
}
function _M0MP48pilotlog12ramprush__mb3src5model5Phase4name(self) {
  switch (self) {
    case 0: {
      return "queued";
    }
    case 1: {
      return "taxiIn";
    }
    case 2: {
      return "parked";
    }
    case 3: {
      return "tow";
    }
    default: {
      return "taxiOut";
    }
  }
}
function _M0FP48pilotlog12ramprush__mb3src5model13create__shift(seed, length, duration) {
  const d = duration > 0 ? duration : length === "short" ? 120 : 180;
  return new _M0TP48pilotlog12ramprush__mb3src5model5State(seed, seed === 0 ? 1 : seed, 0, d, 1, 2, 0, new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model8AircraftE([], 0), new _M0TP48pilotlog12ramprush__mb3src5model5Truck(undefined, 0), new _M0TP48pilotlog12ramprush__mb3src5model5Truck(undefined, 0), undefined, new _M0TP48pilotlog12ramprush__mb3src5model5Truck(undefined, 0), 0, 0, 0, 0, false, undefined, undefined, new _M0TP48pilotlog12ramprush__mb3src5model5Stats(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0), new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model5EventE([], 0));
}
function _M0FP48pilotlog12ramprush__mb3src5model12next__random(s) {
  const a0 = (s.rng >>> 0) + (1831565813 >>> 0) | 0;
  s.rng = a0;
  let a = Math.imul(a0 ^ (a0 >>> 15 | 0), a0 | 1) | 0;
  a = a ^ ((a >>> 0) + ((Math.imul(a ^ (a >>> 7 | 0), a | 61) | 0) >>> 0) | 0);
  return $f64_convert_i32_u(a ^ (a >>> 14 | 0)) / 4294967296;
}
function _M0FP48pilotlog12ramprush__mb3src5model14pick__weighted(s, weights) {
  let total = 0;
  let last = 0;
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < weights.len) {
      if (i < 0 || i >= weights.len) {
        $panic();
      }
      if (weights.buf[i] > 0) {
        const _tmp$2 = total;
        if (i < 0 || i >= weights.len) {
          $panic();
        }
        total = _tmp$2 + weights.buf[i] | 0;
        last = i;
      }
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  let r = _M0FP48pilotlog12ramprush__mb3src5model12next__random(s) * (total + 0);
  let _tmp$2 = 0;
  while (true) {
    const i = _tmp$2;
    if (i < weights.len) {
      if (i < 0 || i >= weights.len) {
        $panic();
      }
      if (weights.buf[i] > 0) {
        const _tmp$3 = r;
        if (i < 0 || i >= weights.len) {
          $panic();
        }
        r = _tmp$3 - (weights.buf[i] + 0);
        if (r < 0) {
          return i;
        }
      }
      _tmp$2 = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return last;
}
function _M0FP48pilotlog12ramprush__mb3src5model6round1(t) {
  return _M0FP48pilotlog12ramprush__mb3src5model9js__round(t * 10) / 10;
}
function _M0FP48pilotlog12ramprush__mb3src5model9log__code(s, kind, msg, id, code, pts) {
  _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(s.events, new _M0TP48pilotlog12ramprush__mb3src5model5Event(_M0FP48pilotlog12ramprush__mb3src5model6round1(s.t), kind, msg, code, id, pts));
  if (s.events.len > 60) {
    _M0MPC15array5Array6removeGRP48pilotlog12ramprush__mb3src5model5EventE(s.events, 0);
    return;
  } else {
    return;
  }
}
function _M0FP48pilotlog12ramprush__mb3src5model3log(s, kind, msg, id, code, pts) {
  _M0FP48pilotlog12ramprush__mb3src5model9log__code(s, kind, msg, id, undefined, pts);
}
function _M0FP48pilotlog12ramprush__mb3src5model15spawn__aircraft(s, ty, quick, bad_ticket) {
  const wave = _M0FP48pilotlog12ramprush__mb3src5model8wave__at(s.t, s.duration);
  const key = ty >= 0 && ty < _M0FP48pilotlog12ramprush__mb3src5model5types.len ? ty : _M0FP48pilotlog12ramprush__mb3src5model14pick__weighted(s, wave.weights);
  if (key < 0 || key >= _M0FP48pilotlog12ramprush__mb3src5model5types.len) {
    $panic();
  }
  const tt = _M0FP48pilotlog12ramprush__mb3src5model5types.buf[key];
  const is_quick = quick >= 0 ? quick === 1 : _M0FP48pilotlog12ramprush__mb3src5model12next__random(s) < wave.quick && tt.turbine;
  const wrong = bad_ticket >= 0 ? bad_ticket === 1 : _M0FP48pilotlog12ramprush__mb3src5model12next__random(s) < wave.bad_ticket;
  const _bind = s.call_idx % _M0FP48pilotlog12ramprush__mb3src5model9callsigns.len | 0;
  if (_bind < 0 || _bind >= _M0FP48pilotlog12ramprush__mb3src5model9callsigns.len) {
    $panic();
  }
  const callsign = _M0FP48pilotlog12ramprush__mb3src5model9callsigns.buf[_bind];
  s.call_idx = s.call_idx + 1 | 0;
  const slot = is_quick ? tt.quick_slot : tt.slot;
  const ac = new _M0TP48pilotlog12ramprush__mb3src5model8Aircraft(s.next_id, callsign, key, tt.span, tt.len, tt.fuel, wrong ? (tt.fuel === _M0FP48pilotlog12ramprush__mb3src5model5avgas ? _M0FP48pilotlog12ramprush__mb3src5model4jeta : _M0FP48pilotlog12ramprush__mb3src5model5avgas) : tt.fuel, tt.gpu, tt.tow, is_quick, s.t, s.t + (slot + 0), slot, 0, undefined, 0, false, false, false, false, false, false, false, true, false, undefined, undefined);
  s.next_id = s.next_id + 1 | 0;
  _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(s.aircraft, ac);
  s.stats.arrived = s.stats.arrived + 1 | 0;
  _M0FP48pilotlog12ramprush__mb3src5model3log(s, "arrive", `${callsign} ${tt.label} inbound${is_quick ? " · QUICK TURN" : ""}`, ac.id, undefined, undefined);
  return ac;
}
function _M0FP48pilotlog12ramprush__mb3src5model16active__aircraft(s) {
  const _p = s.aircraft;
  const _p$2 = new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model8AircraftE([], 0);
  const _p$3 = _p.len;
  const _p$4 = _p.buf;
  let _tmp = 0;
  while (true) {
    const _p$5 = _tmp;
    if (_p$5 < _p$3) {
      const _p$6 = _p$4[_p$5];
      if (!_p$6.gone) {
        _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(_p$2, _p$6);
      }
      _tmp = _p$5 + 1 | 0;
      continue;
    } else {
      return _p$2;
    }
  }
}
function _M0FP48pilotlog12ramprush__mb3src5model16queued__aircraft(s) {
  const _p = s.aircraft;
  const _p$2 = new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model8AircraftE([], 0);
  const _p$3 = _p.len;
  const _p$4 = _p.buf;
  let _tmp = 0;
  while (true) {
    const _p$5 = _tmp;
    if (_p$5 < _p$3) {
      const _p$6 = _p$4[_p$5];
      if (!_p$6.gone && _M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(_p$6.phase, 0)) {
        _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(_p$2, _p$6);
      }
      _tmp = _p$5 + 1 | 0;
      continue;
    } else {
      return _p$2;
    }
  }
}
function _M0FP48pilotlog12ramprush__mb3src5model16aircraft__by__id(s, id) {
  const _bind = s.aircraft;
  const _bind$2 = _bind.len;
  const _bind$3 = _bind.buf;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind$2) {
      const a = _bind$3[_];
      if (a.id === id) {
        return a;
      }
      _tmp = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return undefined;
}
function _M0FP48pilotlog12ramprush__mb3src5model8occupant(s, spot_id) {
  const _bind = s.aircraft;
  const _bind$2 = _bind.len;
  const _bind$3 = _bind.buf;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind$2) {
      const a = _bind$3[_];
      if (!a.gone) {
        const _bind$4 = a.spot;
        if (_bind$4 === undefined) {
        } else {
          const _Some = _bind$4;
          const _x = _Some;
          if (_x === spot_id) {
            return a;
          }
        }
      }
      _tmp = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return undefined;
}
function _M0FP48pilotlog12ramprush__mb3src5model3res(ok, code, msg) {
  return new _M0TP48pilotlog12ramprush__mb3src5model9ActResult(ok, code, msg, false, false);
}
function _M0FP48pilotlog12ramprush__mb3src5model11spot__check(s, ac, spot_id) {
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model12spot__by__id(spot_id);
  let sp;
  if (_bind === undefined) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "NO_SPOT", "Unknown spot");
  } else {
    const _Some = _bind;
    sp = _Some;
  }
  const _bind$2 = _M0FP48pilotlog12ramprush__mb3src5model8occupant(s, spot_id);
  if (_bind$2 === undefined) {
  } else {
    const _Some = _bind$2;
    const _occ = _Some;
    if (_occ.id !== ac.id) {
      return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "OCCUPIED", `${sp.id} is occupied by ${_occ.callsign}`);
    }
  }
  const _p = ac.span;
  const _p$2 = sp.max_span;
  if (!(_p <= _p$2)) {
    const _p$3 = ac.ty;
    if (_p$3 < 0 || _p$3 >= _M0FP48pilotlog12ramprush__mb3src5model5types.len) {
      $panic();
    }
    const _tmp = _M0FP48pilotlog12ramprush__mb3src5model5types.buf[_p$3].label;
    const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
    const _p$4 = " (";
    _string_builder.val = `${_string_builder.val}${_p$4}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, ac.span);
    const _p$5 = " ft span) won't fit ";
    _string_builder.val = `${_string_builder.val}${_p$5}`;
    const _tmp$2 = _string_builder.val;
    const _tmp$3 = sp.id;
    const _string_builder$2 = _M0MPB13StringBuilder21StringBuilder_2einner(8);
    const _p$6 = " (max ";
    _string_builder$2.val = `${_string_builder$2.val}${_p$6}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder$2, sp.max_span);
    const _p$7 = " ft)";
    _string_builder$2.val = `${_string_builder$2.val}${_p$7}`;
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "WONT_FIT", `${_tmp}${_tmp$2}${_tmp$3}${_string_builder$2.val}`);
  }
  const _bind$3 = _M0FP48pilotlog12ramprush__mb3src5model10neighbours(spot_id);
  const _bind$4 = _bind$3.len;
  const _bind$5 = _bind$3.buf;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind$4) {
      const n = _bind$5[_];
      const _bind$6 = _M0FP48pilotlog12ramprush__mb3src5model8occupant(s, n.id);
      if (_bind$6 === undefined) {
      } else {
        const _Some = _bind$6;
        const _o = _Some;
        let _tmp$2;
        if (_o.id !== ac.id) {
          const _p$3 = ac.span;
          const _p$4 = _o.span;
          const _p$5 = sp.pitch;
          _tmp$2 = !(((_p$3 + _p$4 | 0) + 20 | 0) <= (Math.imul(2, _p$5) | 0));
        } else {
          _tmp$2 = false;
        }
        if (_tmp$2) {
          const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
          const _p$3 = "Wingtip clearance: ";
          _string_builder.val = `${_string_builder.val}${_p$3}`;
          _M0MPB13StringBuilder13write__objectGiE(_string_builder, ac.span);
          const _p$4 = " ft next to ";
          _string_builder.val = `${_string_builder.val}${_p$4}`;
          const _tmp$3 = _string_builder.val;
          const _tmp$4 = _o.callsign;
          const _string_builder$2 = _M0MPB13StringBuilder21StringBuilder_2einner(8);
          const _p$5 = " (";
          _string_builder$2.val = `${_string_builder$2.val}${_p$5}`;
          _M0MPB13StringBuilder13write__objectGiE(_string_builder$2, _o.span);
          const _p$6 = " ft) in ";
          _string_builder$2.val = `${_string_builder$2.val}${_p$6}`;
          const _tmp$5 = _string_builder$2.val;
          const _tmp$6 = n.id;
          const _string_builder$3 = _M0MPB13StringBuilder21StringBuilder_2einner(8);
          const _p$7 = " leaves < ";
          _string_builder$3.val = `${_string_builder$3.val}${_p$7}`;
          _M0MPB13StringBuilder13write__objectGiE(_string_builder$3, _M0FP48pilotlog12ramprush__mb3src6kernel21clearance__buffer__ft);
          const _p$8 = " ft";
          _string_builder$3.val = `${_string_builder$3.val}${_p$8}`;
          return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "CLEARANCE", `${_tmp$3}${_tmp$4}${_tmp$5}${_tmp$6}${_string_builder$3.val}`);
        }
      }
      _tmp = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return _M0FP48pilotlog12ramprush__mb3src5model3res(true, "OK", `${sp.id} clear`);
}
function _M0FP48pilotlog12ramprush__mb3src5model17compatible__spots(s, ac) {
  const out = new _M0TPB5ArrayGsE([], 0);
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model5spots.len;
  const _bind$2 = _M0FP48pilotlog12ramprush__mb3src5model5spots.buf;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind) {
      const sp = _bind$2[_];
      if (_M0FP48pilotlog12ramprush__mb3src5model11spot__check(s, ac, sp.id).ok) {
        _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(out, sp.id);
      }
      _tmp = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return out;
}
function _M0FP48pilotlog12ramprush__mb3src5model10end__shift(s, reason) {
  if (s.done) {
    return undefined;
  }
  s.done = true;
  s.end_reason = reason;
  _M0FP48pilotlog12ramprush__mb3src5model3log(s, "end", reason === "time" ? "Shift complete" : reason === "strikes" ? "Three safety strikes — shift stopped" : "Major incident — shift stopped", undefined, undefined, undefined);
}
function _M0FP48pilotlog12ramprush__mb3src5model6strike(s, ac, code, msg, penalty) {
  const _p = s.strikes;
  s.strikes = _p + 1 | 0;
  s.combo = 0;
  s.score = s.score + penalty | 0;
  ac.clean = false;
  _M0FP48pilotlog12ramprush__mb3src5model9log__code(s, "strike", msg, ac.id, code, undefined);
  const _p$2 = s.strikes;
  if (_p$2 >= 3) {
    _M0FP48pilotlog12ramprush__mb3src5model10end__shift(s, "strikes");
  }
  return new _M0TP48pilotlog12ramprush__mb3src5model9ActResult(false, code, msg, true, false);
}
function _M0FP48pilotlog12ramprush__mb3src5model9check__ac(s, id) {
  if (s.done) {
    return new _M0DTPB6ResultGRP48pilotlog12ramprush__mb3src5model8AircraftRP48pilotlog12ramprush__mb3src5model9ActResultE3Err(_M0FP48pilotlog12ramprush__mb3src5model3res(false, "SHIFT_OVER", "Shift is over"));
  }
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model16aircraft__by__id(s, id);
  if (_bind === undefined) {
    return new _M0DTPB6ResultGRP48pilotlog12ramprush__mb3src5model8AircraftRP48pilotlog12ramprush__mb3src5model9ActResultE3Err(_M0FP48pilotlog12ramprush__mb3src5model3res(false, "NO_AIRCRAFT", "No such aircraft on the ramp"));
  } else {
    const _Some = _bind;
    const _ac = _Some;
    return _ac.gone ? new _M0DTPB6ResultGRP48pilotlog12ramprush__mb3src5model8AircraftRP48pilotlog12ramprush__mb3src5model9ActResultE3Err(_M0FP48pilotlog12ramprush__mb3src5model3res(false, "NO_AIRCRAFT", "No such aircraft on the ramp")) : _ac.busy_until > s.t + 1e-09 ? new _M0DTPB6ResultGRP48pilotlog12ramprush__mb3src5model8AircraftRP48pilotlog12ramprush__mb3src5model9ActResultE3Err(_M0FP48pilotlog12ramprush__mb3src5model3res(false, "BUSY", `${_ac.callsign} is busy`)) : new _M0DTPB6ResultGRP48pilotlog12ramprush__mb3src5model8AircraftRP48pilotlog12ramprush__mb3src5model9ActResultE2Ok(_ac);
  }
}
function _M0FP48pilotlog12ramprush__mb3src5model7marshal(s, id, spot_id) {
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model9check__ac(s, id);
  let ac;
  if (_bind.$tag === 0) {
    const _Err = _bind;
    const _r = _Err._0;
    return _r;
  } else {
    const _Ok = _bind;
    ac = _Ok._0;
  }
  if (_M0IP016_24default__implPB2Eq10not__equalGRP48pilotlog12ramprush__mb3src5model5PhaseE(ac.phase, 0)) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "NOT_QUEUED", `${ac.callsign} is already parked`);
  }
  const chk = _M0FP48pilotlog12ramprush__mb3src5model11spot__check(s, ac, spot_id);
  if (chk.code === "CLEARANCE") {
    s.stats.clearance_stops = s.stats.clearance_stops + 1 | 0;
    return _M0FP48pilotlog12ramprush__mb3src5model6strike(s, ac, "CLEARANCE", `WINGTIP CLEARANCE — STOP. ${chk.msg}`, -120);
  }
  if (chk.code === "WONT_FIT") {
    s.stats.wrong_spot = s.stats.wrong_spot + 1 | 0;
    s.score = s.score + -25 | 0;
    ac.clean = false;
    _M0FP48pilotlog12ramprush__mb3src5model3log(s, "warn", chk.msg, id, undefined, undefined);
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, chk.code, chk.msg);
  }
  if (!chk.ok) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, chk.code, chk.msg);
  }
  ac.phase = 1;
  ac.spot = spot_id;
  ac.busy_until = s.t + 3;
  _M0FP48pilotlog12ramprush__mb3src5model3log(s, "marshal", `${ac.callsign} marshalled to ${spot_id}`, id, undefined, undefined);
  return _M0FP48pilotlog12ramprush__mb3src5model3res(true, "OK", `Marshalling ${ac.callsign} to ${spot_id}`);
}
function _M0FP48pilotlog12ramprush__mb3src5model5chock(s, id) {
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model9check__ac(s, id);
  let ac;
  if (_bind.$tag === 0) {
    const _Err = _bind;
    const _r = _Err._0;
    return _r;
  } else {
    const _Ok = _bind;
    ac = _Ok._0;
  }
  if (_M0IP016_24default__implPB2Eq10not__equalGRP48pilotlog12ramprush__mb3src5model5PhaseE(ac.phase, 2)) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "NOT_PARKED", `${ac.callsign} isn't parked yet`);
  }
  if (ac.chocked) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "DONE", "Chocks & cones already set");
  }
  ac.chocked = true;
  ac.busy_until = s.t + 1.5;
  _M0FP48pilotlog12ramprush__mb3src5model3log(s, "chock", `${ac.callsign} chocked & coned`, id, undefined, undefined);
  return _M0FP48pilotlog12ramprush__mb3src5model3res(true, "OK", "Chocks in, cones out");
}
function _M0FP48pilotlog12ramprush__mb3src5model4fuel(s, id, grade) {
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model9check__ac(s, id);
  let ac;
  if (_bind.$tag === 0) {
    const _Err = _bind;
    const _r = _Err._0;
    return _r;
  } else {
    const _Ok = _bind;
    ac = _Ok._0;
  }
  if (!(grade === _M0FP48pilotlog12ramprush__mb3src5model5avgas) && !(grade === _M0FP48pilotlog12ramprush__mb3src5model4jeta)) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "NO_TRUCK", "Unknown truck");
  }
  if (_M0IP016_24default__implPB2Eq10not__equalGRP48pilotlog12ramprush__mb3src5model5PhaseE(ac.phase, 2)) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "NOT_PARKED", `${ac.callsign} isn't parked yet`);
  }
  if (!ac.chocked) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "NO_CHOCKS", "Chocks & cones before fueling");
  }
  if (ac.fueled) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "DONE", "Already fueled");
  }
  if (ac.fueling) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "FUELING", "Already fueling");
  }
  let engine;
  const _bind$2 = ac.ty;
  if (_bind$2 < 0 || _bind$2 >= _M0FP48pilotlog12ramprush__mb3src5model5types.len) {
    $panic();
  }
  if (_M0FP48pilotlog12ramprush__mb3src5model5types.buf[_bind$2].turbine) {
    engine = 1;
  } else {
    engine = 0;
  }
  const _p = grade === _M0FP48pilotlog12ramprush__mb3src5model5avgas ? 0 : 1;
  if (!(engine === _p)) {
    s.stats.misfuel_stops = s.stats.misfuel_stops + 1 | 0;
    const _p$2 = ac.ty;
    if (_p$2 < 0 || _p$2 >= _M0FP48pilotlog12ramprush__mb3src5model5types.len) {
      $panic();
    }
    return _M0FP48pilotlog12ramprush__mb3src5model6strike(s, ac, "MISFUEL", `MISFUEL PREVENTED — SAFETY STOP. ${_M0FP48pilotlog12ramprush__mb3src5model5types.buf[_p$2].label} ${ac.callsign} takes ${ac.fuel} only, not ${grade}.`, -150);
  }
  const truck = grade === _M0FP48pilotlog12ramprush__mb3src5model5avgas ? s.avgas_truck : s.jet_truck;
  const _bind$3 = truck.busy_with;
  if (_bind$3 === undefined) {
  } else {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "TRUCK_BUSY", `${grade} truck is busy`);
  }
  const _bind$4 = ac.ty;
  if (_bind$4 < 0 || _bind$4 >= _M0FP48pilotlog12ramprush__mb3src5model5types.len) {
    $panic();
  }
  const secs = _M0FP48pilotlog12ramprush__mb3src5model5types.buf[_bind$4].fuel_secs;
  truck.busy_with = ac.id;
  truck.until = s.t + (secs + 0);
  ac.fueling = true;
  const _p$2 = ac.ticket;
  const _p$3 = ac.fuel;
  const caught = !(_p$2 === _p$3);
  if (caught) {
    s.stats.catches = s.stats.catches + 1 | 0;
    s.score = s.score + 75 | 0;
    _M0FP48pilotlog12ramprush__mb3src5model3log(s, "catch", `CAUGHT: ticket said ${ac.ticket}, placard says ${ac.fuel}. Fueled to the placard.`, id, undefined, undefined);
  }
  _M0FP48pilotlog12ramprush__mb3src5model3log(s, "fuel", `${grade} truck fueling ${ac.callsign}`, id, undefined, undefined);
  return new _M0TP48pilotlog12ramprush__mb3src5model9ActResult(true, "OK", `Fueling ${ac.callsign} with ${grade}`, false, caught);
}
function _M0FP48pilotlog12ramprush__mb3src5model3gpu(s, id) {
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model9check__ac(s, id);
  let ac;
  if (_bind.$tag === 0) {
    const _Err = _bind;
    const _r = _Err._0;
    return _r;
  } else {
    const _Ok = _bind;
    ac = _Ok._0;
  }
  if (_M0IP016_24default__implPB2Eq10not__equalGRP48pilotlog12ramprush__mb3src5model5PhaseE(ac.phase, 2)) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "NOT_PARKED", `${ac.callsign} isn't parked yet`);
  }
  if (ac.gpu_on) {
    ac.gpu_on = false;
    s.gpu_with = undefined;
    ac.busy_until = s.t + 1;
    _M0FP48pilotlog12ramprush__mb3src5model3log(s, "gpu", `GPU disconnected from ${ac.callsign}`, id, undefined, undefined);
    return _M0FP48pilotlog12ramprush__mb3src5model3res(true, "OK", "GPU disconnected & stowed");
  }
  if (!ac.needs_gpu) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "NOT_REQUESTED", "No GPU requested");
  }
  if (ac.gpu_done) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "DONE", "GPU service already done");
  }
  if (!ac.chocked) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "NO_CHOCKS", "Chocks & cones before the GPU");
  }
  const _bind$2 = s.gpu_with;
  if (_bind$2 === undefined) {
  } else {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "GPU_BUSY", "GPU cart is on another aircraft");
  }
  ac.gpu_on = true;
  ac.gpu_done = true;
  s.gpu_with = ac.id;
  ac.busy_until = s.t + 2;
  _M0FP48pilotlog12ramprush__mb3src5model3log(s, "gpu", `GPU connected to ${ac.callsign}`, id, undefined, undefined);
  return _M0FP48pilotlog12ramprush__mb3src5model3res(true, "OK", "GPU connected");
}
function _M0FP48pilotlog12ramprush__mb3src5model9readiness(ac) {
  const missing = new _M0TPB5ArrayGsE([], 0);
  if (_M0IP016_24default__implPB2Eq10not__equalGRP48pilotlog12ramprush__mb3src5model5PhaseE(ac.phase, 2)) {
    _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(missing, "parked");
  }
  if (!ac.chocked) {
    _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(missing, "chocks");
  }
  if (!ac.fueled) {
    _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(missing, "fuel");
  }
  if (ac.needs_gpu && !ac.gpu_done) {
    _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(missing, "gpu");
  }
  return missing;
}
function _M0FP48pilotlog12ramprush__mb3src5model4join(xs, sep) {
  let out = "";
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < xs.len) {
      if (i > 0) {
        out = `${out}${sep}`;
      }
      const _tmp$2 = out;
      if (i < 0 || i >= xs.len) {
        $panic();
      }
      out = `${_tmp$2}${xs.buf[i]}`;
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return out;
}
function _M0FP48pilotlog12ramprush__mb3src5model16start__departure(s, ac) {
  ac.phase = 4;
  ac.busy_until = s.t + 3;
  ac.chocked = false;
  ac.towed = ac.needs_tow;
  const _bind = ac.ty;
  if (_bind < 0 || _bind >= _M0FP48pilotlog12ramprush__mb3src5model5types.len) {
    $panic();
  }
  const tt = _M0FP48pilotlog12ramprush__mb3src5model5types.buf[_bind];
  if (!ac.late && s.t <= ac.slot_at) {
    const remain0 = ac.slot_at - s.t;
    const remain = remain0 > 0 ? remain0 : 0;
    const base = (tt.points + 0) * (ac.quick ? 1.5 : 1) + remain * 2;
    const pts = _M0MPC16double6Double7to__int(_M0FP48pilotlog12ramprush__mb3src5model9js__round(base * _M0FP48pilotlog12ramprush__mb3src5model17combo__multiplier(s.combo)));
    s.score = s.score + pts | 0;
    s.combo = s.combo + 1 | 0;
    if (s.combo > s.best_combo) {
      s.best_combo = s.combo;
    }
    s.stats.on_time = s.stats.on_time + 1 | 0;
    if (ac.clean) {
      s.stats.clean_turns = s.stats.clean_turns + 1 | 0;
    }
    ac.outcome = _M0FP48pilotlog12ramprush__mb3src5model16start__departureN6constrS967;
    ac.points = pts;
    const _tmp = ac.callsign;
    const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
    const _p = " off the blocks ON TIME +";
    _string_builder.val = `${_string_builder.val}${_p}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, pts);
    const _tmp$2 = _string_builder.val;
    let _tmp$3;
    if (s.combo > 1) {
      const _string_builder$2 = _M0MPB13StringBuilder21StringBuilder_2einner(8);
      const _p$2 = " · COMBO ×";
      _string_builder$2.val = `${_string_builder$2.val}${_p$2}`;
      _M0MPB13StringBuilder13write__objectGiE(_string_builder$2, s.combo);
      _tmp$3 = _string_builder$2.val;
    } else {
      _tmp$3 = "";
    }
    _M0FP48pilotlog12ramprush__mb3src5model3log(s, "depart", `${_tmp}${_tmp$2}${_tmp$3}`, ac.id, undefined, pts);
  } else {
    const _p = tt.points;
    const pts = _p / 4 | 0;
    s.score = s.score + pts | 0;
    s.stats.late = s.stats.late + 1 | 0;
    ac.outcome = _M0FP48pilotlog12ramprush__mb3src5model16start__departureN6constrS968;
    ac.points = pts;
    const _tmp = ac.callsign;
    const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
    const _p$2 = " departed LATE +";
    _string_builder.val = `${_string_builder.val}${_p$2}`;
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, pts);
    _M0FP48pilotlog12ramprush__mb3src5model3log(s, "depart", `${_tmp}${_string_builder.val}`, ac.id, undefined, pts);
  }
  s.stats.served = s.stats.served + 1 | 0;
}
function _M0FP48pilotlog12ramprush__mb3src5model7release(s, id) {
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model9check__ac(s, id);
  let ac;
  if (_bind.$tag === 0) {
    const _Err = _bind;
    const _r = _Err._0;
    return _r;
  } else {
    const _Ok = _bind;
    ac = _Ok._0;
  }
  if (_M0IP016_24default__implPB2Eq10not__equalGRP48pilotlog12ramprush__mb3src5model5PhaseE(ac.phase, 2)) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "NOT_PARKED", `${ac.callsign} isn't parked yet`);
  }
  const missing = _M0FP48pilotlog12ramprush__mb3src5model9readiness(ac);
  const _p = missing.len;
  const _p$2 = ac.gpu_on ? 1 : 0;
  const outcome = _p > 0 ? 0 : _p$2 === 1 ? 1 : 2;
  if (outcome === 0) {
    return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "NOT_READY", `${ac.callsign} not ready: ${_M0FP48pilotlog12ramprush__mb3src5model4join(missing, ", ")}`);
  }
  if (outcome === 1) {
    s.score = s.score + -300 | 0;
    s.combo = 0;
    ac.clean = false;
    s.major_incident = _M0FP48pilotlog12ramprush__mb3src5model7releaseN6constrS981;
    _M0FP48pilotlog12ramprush__mb3src5model3log(s, "major", `MAJOR INCIDENT — ${ac.callsign} released with the GPU still connected (cable drive-off).`, id, undefined, undefined);
    _M0FP48pilotlog12ramprush__mb3src5model10end__shift(s, "major");
    return _M0FP48pilotlog12ramprush__mb3src5model7releaseN6recordS982;
  }
  if (ac.needs_tow) {
    const _bind$2 = s.tug.busy_with;
    if (_bind$2 === undefined) {
    } else {
      return _M0FP48pilotlog12ramprush__mb3src5model3res(false, "TUG_BUSY", "Tug is busy");
    }
    s.tug.busy_with = ac.id;
    s.tug.until = s.t + 4;
    ac.phase = 3;
    ac.busy_until = s.t + 4;
    _M0FP48pilotlog12ramprush__mb3src5model3log(s, "tow", `Tug pushing back ${ac.callsign}`, id, undefined, undefined);
    return _M0FP48pilotlog12ramprush__mb3src5model3res(true, "OK", `Pushback for ${ac.callsign}`);
  }
  _M0FP48pilotlog12ramprush__mb3src5model16start__departure(s, ac);
  return _M0FP48pilotlog12ramprush__mb3src5model3res(true, "OK", `${ac.callsign} released`);
}
function _M0FP48pilotlog12ramprush__mb3src5model4step(s, dt) {
  if (s.done) {
    return undefined;
  }
  let left = dt > 0 ? dt : 0;
  while (true) {
    if (left > 1e-09 && !s.done) {
      const h = left < 0.1 ? left : 0.1;
      left = left - h;
      s.t = s.t + h;
      let _bind_buf = [_M0FP48pilotlog12ramprush__mb3src5model5avgas, _M0FP48pilotlog12ramprush__mb3src5model4jeta];
      let _bind_len = 2;
      const _bind = _bind_len;
      const _bind$2 = _bind_buf;
      let _tmp = 0;
      while (true) {
        const _ = _tmp;
        if (_ < _bind) {
          const grade = _bind$2[_];
          const tr = grade === _M0FP48pilotlog12ramprush__mb3src5model5avgas ? s.avgas_truck : s.jet_truck;
          const _bind$3 = tr.busy_with;
          if (_bind$3 === undefined) {
          } else {
            const _Some = _bind$3;
            const _bid = _Some;
            if (s.t >= tr.until - 1e-09) {
              tr.busy_with = undefined;
              const _bind$4 = _M0FP48pilotlog12ramprush__mb3src5model16aircraft__by__id(s, _bid);
              if (_bind$4 === undefined) {
              } else {
                const _Some$2 = _bind$4;
                const _ac = _Some$2;
                if (!_ac.gone) {
                  _ac.fueling = false;
                  _ac.fueled = true;
                  _M0FP48pilotlog12ramprush__mb3src5model3log(s, "fuel", `${_ac.callsign} fueled (${grade})`, _ac.id, undefined, undefined);
                }
              }
            }
          }
          _tmp = _ + 1 | 0;
          continue;
        } else {
          break;
        }
      }
      let _tmp$2 = 0;
      while (true) {
        const i = _tmp$2;
        if (i < s.aircraft.len) {
          _L: {
            const _bind$3 = s.aircraft;
            if (i < 0 || i >= _bind$3.len) {
              $panic();
            }
            const ac = _bind$3.buf[i];
            if (ac.gone) {
              break _L;
            }
            if (_M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(ac.phase, 1) && s.t >= ac.busy_until - 1e-09) {
              ac.phase = 2;
              _M0FP48pilotlog12ramprush__mb3src5model3log(s, "park", `${ac.callsign} on ${_M0MPC16option6Option10unwrap__orGsE(ac.spot, "")}`, ac.id, undefined, undefined);
            } else {
              if (_M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(ac.phase, 3) && s.t >= ac.busy_until - 1e-09) {
                s.tug.busy_with = undefined;
                _M0FP48pilotlog12ramprush__mb3src5model16start__departure(s, ac);
              } else {
                if (_M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(ac.phase, 4) && s.t >= ac.busy_until - 1e-09) {
                  ac.gone = true;
                  ac.spot = undefined;
                }
              }
            }
            if (!ac.gone && (!ac.late && (_M0IP016_24default__implPB2Eq10not__equalGRP48pilotlog12ramprush__mb3src5model5PhaseE(ac.phase, 4) && s.t > ac.slot_at))) {
              ac.late = true;
              ac.clean = false;
              s.stats.missed_slots = s.stats.missed_slots + 1 | 0;
              s.combo = 0;
              s.score = s.score + -60 | 0;
              _M0FP48pilotlog12ramprush__mb3src5model3log(s, "missed", `${ac.callsign} MISSED SLOT`, ac.id, undefined, undefined);
            }
            break _L;
          }
          _tmp$2 = i + 1 | 0;
          continue;
        } else {
          break;
        }
      }
      let _tmp$3 = 0;
      while (true) {
        const i = _tmp$3;
        if (i < s.aircraft.len) {
          const _bind$3 = s.aircraft;
          if (i < 0 || i >= _bind$3.len) {
            $panic();
          }
          const ac = _bind$3.buf[i];
          if (!ac.gone && (_M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(ac.phase, 0) && s.t > ac.slot_at + 15)) {
            ac.gone = true;
            ac.outcome = _M0FP48pilotlog12ramprush__mb3src5model4stepN6constrS993;
            s.stats.diverted = s.stats.diverted + 1 | 0;
            _M0FP48pilotlog12ramprush__mb3src5model3log(s, "divert", `${ac.callsign} diverted to another FBO`, ac.id, undefined, undefined);
          }
          _tmp$3 = i + 1 | 0;
          continue;
        } else {
          break;
        }
      }
      if (s.t >= s.next_spawn_at && s.t < s.duration - 8) {
        if (_M0FP48pilotlog12ramprush__mb3src5model16queued__aircraft(s).len < 4) {
          _M0FP48pilotlog12ramprush__mb3src5model15spawn__aircraft(s, -1, -1, -1);
        }
        const w = _M0FP48pilotlog12ramprush__mb3src5model8wave__at(s.t, s.duration);
        s.next_spawn_at = s.t + (w.gap_lo + (w.gap_hi - w.gap_lo) * _M0FP48pilotlog12ramprush__mb3src5model12next__random(s));
      }
      if (s.t >= s.duration - 1e-06) {
        s.t = s.duration;
        _M0FP48pilotlog12ramprush__mb3src5model10end__shift(s, "time");
      }
      continue;
    } else {
      return;
    }
  }
}
function _M0FP48pilotlog12ramprush__mb3src5model7summary(s) {
  const _tmp = s.score;
  const _tmp$2 = s.strikes;
  const _bind = s.major_incident;
  const r = _M0FP48pilotlog12ramprush__mb3src5model9rank__for(_tmp, _tmp$2, !(_bind === undefined));
  const _p = _M0FP48pilotlog12ramprush__mb3src5model16active__aircraft(s);
  const _p$2 = new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model8AircraftE([], 0);
  const _p$3 = _p.len;
  const _p$4 = _p.buf;
  let _tmp$3;
  let _tmp$4 = 0;
  while (true) {
    const _p$5 = _tmp$4;
    if (_p$5 < _p$3) {
      const _p$6 = _p$4[_p$5];
      if (_M0IP016_24default__implPB2Eq10not__equalGRP48pilotlog12ramprush__mb3src5model5PhaseE(_p$6.phase, 4)) {
        _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(_p$2, _p$6);
      }
      _tmp$4 = _p$5 + 1 | 0;
      continue;
    } else {
      _tmp$3 = _p$2;
      break;
    }
  }
  const on_ramp = _tmp$3.len;
  const _tmp$5 = s.score;
  if (r < 0 || r >= _M0FP48pilotlog12ramprush__mb3src5model12rank__labels.len) {
    $panic();
  }
  const _tmp$6 = _M0FP48pilotlog12ramprush__mb3src5model12rank__labels.buf[r];
  if (r < 0 || r >= _M0FP48pilotlog12ramprush__mb3src5model10rank__keys.len) {
    $panic();
  }
  const _tmp$7 = _M0FP48pilotlog12ramprush__mb3src5model10rank__keys.buf[r];
  const _tmp$8 = s.end_reason;
  const _tmp$9 = _M0MPC16double6Double7to__int(_M0FP48pilotlog12ramprush__mb3src5model9js__round(s.t));
  const _tmp$10 = s.stats.on_time;
  const _tmp$11 = s.stats.late;
  const _tmp$12 = s.stats.missed_slots;
  const _tmp$13 = s.stats.diverted;
  const _tmp$14 = s.stats.served;
  const _tmp$15 = s.stats.clean_turns;
  const _tmp$16 = s.stats.arrived;
  const _tmp$17 = s.strikes;
  const _tmp$18 = s.stats.misfuel_stops;
  const _tmp$19 = s.stats.clearance_stops;
  const _tmp$20 = s.stats.wrong_spot;
  const _tmp$21 = s.stats.catches;
  const _tmp$22 = s.best_combo;
  const _tmp$23 = s.major_incident;
  let _tmp$24;
  if (s.strikes === 0) {
    const _bind$2 = s.major_incident;
    _tmp$24 = _bind$2 === undefined;
  } else {
    _tmp$24 = false;
  }
  return new _M0TP48pilotlog12ramprush__mb3src5model7Summary(_tmp$5, _tmp$6, _tmp$7, _tmp$8, _tmp$9, _tmp$10, _tmp$11, _tmp$12, _tmp$13, _tmp$14, _tmp$15, _tmp$16, on_ramp, _tmp$17, _tmp$18, _tmp$19, _tmp$20, _tmp$21, _tmp$22, _tmp$23, _tmp$24);
}
function _M0FP48pilotlog12ramprush__mb3src5model10next__step(ac) {
  if (ac.gone) {
    return "";
  }
  if (_M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(ac.phase, 0)) {
    return "marshal";
  }
  if (_M0IP016_24default__implPB2Eq10not__equalGRP48pilotlog12ramprush__mb3src5model5PhaseE(ac.phase, 2)) {
    return "wait";
  }
  if (!ac.chocked) {
    return "chock";
  }
  if (!ac.fueled && !ac.fueling) {
    return "fuel";
  }
  if (ac.needs_gpu && !ac.gpu_done) {
    return "gpu";
  }
  if (ac.fueling) {
    return "wait";
  }
  if (ac.gpu_on) {
    return "gpuOff";
  }
  return "release";
}
function _M0FP48pilotlog12ramprush__mb3src5model8by__slot(list) {
  const out = new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model8AircraftE([], 0);
  const _bind = list.len;
  const _bind$2 = list.buf;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind) {
      const a = _bind$2[_];
      let i = out.len;
      while (true) {
        let _tmp$2;
        if (i > 0) {
          const _bind$3 = i - 1 | 0;
          if (_bind$3 < 0 || _bind$3 >= out.len) {
            $panic();
          }
          _tmp$2 = out.buf[_bind$3].slot_at > a.slot_at;
        } else {
          _tmp$2 = false;
        }
        if (_tmp$2) {
          i = i - 1 | 0;
          continue;
        } else {
          break;
        }
      }
      _M0MPC15array5Array6insertGRP48pilotlog12ramprush__mb3src5model8AircraftE(out, i, a);
      _tmp = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return out;
}
function _M0FP48pilotlog12ramprush__mb3src5model8opt__int(x) {
  if (x === undefined) {
    return _M0DTPC14json4Json4Null__;
  } else {
    const _Some = x;
    const _v = _Some;
    return _M0IPC13int3IntPC14json6ToJson8to__json(_v);
  }
}
function _M0FP48pilotlog12ramprush__mb3src5model8opt__str(x) {
  if (x === undefined) {
    return _M0DTPC14json4Json4Null__;
  } else {
    const _Some = x;
    const _v = _Some;
    return new _M0DTPC14json4Json6String(_v);
  }
}
function _M0MP48pilotlog12ramprush__mb3src5model9ActResult4json(self) {
  const _tmp = { _0: "ok", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.ok) };
  const _p = self.code;
  const _tmp$2 = { _0: "code", _1: new _M0DTPC14json4Json6String(_p) };
  const _p$2 = self.msg;
  const _bind = [_tmp, _tmp$2, { _0: "msg", _1: new _M0DTPC14json4Json6String(_p$2) }];
  const m = _M0MPB3Map3MapGsRPC14json4JsonE(new _M0TPB9ArrayViewGUsRPC14json4JsonEE(_bind, 0, 3), undefined);
  if (self.strike) {
    _M0MPB3Map3setGsRPC14json4JsonE(m, "strike", _M0DTPC14json4Json4True__);
  }
  if (self.code === "OK" && _M0MPC16string6String11has__prefix(self.msg, _M0MP48pilotlog12ramprush__mb3src5model9ActResult4jsonN6recordS1046)) {
    _M0MPB3Map3setGsRPC14json4JsonE(m, "caught", _M0IPC14bool4BoolPC14json6ToJson8to__json(self.caught));
  }
  return new _M0DTPC14json4Json6Object(m);
}
function _M0MP48pilotlog12ramprush__mb3src5model8Aircraft4json(self) {
  const _tmp = { _0: "id", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.id) };
  const _p = self.callsign;
  const _tmp$2 = { _0: "callsign", _1: new _M0DTPC14json4Json6String(_p) };
  const _bind = self.ty;
  if (_bind < 0 || _bind >= _M0FP48pilotlog12ramprush__mb3src5model5types.len) {
    $panic();
  }
  const _p$2 = _M0FP48pilotlog12ramprush__mb3src5model5types.buf[_bind].key;
  const _tmp$3 = { _0: "type", _1: new _M0DTPC14json4Json6String(_p$2) };
  const _p$3 = self.ty;
  if (_p$3 < 0 || _p$3 >= _M0FP48pilotlog12ramprush__mb3src5model5types.len) {
    $panic();
  }
  const _p$4 = _M0FP48pilotlog12ramprush__mb3src5model5types.buf[_p$3].label;
  const _tmp$4 = { _0: "label", _1: new _M0DTPC14json4Json6String(_p$4) };
  const _tmp$5 = { _0: "span", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.span) };
  const _tmp$6 = { _0: "len", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.len) };
  const _p$5 = self.fuel;
  const _tmp$7 = { _0: "fuel", _1: new _M0DTPC14json4Json6String(_p$5) };
  const _p$6 = self.ticket;
  const _tmp$8 = { _0: "ticket", _1: new _M0DTPC14json4Json6String(_p$6) };
  const _tmp$9 = { _0: "needsGpu", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.needs_gpu) };
  const _tmp$10 = { _0: "needsTow", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.needs_tow) };
  const _tmp$11 = { _0: "quick", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.quick) };
  const _tmp$12 = { _0: "arrivedAt", _1: _M0IPC16double6DoublePC14json6ToJson8to__json(self.arrived_at) };
  const _tmp$13 = { _0: "slotAt", _1: _M0IPC16double6DoublePC14json6ToJson8to__json(self.slot_at) };
  const _tmp$14 = { _0: "slotSecs", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.slot_secs) };
  const _p$7 = _M0MP48pilotlog12ramprush__mb3src5model5Phase4name(self.phase);
  const _tmp$15 = { _0: "phase", _1: new _M0DTPC14json4Json6String(_p$7) };
  const _tmp$16 = { _0: "spot", _1: _M0FP48pilotlog12ramprush__mb3src5model8opt__str(self.spot) };
  const _tmp$17 = { _0: "busyUntil", _1: _M0IPC16double6DoublePC14json6ToJson8to__json(self.busy_until) };
  const _tmp$18 = { _0: "chocked", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.chocked) };
  const _tmp$19 = { _0: "fueled", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.fueled) };
  const _tmp$20 = { _0: "fueling", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.fueling) };
  const _p$8 = self.gpu_on ? "on" : "none";
  const _bind$2 = [_tmp, _tmp$2, _tmp$3, _tmp$4, _tmp$5, _tmp$6, _tmp$7, _tmp$8, _tmp$9, _tmp$10, _tmp$11, _tmp$12, _tmp$13, _tmp$14, _tmp$15, _tmp$16, _tmp$17, _tmp$18, _tmp$19, _tmp$20, { _0: "gpu", _1: new _M0DTPC14json4Json6String(_p$8) }, { _0: "gpuDone", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.gpu_done) }, { _0: "towed", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.towed) }, { _0: "late", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.late) }, { _0: "clean", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.clean) }, { _0: "gone", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.gone) }, { _0: "outcome", _1: _M0FP48pilotlog12ramprush__mb3src5model8opt__str(self.outcome) }];
  const m = _M0MPB3Map3MapGsRPC14json4JsonE(new _M0TPB9ArrayViewGUsRPC14json4JsonEE(_bind$2, 0, 27), undefined);
  const _bind$3 = self.points;
  if (_bind$3 === undefined) {
  } else {
    const _Some = _bind$3;
    const _p$9 = _Some;
    _M0MPB3Map3setGsRPC14json4JsonE(m, "points", _M0IPC13int3IntPC14json6ToJson8to__json(_p$9));
  }
  return new _M0DTPC14json4Json6Object(m);
}
function _M0FP48pilotlog12ramprush__mb3src5model11truck__json(t) {
  const _bind = [{ _0: "busyWith", _1: _M0FP48pilotlog12ramprush__mb3src5model8opt__int(t.busy_with) }, { _0: "until", _1: _M0IPC16double6DoublePC14json6ToJson8to__json(t.until) }];
  const _p = _M0MPB3Map3MapGsRPC14json4JsonE(new _M0TPB9ArrayViewGUsRPC14json4JsonEE(_bind, 0, 2), undefined);
  return new _M0DTPC14json4Json6Object(_p);
}
function _M0MP48pilotlog12ramprush__mb3src5model5Event4json(self) {
  const _tmp = { _0: "t", _1: _M0IPC16double6DoublePC14json6ToJson8to__json(self.t) };
  const _p = self.kind;
  const _tmp$2 = { _0: "kind", _1: new _M0DTPC14json4Json6String(_p) };
  const _p$2 = self.msg;
  const _bind = [_tmp, _tmp$2, { _0: "msg", _1: new _M0DTPC14json4Json6String(_p$2) }];
  const m = _M0MPB3Map3MapGsRPC14json4JsonE(new _M0TPB9ArrayViewGUsRPC14json4JsonEE(_bind, 0, 3), undefined);
  const _bind$2 = self.code;
  if (_bind$2 === undefined) {
  } else {
    const _Some = _bind$2;
    const _c = _Some;
    _M0MPB3Map3setGsRPC14json4JsonE(m, "code", new _M0DTPC14json4Json6String(_c));
  }
  const _p$3 = self.kind;
  const _p$4 = "end";
  if (!(_p$3 === _p$4)) {
    _M0MPB3Map3setGsRPC14json4JsonE(m, "id", _M0FP48pilotlog12ramprush__mb3src5model8opt__int(self.id));
  }
  const _bind$3 = self.pts;
  if (_bind$3 === undefined) {
  } else {
    const _Some = _bind$3;
    const _p$5 = _Some;
    _M0MPB3Map3setGsRPC14json4JsonE(m, "pts", _M0IPC13int3IntPC14json6ToJson8to__json(_p$5));
  }
  return new _M0DTPC14json4Json6Object(m);
}
function _M0MP48pilotlog12ramprush__mb3src5model5State4json(self) {
  const st = self.stats;
  const _tmp = { _0: "seed", _1: _M0IPC16double6DoublePC14json6ToJson8to__json($f64_convert_i32_u(self.seed)) };
  const _tmp$2 = { _0: "rng", _1: _M0IPC16double6DoublePC14json6ToJson8to__json($f64_convert_i32_u(self.rng)) };
  const _tmp$3 = { _0: "t", _1: _M0IPC16double6DoublePC14json6ToJson8to__json(self.t) };
  const _tmp$4 = { _0: "duration", _1: _M0IPC16double6DoublePC14json6ToJson8to__json(self.duration) };
  const _tmp$5 = { _0: "nextId", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.next_id) };
  const _tmp$6 = { _0: "nextSpawnAt", _1: _M0IPC16double6DoublePC14json6ToJson8to__json(self.next_spawn_at) };
  const _tmp$7 = { _0: "callIdx", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.call_idx) };
  const _p = self.aircraft;
  const _p$2 = _M0MPC15array5Array20unsafe__make__uninitGRP48pilotlog12ramprush__mb3src6render4PoseE(_p.len);
  const _p$3 = _p.len;
  const _p$4 = _p.buf;
  let _tmp$8 = 0;
  while (true) {
    const _p$5 = _tmp$8;
    if (_p$5 < _p$3) {
      const _p$6 = _p$4[_p$5];
      const _p$7 = _M0MP48pilotlog12ramprush__mb3src5model8Aircraft4json(_p$6);
      _p$2.buf[_p$5] = _p$7;
      _tmp$8 = _p$5 + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const _p$5 = _p$2;
  const _tmp$9 = { _0: "aircraft", _1: new _M0DTPC14json4Json5Array(_p$5) };
  const _tmp$10 = { _0: "100LL", _1: _M0FP48pilotlog12ramprush__mb3src5model11truck__json(self.avgas_truck) };
  const _tmp$11 = { _0: "JET-A", _1: _M0FP48pilotlog12ramprush__mb3src5model11truck__json(self.jet_truck) };
  const _bind = [{ _0: "with", _1: _M0FP48pilotlog12ramprush__mb3src5model8opt__int(self.gpu_with) }];
  const _p$6 = _M0MPB3Map3MapGsRPC14json4JsonE(new _M0TPB9ArrayViewGUsRPC14json4JsonEE(_bind, 0, 1), undefined);
  const _bind$2 = [_tmp$10, _tmp$11, { _0: "gpu", _1: new _M0DTPC14json4Json6Object(_p$6) }, { _0: "tug", _1: _M0FP48pilotlog12ramprush__mb3src5model11truck__json(self.tug) }];
  const _p$7 = _M0MPB3Map3MapGsRPC14json4JsonE(new _M0TPB9ArrayViewGUsRPC14json4JsonEE(_bind$2, 0, 4), undefined);
  const _tmp$12 = { _0: "equipment", _1: new _M0DTPC14json4Json6Object(_p$7) };
  const _tmp$13 = { _0: "score", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.score) };
  const _tmp$14 = { _0: "combo", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.combo) };
  const _tmp$15 = { _0: "bestCombo", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.best_combo) };
  const _tmp$16 = { _0: "strikes", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.strikes) };
  const _tmp$17 = { _0: "done", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.done) };
  const _tmp$18 = { _0: "endReason", _1: _M0FP48pilotlog12ramprush__mb3src5model8opt__str(self.end_reason) };
  const _tmp$19 = { _0: "majorIncident", _1: _M0FP48pilotlog12ramprush__mb3src5model8opt__str(self.major_incident) };
  const _bind$3 = [{ _0: "arrived", _1: _M0IPC13int3IntPC14json6ToJson8to__json(st.arrived) }, { _0: "onTime", _1: _M0IPC13int3IntPC14json6ToJson8to__json(st.on_time) }, { _0: "late", _1: _M0IPC13int3IntPC14json6ToJson8to__json(st.late) }, { _0: "missedSlots", _1: _M0IPC13int3IntPC14json6ToJson8to__json(st.missed_slots) }, { _0: "diverted", _1: _M0IPC13int3IntPC14json6ToJson8to__json(st.diverted) }, { _0: "misfuelStops", _1: _M0IPC13int3IntPC14json6ToJson8to__json(st.misfuel_stops) }, { _0: "clearanceStops", _1: _M0IPC13int3IntPC14json6ToJson8to__json(st.clearance_stops) }, { _0: "wrongSpot", _1: _M0IPC13int3IntPC14json6ToJson8to__json(st.wrong_spot) }, { _0: "catches", _1: _M0IPC13int3IntPC14json6ToJson8to__json(st.catches) }, { _0: "served", _1: _M0IPC13int3IntPC14json6ToJson8to__json(st.served) }, { _0: "cleanTurns", _1: _M0IPC13int3IntPC14json6ToJson8to__json(st.clean_turns) }];
  const _p$8 = _M0MPB3Map3MapGsRPC14json4JsonE(new _M0TPB9ArrayViewGUsRPC14json4JsonEE(_bind$3, 0, 11), undefined);
  const _tmp$20 = { _0: "stats", _1: new _M0DTPC14json4Json6Object(_p$8) };
  const _p$9 = self.events;
  const _p$10 = _M0MPC15array5Array20unsafe__make__uninitGRP48pilotlog12ramprush__mb3src6render4PoseE(_p$9.len);
  const _p$11 = _p$9.len;
  const _p$12 = _p$9.buf;
  let _tmp$21 = 0;
  while (true) {
    const _p$13 = _tmp$21;
    if (_p$13 < _p$11) {
      const _p$14 = _p$12[_p$13];
      const _p$15 = _M0MP48pilotlog12ramprush__mb3src5model5Event4json(_p$14);
      _p$10.buf[_p$13] = _p$15;
      _tmp$21 = _p$13 + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const _p$13 = _p$10;
  const _bind$4 = [_tmp, _tmp$2, _tmp$3, _tmp$4, _tmp$5, _tmp$6, _tmp$7, _tmp$9, _tmp$12, _tmp$13, _tmp$14, _tmp$15, _tmp$16, _tmp$17, _tmp$18, _tmp$19, _tmp$20, { _0: "events", _1: new _M0DTPC14json4Json5Array(_p$13) }];
  const _p$14 = _M0MPB3Map3MapGsRPC14json4JsonE(new _M0TPB9ArrayViewGUsRPC14json4JsonEE(_bind$4, 0, 18), undefined);
  return new _M0DTPC14json4Json6Object(_p$14);
}
function _M0MP48pilotlog12ramprush__mb3src5model7Summary4json(self) {
  const _tmp = { _0: "score", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.score) };
  const _p = self.rank;
  const _tmp$2 = { _0: "rank", _1: new _M0DTPC14json4Json6String(_p) };
  const _p$2 = self.rank_key;
  const _bind = [_tmp, _tmp$2, { _0: "rankKey", _1: new _M0DTPC14json4Json6String(_p$2) }, { _0: "endReason", _1: _M0FP48pilotlog12ramprush__mb3src5model8opt__str(self.end_reason) }, { _0: "seconds", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.seconds) }, { _0: "onTime", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.on_time) }, { _0: "late", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.late) }, { _0: "missedSlots", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.missed_slots) }, { _0: "diverted", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.diverted) }, { _0: "served", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.served) }, { _0: "cleanTurns", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.clean_turns) }, { _0: "arrived", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.arrived) }, { _0: "leftOnRamp", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.left_on_ramp) }, { _0: "strikes", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.strikes) }, { _0: "misfuelStops", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.misfuel_stops) }, { _0: "clearanceStops", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.clearance_stops) }, { _0: "wrongSpot", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.wrong_spot) }, { _0: "catches", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.catches) }, { _0: "bestCombo", _1: _M0IPC13int3IntPC14json6ToJson8to__json(self.best_combo) }, { _0: "majorIncident", _1: _M0FP48pilotlog12ramprush__mb3src5model8opt__str(self.major_incident) }, { _0: "safetyClean", _1: _M0IPC14bool4BoolPC14json6ToJson8to__json(self.safety_clean) }];
  const _p$3 = _M0MPB3Map3MapGsRPC14json4JsonE(new _M0TPB9ArrayViewGUsRPC14json4JsonEE(_bind, 0, 21), undefined);
  return new _M0DTPC14json4Json6Object(_p$3);
}
function _M0FP48pilotlog12ramprush__mb3src5model10best__spot(s, ac) {
  const ok = _M0FP48pilotlog12ramprush__mb3src5model17compatible__spots(s, ac);
  const _bind = ok.len;
  const _bind$2 = ok.buf;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind) {
      const id = _bind$2[_];
      if (_M0MPC16string6String11has__prefix(id, _M0FP48pilotlog12ramprush__mb3src5model10best__spotN6recordS1078)) {
        return id;
      }
      _tmp = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const _bind$3 = _M0FP48pilotlog12ramprush__mb3src5model5spots.len;
  const _bind$4 = _M0FP48pilotlog12ramprush__mb3src5model5spots.buf;
  let _tmp$2 = 0;
  while (true) {
    const _ = _tmp$2;
    if (_ < _bind$3) {
      const sp = _bind$4[_];
      if (sp.jet && _M0MPC15array5Array8containsGsE(ok, sp.id)) {
        return sp.id;
      }
      _tmp$2 = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return undefined;
}
function _M0FP48pilotlog12ramprush__mb3src5model16autoplay__action(s) {
  if (s.done) {
    return undefined;
  }
  const list = _M0FP48pilotlog12ramprush__mb3src5model8by__slot(_M0FP48pilotlog12ramprush__mb3src5model16active__aircraft(s));
  const _bind = list.len;
  const _bind$2 = list.buf;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind) {
      const ac = _bind$2[_];
      const st = _M0FP48pilotlog12ramprush__mb3src5model10next__step(ac);
      let r;
      if (st === "marshal") {
        const _bind$3 = _M0FP48pilotlog12ramprush__mb3src5model10best__spot(s, ac);
        if (_bind$3 === undefined) {
          r = undefined;
        } else {
          const _Some = _bind$3;
          const _spot = _Some;
          r = new _M0TP48pilotlog12ramprush__mb3src5model10AutoAction("marshal", ac.id, _M0FP48pilotlog12ramprush__mb3src5model7marshal(s, ac.id, _spot));
        }
      } else {
        r = st === "chock" ? new _M0TP48pilotlog12ramprush__mb3src5model10AutoAction("chock", ac.id, _M0FP48pilotlog12ramprush__mb3src5model5chock(s, ac.id)) : st === "fuel" ? new _M0TP48pilotlog12ramprush__mb3src5model10AutoAction("fuel", ac.id, _M0FP48pilotlog12ramprush__mb3src5model4fuel(s, ac.id, ac.fuel)) : st === "gpu" || st === "gpuOff" ? new _M0TP48pilotlog12ramprush__mb3src5model10AutoAction(st, ac.id, _M0FP48pilotlog12ramprush__mb3src5model3gpu(s, ac.id)) : st === "release" ? new _M0TP48pilotlog12ramprush__mb3src5model10AutoAction("release", ac.id, _M0FP48pilotlog12ramprush__mb3src5model7release(s, ac.id)) : undefined;
      }
      if (r === undefined) {
      } else {
        const _Some = r;
        const _a = _Some;
        if (_a.result.ok) {
          return r;
        }
      }
      _tmp = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return undefined;
}
function _M0FP48pilotlog12ramprush__mb3src6render10spot__rect(id) {
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model12spot__by__id(id);
  if (_bind === undefined) {
    return undefined;
  } else {
    const _Some = _bind;
    const _s = _Some;
    const i = _s.index + 0;
    return _s.jet ? new _M0TP48pilotlog12ramprush__mb3src6render4Rect(30 + i * 160, 160, 152, 160, 30 + i * 160 + 76, 240) : new _M0TP48pilotlog12ramprush__mb3src6render4Rect(30 + i * 112, 366, 104, 118, 30 + i * 112 + 52, 425);
  }
}
function _M0FP48pilotlog12ramprush__mb3src6render10queue__pos(i) {
  return new _M0TP48pilotlog12ramprush__mb3src6render3Pos(110 + (i + 0) * 150, 92);
}
function _M0FP48pilotlog12ramprush__mb3src6render4lerp(a, b, f) {
  const c = f < 1 ? f : 1;
  const c$2 = c > 0 ? c : 0;
  return a + (b - a) * c$2;
}
function _M0FP48pilotlog12ramprush__mb3src6render14aircraft__pose(s, ac) {
  if (_M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(ac.phase, 0)) {
    const q = _M0FP48pilotlog12ramprush__mb3src5model16queued__aircraft(s);
    let idx = 0;
    let _tmp = 0;
    while (true) {
      const i = _tmp;
      if (i < q.len) {
        if (i < 0 || i >= q.len) {
          $panic();
        }
        if (q.buf[i].id === ac.id) {
          idx = i;
        }
        _tmp = i + 1 | 0;
        continue;
      } else {
        break;
      }
    }
    const p = _M0FP48pilotlog12ramprush__mb3src6render10queue__pos(idx);
    return new _M0TP48pilotlog12ramprush__mb3src6render4Pose(p.x, p.y, 1.57079632679489656, 0.55);
  }
  let rcx;
  let rcy;
  _L: {
    _L$2: {
      const _bind = _M0MPC16option6Option3mapGsORP48pilotlog12ramprush__mb3src6render4RectE(ac.spot, _M0FP48pilotlog12ramprush__mb3src6render10spot__rect);
      if (_bind.$tag === 1) {
        const _Some = _bind;
        const _x = _Some._0;
        if (_x === undefined) {
          break _L$2;
        } else {
          const _Some$2 = _x;
          const _r = _Some$2;
          rcx = _r.cx;
          rcy = _r.cy;
          break _L;
        }
      } else {
        break _L$2;
      }
    }
    rcx = 1060;
    rcy = 92;
    break _L;
  }
  const _bind = ac.phase;
  switch (_bind) {
    case 1: {
      const f = 1 - (ac.busy_until - s.t) / _M0FP48pilotlog12ramprush__mb3src5model14time__taxi__in;
      const from = _M0FP48pilotlog12ramprush__mb3src6render10queue__pos(0);
      return f < 0.5 ? new _M0TP48pilotlog12ramprush__mb3src6render4Pose(_M0FP48pilotlog12ramprush__mb3src6render4lerp(from.x, rcx, f * 2), 92, 1.57079632679489656, _M0FP48pilotlog12ramprush__mb3src6render4lerp(0.55, 0.8, f * 2)) : new _M0TP48pilotlog12ramprush__mb3src6render4Pose(rcx, _M0FP48pilotlog12ramprush__mb3src6render4lerp(92, rcy, (f - 0.5) * 2), 3.14159265358979312, _M0FP48pilotlog12ramprush__mb3src6render4lerp(0.8, 1, (f - 0.5) * 2));
    }
    case 3: {
      const f$2 = 1 - (ac.busy_until - s.t) / _M0FP48pilotlog12ramprush__mb3src5model9time__tow;
      return new _M0TP48pilotlog12ramprush__mb3src6render4Pose(rcx, _M0FP48pilotlog12ramprush__mb3src6render4lerp(rcy, rcy - 40, f$2), 3.14159265358979312, 1);
    }
    case 4: {
      const f$3 = 1 - (ac.busy_until - s.t) / _M0FP48pilotlog12ramprush__mb3src5model15time__taxi__out;
      const y0 = ac.towed ? rcy - 40 : rcy;
      return f$3 < 0.4 ? new _M0TP48pilotlog12ramprush__mb3src6render4Pose(rcx, _M0FP48pilotlog12ramprush__mb3src6render4lerp(y0, 92, f$3 / 0.4), 0, _M0FP48pilotlog12ramprush__mb3src6render4lerp(1, 0.8, f$3 / 0.4)) : new _M0TP48pilotlog12ramprush__mb3src6render4Pose(_M0FP48pilotlog12ramprush__mb3src6render4lerp(rcx, 1060, (f$3 - 0.4) / 0.6), 92, 1.57079632679489656, 0.8);
    }
    default: {
      return new _M0TP48pilotlog12ramprush__mb3src6render4Pose(rcx, rcy, 3.14159265358979312, 1);
    }
  }
}
function _M0FP48pilotlog12ramprush__mb3src6render12find__active(s, id) {
  if (id === undefined) {
    return undefined;
  } else {
    const _Some = id;
    const _i = _Some;
    const _bind = s.aircraft;
    const _bind$2 = _bind.len;
    const _bind$3 = _bind.buf;
    let _tmp = 0;
    while (true) {
      const _ = _tmp;
      if (_ < _bind$2) {
        const a = _bind$3[_];
        if (a.id === _i && !a.gone) {
          return a;
        }
        _tmp = _ + 1 | 0;
        continue;
      } else {
        break;
      }
    }
    return undefined;
  }
}
function _M0FP48pilotlog12ramprush__mb3src6render15equipment__with(s, k) {
  switch (k) {
    case 0: {
      return s.avgas_truck.busy_with;
    }
    case 1: {
      return s.jet_truck.busy_with;
    }
    case 2: {
      return s.gpu_with;
    }
    default: {
      return s.tug.busy_with;
    }
  }
}
function _M0FP48pilotlog12ramprush__mb3src6render18equipment__targets(s) {
  const out = new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src6render3PosE([], 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 4) {
      const _bind = _M0FP48pilotlog12ramprush__mb3src6render12find__active(s, _M0FP48pilotlog12ramprush__mb3src6render15equipment__with(s, k));
      if (_bind === undefined) {
        if (k < 0 || k >= _M0FP48pilotlog12ramprush__mb3src6render5homes.len) {
          $panic();
        }
        const _tmp$2 = _M0FP48pilotlog12ramprush__mb3src6render5homes.buf[k].x;
        if (k < 0 || k >= _M0FP48pilotlog12ramprush__mb3src6render5homes.len) {
          $panic();
        }
        _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(out, new _M0TP48pilotlog12ramprush__mb3src6render3Pos(_tmp$2, _M0FP48pilotlog12ramprush__mb3src6render5homes.buf[k].y));
      } else {
        const _Some = _bind;
        const _ac = _Some;
        const p = _M0FP48pilotlog12ramprush__mb3src6render14aircraft__pose(s, _ac);
        const half = (_ac.span + 0) * 2.15 / 2;
        const len = _ac.len + 0;
        if (k === 2) {
          _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(out, new _M0TP48pilotlog12ramprush__mb3src6render3Pos(p.x - 26, p.y + len * 2.15 / 2 - 6));
        } else {
          if (k === 3) {
            _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(out, new _M0TP48pilotlog12ramprush__mb3src6render3Pos(p.x, p.y - len * 2.15 / 2 - 12));
          } else {
            _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(out, new _M0TP48pilotlog12ramprush__mb3src6render3Pos(p.x + half * 0.55, p.y + 30));
          }
        }
      }
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return out;
}
function _M0FP48pilotlog12ramprush__mb3src6render9hit__test(s, x, y) {
  let best = -1;
  let best_d = 1e+300;
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model16active__aircraft(s);
  const _bind$2 = _bind.len;
  const _bind$3 = _bind.buf;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind$2) {
      const ac = _bind$3[_];
      const p = _M0FP48pilotlog12ramprush__mb3src6render14aircraft__pose(s, ac);
      const r0 = (ac.span + 0) * 2.15 * p.scale / 2.2;
      const r = r0 > 26 ? r0 : 26;
      const dx = x - p.x;
      const dy = y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < r && d < best_d) {
        best = ac.id;
        best_d = d;
      }
      _tmp = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  if (best >= 0) {
    return new _M0TP48pilotlog12ramprush__mb3src6render3Hit(1, best, "");
  }
  const _bind$4 = _M0FP48pilotlog12ramprush__mb3src5model5spots.len;
  const _bind$5 = _M0FP48pilotlog12ramprush__mb3src5model5spots.buf;
  let _tmp$2 = 0;
  while (true) {
    const _ = _tmp$2;
    if (_ < _bind$4) {
      const sp = _bind$5[_];
      const _bind$6 = _M0FP48pilotlog12ramprush__mb3src6render10spot__rect(sp.id);
      if (_bind$6 === undefined) {
      } else {
        const _Some = _bind$6;
        const _r = _Some;
        if (x >= _r.x && (x <= _r.x + _r.w && (y >= _r.y && y <= _r.y + _r.h))) {
          return new _M0TP48pilotlog12ramprush__mb3src6render3Hit(2, -1, sp.id);
        }
      }
      _tmp$2 = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return _M0FP48pilotlog12ramprush__mb3src6render9hit__testN6recordS1161;
}
function _M0FP48pilotlog12ramprush__mb3src6render11type__color(key) {
  switch (key) {
    case "single": {
      return "#e6edf7";
    }
    case "twin": {
      return "#c7d2fe";
    }
    case "turboprop": {
      return "#fde68a";
    }
    case "lightjet": {
      return "#f5f5f5";
    }
    default: {
      return "#e2e8f0";
    }
  }
}
function _M0FP48pilotlog12ramprush__mb3src6render11draw__planeGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, ac, p) {
  const _bind = ac.ty;
  if (_bind < 0 || _bind >= _M0FP48pilotlog12ramprush__mb3src5model5types.len) {
    $panic();
  }
  const tt = _M0FP48pilotlog12ramprush__mb3src5model5types.buf[_bind];
  const sc = 2.15 * p.scale;
  const span = (tt.span + 0) * sc;
  const len = (tt.len + 0) * sc;
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4save(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9translate(ctx, p.x, p.y);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6rotate(ctx, p.rot);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "rgba(0,0,0,.35)");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7ellipse(ctx, 6, 8, span / 2, len / 2.4, 0, 0, 6.28318530717958623);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4fill(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, _M0FP48pilotlog12ramprush__mb3src6render11type__color(tt.key));
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11set__stroke(ctx, "#0b0f16");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas16set__line__width(ctx, 1.5);
  let jet;
  if (tt.turbine) {
    const _p = tt.key;
    const _p$2 = "turboprop";
    jet = !(_p === _p$2);
  } else {
    jet = false;
  }
  const wing_y = jet ? -len * 0.02 : -len * 0.18;
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(ctx);
  if (jet) {
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8move__to(ctx, -len * 0.06, wing_y - len * 0.08);
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, -span / 2, wing_y + len * 0.16);
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, -span / 2, wing_y + len * 0.22);
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, 0, wing_y + len * 0.1);
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, span / 2, wing_y + len * 0.22);
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, span / 2, wing_y + len * 0.16);
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, len * 0.06, wing_y - len * 0.08);
  } else {
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4rect(ctx, -span / 2, wing_y - len * 0.06, span, len * 0.13);
  }
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11close__path(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4fill(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6stroke(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(ctx);
  const fw = len * 0.075;
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7ellipse(ctx, 0, 0, fw > 3 ? fw : 3, len / 2, 0, 0, 6.28318530717958623);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4fill(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6stroke(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4rect(ctx, -span * 0.18, len * 0.38, span * 0.36, len * 0.08);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4fill(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6stroke(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#334155");
  if (tt.key === "single") {
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, -len * 0.2, -len / 2 - 2, len * 0.4, 2.5);
  } else {
    if (tt.key === "twin" || tt.key === "turboprop") {
      let _bind_buf = [-1, 1];
      let _bind_len = 2;
      const _bind$2 = _bind_len;
      const _bind$3 = _bind_buf;
      let _tmp = 0;
      while (true) {
        const _ = _tmp;
        if (_ < _bind$2) {
          const sx = _bind$3[_];
          _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, sx * span * 0.22 - 3, wing_y - len * 0.16, 6, len * 0.2);
          _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, sx * span * 0.22 - len * 0.14, wing_y - len * 0.17, len * 0.28, 2);
          _tmp = _ + 1 | 0;
          continue;
        } else {
          break;
        }
      }
    } else {
      let _bind_buf = [-1, 1];
      let _bind_len = 2;
      const _bind$2 = _bind_len;
      const _bind$3 = _bind_buf;
      let _tmp = 0;
      while (true) {
        const _ = _tmp;
        if (_ < _bind$2) {
          const sx = _bind$3[_];
          _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(ctx);
          _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7ellipse(ctx, sx * len * 0.11, len * 0.22, len * 0.045, len * 0.1, 0, 0, 6.28318530717958623);
          _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4fill(ctx);
          _tmp = _ + 1 | 0;
          continue;
        } else {
          break;
        }
      }
    }
  }
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7restore(ctx);
}
function _M0FP48pilotlog12ramprush__mb3src6render11round__rectGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, x, y, rw, rh, r) {
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8move__to(ctx, x + r, y);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7arc__to(ctx, x + rw, y, x + rw, y + rh, r);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7arc__to(ctx, x + rw, y + rh, x, y + rh, r);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7arc__to(ctx, x, y + rh, x, y, r);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7arc__to(ctx, x, y, x + rw, y, r);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11close__path(ctx);
}
function _M0FP48pilotlog12ramprush__mb3src6render4chipGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, ix, iy, label, bg, fg, done) {
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(ctx, "700 9px ui-monospace,Menlo,monospace");
  const tw = _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas13measure__text(ctx, label) + 8;
  _M0FP48pilotlog12ramprush__mb3src6render11round__rectGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, ix.val, iy, tw, 12, 3);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, done ? "#34f5a0" : bg);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4fill(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, done ? "#06281c" : fg);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, label, ix.val + 4, iy + 2);
  ix.val = ix.val + tw + 3;
}
function _M0FP48pilotlog12ramprush__mb3src6render9draw__tagGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, s, ac, p, selected) {
  const remain = ac.slot_at - s.t;
  const _p = p.x - 62;
  const _p$2 = _p < 872 ? _p : 872;
  const x = _p$2 > 4 ? _p$2 : 4;
  const y0 = p.y - (_M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(ac.phase, 0) ? 52 : 82);
  const y = y0 > 40 ? y0 : 40;
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4save(ctx);
  _M0FP48pilotlog12ramprush__mb3src6render11round__rectGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, x, y, 124, 34, 6);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, selected ? "rgba(40,52,8,.95)" : "rgba(3,6,15,.86)");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4fill(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas16set__line__width(ctx, selected ? 2 : 1);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11set__stroke(ctx, selected ? "#d7ff3a" : ac.late ? "#ff4d5e" : "rgba(215,255,58,.35)");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6stroke(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(ctx, "800 11px ui-monospace,Menlo,monospace");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#e6edf7");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas13set__baseline(ctx, "top");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, `${ac.callsign}${ac.quick ? " QT" : ""}`, x + 6, y + 4);
  const secs = _M0MPC16double6Double4ceil(remain);
  let tm;
  if (ac.late) {
    tm = "LATE";
  } else {
    const v = secs > 0 ? _M0MPC16double6Double7to__int(secs) : 0;
    const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
    _M0MPB13StringBuilder13write__objectGiE(_string_builder, v);
    const _p$3 = "s";
    _string_builder.val = `${_string_builder.val}${_p$3}`;
    tm = _string_builder.val;
  }
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, ac.late || remain < 10 ? "#ff4d5e" : remain < 20 ? "#fbbf24" : "#34f5a0");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10set__align(ctx, "right");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, tm, x + 124 - 6, y + 4);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10set__align(ctx, "left");
  const ix = new _M0TPC13ref3RefGdE(x + 6);
  const iy = y + 19;
  const av = ac.fuel === _M0FP48pilotlog12ramprush__mb3src5model5avgas;
  _M0FP48pilotlog12ramprush__mb3src6render4chipGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, ix, iy, av ? "100LL" : "JET-A", av ? "#1d4ed8" : "#05070c", "#fff", ac.fueled);
  if (ac.needs_gpu) {
    _M0FP48pilotlog12ramprush__mb3src6render4chipGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, ix, iy, "GPU", "#3b2a05", "#fbbf24", ac.gpu_done && !ac.gpu_on);
  }
  if (ac.needs_tow) {
    _M0FP48pilotlog12ramprush__mb3src6render4chipGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, ix, iy, "TOW", "#2a0b3b", "#f472d0", ac.towed);
  }
  if (ac.chocked) {
    _M0FP48pilotlog12ramprush__mb3src6render4chipGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, ix, iy, "▲", "#4a1d06", "#fb923c", false);
  }
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7restore(ctx);
}
function _M0FP48pilotlog12ramprush__mb3src6render11draw__truckGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, x, y, kind) {
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4save(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9translate(ctx, x, y);
  if (kind === 2) {
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#facc15");
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, -12, -9, 24, 18);
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#0b0f16");
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(ctx, "900 8px ui-monospace,Menlo,monospace");
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10set__align(ctx, "center");
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas13set__baseline(ctx, "middle");
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, "GPU", 0, 0);
  } else {
    if (kind === 3) {
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#f97316");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, -11, -14, 22, 28);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#0b0f16");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, -7, -8, 14, 8);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(ctx, "900 7px ui-monospace,Menlo,monospace");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10set__align(ctx, "center");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#0b0f16");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, "TUG", 0, 10);
    } else {
      const av = kind === 0;
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, av ? "#1d4ed8" : "#05070c");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11set__stroke(ctx, av ? "#93c5fd" : "#e6edf7");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas16set__line__width(ctx, 1.5);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, -14, -26, 28, 52);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas12stroke__rect(ctx, -14, -26, 28, 52);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#cbd5e1");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, -12, -24, 24, 9);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4save(ctx);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6rotate(ctx, -1.57079632679489656);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#fff");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(ctx, "900 9px ui-monospace,Menlo,monospace");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10set__align(ctx, "center");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas13set__baseline(ctx, "middle");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, av ? "100LL" : "JET-A", -6, 0);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7restore(ctx);
    }
  }
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7restore(ctx);
}
function _M0FP48pilotlog12ramprush__mb3src6render4drawGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, s, selected, eq, flash) {
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4save(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#151a22");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, 0, 0, 1000, 640);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#1b212b");
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < 26) {
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, ((Math.imul(i, 97) | 0) % 1000 | 0) + 0, ((Math.imul(i, 53) | 0) % 640 | 0) + 0, 60, 2);
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#10141b");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, 0, 54, 1000, 76);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11set__stroke(ctx, "#facc15");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas16set__line__width(ctx, 2);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__dash(ctx, 0, 0);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8move__to(ctx, 0, 92);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, 1000, 92);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6stroke(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11set__stroke(ctx, "rgba(250,204,21,.8)");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__dash(ctx, 10, 8);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8move__to(ctx, 0, 54);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, 1000, 54);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8move__to(ctx, 0, 130);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, 1000, 130);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6stroke(ctx);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__dash(ctx, 0, 0);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(ctx, "800 10px ui-monospace,Menlo,monospace");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#facc15");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas13set__baseline(ctx, "middle");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, "◀ TWY A · ENTRY", 8, 66);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10set__align(ctx, "right");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, "TO RUNWAY ▶", 992, 66);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10set__align(ctx, "left");
  const sel = _M0FP48pilotlog12ramprush__mb3src6render12find__active(s, selected);
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model5spots.len;
  const _bind$2 = _M0FP48pilotlog12ramprush__mb3src5model5spots.buf;
  let _tmp$2 = 0;
  while (true) {
    const _ = _tmp$2;
    if (_ < _bind) {
      const sp = _bind$2[_];
      const _p = _M0FP48pilotlog12ramprush__mb3src6render10spot__rect(sp.id);
      let r;
      if (_p === undefined) {
        r = $panic();
      } else {
        const _p$2 = _p;
        r = _p$2;
      }
      let col = "rgba(250,204,21,.75)";
      if (sel === undefined) {
      } else {
        const _Some = sel;
        const _a = _Some;
        if (_M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(_a.phase, 0)) {
          col = _M0FP48pilotlog12ramprush__mb3src5model11spot__check(s, _a, sp.id).ok ? "rgba(52,245,160,.95)" : "rgba(255,77,94,.55)";
        }
      }
      if (flash === undefined) {
      } else {
        const _Some = flash;
        const _fl = _Some;
        if (_fl.spot === sp.id && _fl.until > s.t) {
          col = _fl.bad ? "#ff4d5e" : "#34f5a0";
        }
      }
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11set__stroke(ctx, col);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas16set__line__width(ctx, 2);
      if (sp.jet) {
        _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__dash(ctx, 0, 0);
      } else {
        _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__dash(ctx, 6, 4);
      }
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas12stroke__rect(ctx, r.x, r.y, r.w, r.h);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__dash(ctx, 0, 0);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11set__stroke(ctx, "rgba(250,204,21,.45)");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(ctx);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8move__to(ctx, r.cx, r.y);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, r.cx, r.y + r.h - 18);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8move__to(ctx, r.cx - 14, r.y + r.h - 18);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, r.cx + 14, r.y + r.h - 18);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6stroke(ctx);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, col);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(ctx, "900 12px ui-monospace,Menlo,monospace");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, sp.id, r.x + 6, r.y + r.h - 9);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "rgba(125,138,165,.9)");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(ctx, "700 8px ui-monospace,Menlo,monospace");
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10set__align(ctx, "right");
      const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
      const _p$2 = "≤";
      _string_builder.val = `${_string_builder.val}${_p$2}`;
      _M0MPB13StringBuilder13write__objectGiE(_string_builder, sp.max_span);
      const _p$3 = " FT";
      _string_builder.val = `${_string_builder.val}${_p$3}`;
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, _string_builder.val, r.x + r.w - 5, r.y + r.h - 9);
      _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10set__align(ctx, "left");
      _tmp$2 = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "rgba(125,138,165,.9)");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(ctx, "800 10px ui-monospace,Menlo,monospace");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, "JET ROW · 72 FT CENTRES", 30, 150);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, "GA ROW · 50 FT CENTRES", 30, 356);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#0d1118");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, 840, 130, 150, 120);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11set__stroke(ctx, "rgba(255,77,94,.6)");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__dash(ctx, 4, 4);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas12stroke__rect(ctx, 840, 130, 150, 120);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__dash(ctx, 0, 0);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#ff4d5e");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, "FUEL FARM · NO SMOKING", 846, 142);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#0f1a2e");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(ctx, 0, 590, 820, 50);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#d7ff3a");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(ctx, "900 12px ui-monospace,Menlo,monospace");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, "FBO · LINE OFFICE · CUSTOMER LOUNGE", 16, 614);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11set__stroke(ctx, "rgba(215,255,58,.4)");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas12stroke__rect(ctx, 830, 520, 160, 80);
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "rgba(215,255,58,.7)");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(ctx, "800 9px ui-monospace,Menlo,monospace");
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, "GSE PARKING", 836, 530);
  const list = _M0FP48pilotlog12ramprush__mb3src5model16active__aircraft(s);
  const _p = _M0MPC15array5Array20unsafe__make__uninitGRP48pilotlog12ramprush__mb3src6render4PoseE(list.len);
  const _p$2 = list.len;
  const _p$3 = list.buf;
  let _tmp$3 = 0;
  while (true) {
    const _p$4 = _tmp$3;
    if (_p$4 < _p$2) {
      const _p$5 = _p$3[_p$4];
      const _p$6 = _M0FP48pilotlog12ramprush__mb3src6render14aircraft__pose(s, _p$5);
      _p.buf[_p$4] = _p$6;
      _tmp$3 = _p$4 + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const poses = _p;
  let _tmp$4 = 0;
  while (true) {
    const i = _tmp$4;
    if (i < list.len) {
      if (i < 0 || i >= list.len) {
        $panic();
      }
      const ac = list.buf[i];
      if (i < 0 || i >= poses.len) {
        $panic();
      }
      const p = poses.buf[i];
      _M0FP48pilotlog12ramprush__mb3src6render11draw__planeGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, ac, p);
      if (ac.chocked && _M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(ac.phase, 2)) {
        _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "#fb923c");
        let _bind_buf = [-30, 30];
        let _bind_len = 2;
        const _bind$3 = _bind_len;
        const _bind$4 = _bind_buf;
        let _tmp$5 = 0;
        while (true) {
          const _ = _tmp$5;
          if (_ < _bind$3) {
            const dx = _bind$4[_];
            _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(ctx);
            _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8move__to(ctx, p.x + dx, p.y - 46);
            _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, p.x + dx - 5, p.y - 38);
            _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, p.x + dx + 5, p.y - 38);
            _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11close__path(ctx);
            _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4fill(ctx);
            _tmp$5 = _ + 1 | 0;
            continue;
          } else {
            break;
          }
        }
      }
      _tmp$4 = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  if (0 >= eq.len) {
    $panic();
  }
  const _tmp$5 = eq.buf[0].x;
  if (0 >= eq.len) {
    $panic();
  }
  _M0FP48pilotlog12ramprush__mb3src6render11draw__truckGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, _tmp$5, eq.buf[0].y, 0);
  if (1 >= eq.len) {
    $panic();
  }
  const _tmp$6 = eq.buf[1].x;
  if (1 >= eq.len) {
    $panic();
  }
  _M0FP48pilotlog12ramprush__mb3src6render11draw__truckGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, _tmp$6, eq.buf[1].y, 1);
  if (2 >= eq.len) {
    $panic();
  }
  const _tmp$7 = eq.buf[2].x;
  if (2 >= eq.len) {
    $panic();
  }
  _M0FP48pilotlog12ramprush__mb3src6render11draw__truckGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, _tmp$7, eq.buf[2].y, 2);
  if (3 >= eq.len) {
    $panic();
  }
  const _tmp$8 = eq.buf[3].x;
  if (3 >= eq.len) {
    $panic();
  }
  _M0FP48pilotlog12ramprush__mb3src6render11draw__truckGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, _tmp$8, eq.buf[3].y, 3);
  let _tmp$9 = 0;
  while (true) {
    const k = _tmp$9;
    if (k < 2) {
      const _bind$3 = _M0FP48pilotlog12ramprush__mb3src6render15equipment__with(s, k);
      if (_bind$3 === undefined) {
      } else {
        const _Some = _bind$3;
        const _id = _Some;
        let _tmp$10 = 0;
        while (true) {
          const i = _tmp$10;
          if (i < list.len) {
            if (i < 0 || i >= list.len) {
              $panic();
            }
            if (list.buf[i].id === _id) {
              if (i < 0 || i >= poses.len) {
                $panic();
              }
              const p = poses.buf[i];
              _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11set__stroke(ctx, k === 0 ? "#60a5fa" : "#e6edf7");
              _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas16set__line__width(ctx, 2);
              _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(ctx);
              if (k < 0 || k >= eq.len) {
                $panic();
              }
              const _tmp$11 = eq.buf[k].x;
              if (k < 0 || k >= eq.len) {
                $panic();
              }
              _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8move__to(ctx, _tmp$11, eq.buf[k].y);
              _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas20quadratic__curve__to(ctx, p.x + 10, p.y + 30, p.x + 6, p.y);
              _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6stroke(ctx);
              break;
            }
            _tmp$10 = i + 1 | 0;
            continue;
          } else {
            break;
          }
        }
      }
      _tmp$9 = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const _bind$3 = s.gpu_with;
  if (_bind$3 === undefined) {
  } else {
    const _Some = _bind$3;
    const _id = _Some;
    let _tmp$10 = 0;
    while (true) {
      const i = _tmp$10;
      if (i < list.len) {
        if (i < 0 || i >= list.len) {
          $panic();
        }
        if (list.buf[i].id === _id) {
          if (i < 0 || i >= poses.len) {
            $panic();
          }
          const p = poses.buf[i];
          _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11set__stroke(ctx, "#facc15");
          _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas16set__line__width(ctx, 2);
          _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(ctx);
          if (2 >= eq.len) {
            $panic();
          }
          const _tmp$11 = eq.buf[2].x;
          if (2 >= eq.len) {
            $panic();
          }
          _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8move__to(ctx, _tmp$11, eq.buf[2].y);
          _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(ctx, p.x - 6, p.y + 10);
          _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6stroke(ctx);
          break;
        }
        _tmp$10 = i + 1 | 0;
        continue;
      } else {
        break;
      }
    }
  }
  let _tmp$10 = 0;
  while (true) {
    const i = _tmp$10;
    if (i < list.len) {
      _L: {
        if (i < 0 || i >= list.len) {
          $panic();
        }
        const ac = list.buf[i];
        if (_M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(ac.phase, 4)) {
          break _L;
        }
        let is_sel;
        if (selected === undefined) {
          is_sel = false;
        } else {
          const _Some = selected;
          const _id = _Some;
          is_sel = _id === ac.id;
        }
        if (i < 0 || i >= poses.len) {
          $panic();
        }
        _M0FP48pilotlog12ramprush__mb3src6render9draw__tagGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, s, ac, poses.buf[i], is_sel);
        break _L;
      }
      _tmp$10 = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  if (list.len === 0 && !s.done) {
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(ctx, "rgba(125,138,165,.8)");
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(ctx, "700 13px ui-monospace,Menlo,monospace");
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10set__align(ctx, "center");
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(ctx, s.t > 0 ? "Ramp clear — traffic inbound…" : "Press Start shift", 500, 520);
    _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10set__align(ctx, "left");
  }
  _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7restore(ctx);
}
function _M0FP48pilotlog12ramprush__mb3src3web5toast(kind, msg) {
  _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(_M0FP48pilotlog12ramprush__mb3src3web1g.toasts, `${kind}|${msg}`);
}
function _M0FP48pilotlog12ramprush__mb3src3web12selected__ac() {
  const _bind = _M0FP48pilotlog12ramprush__mb3src3web1g.selected;
  if (_bind === undefined) {
    return undefined;
  } else {
    const _Some = _bind;
    const _id = _Some;
    const _bind$2 = _M0FP48pilotlog12ramprush__mb3src5model16aircraft__by__id(_M0FP48pilotlog12ramprush__mb3src3web1g.s, _id);
    if (_bind$2 === undefined) {
      return undefined;
    } else {
      const _Some$2 = _bind$2;
      const _a = _Some$2;
      return !_a.gone && _M0IP016_24default__implPB2Eq10not__equalGRP48pilotlog12ramprush__mb3src5model5PhaseE(_a.phase, 4) ? _a : undefined;
    }
  }
}
function _M0FP48pilotlog12ramprush__mb3src3web8feedback(r, ac) {
  if (r.code === "MAJOR") {
    _M0FP48pilotlog12ramprush__mb3src3web5toast("bad", r.msg);
    return;
  } else {
    if (r.strike) {
      _M0FP48pilotlog12ramprush__mb3src3web5toast("bad", r.msg);
      if (ac === undefined) {
        return;
      } else {
        const _Some = ac;
        const _a = _Some;
        const _bind = _a.spot;
        if (_bind === undefined) {
          return;
        } else {
          const _Some$2 = _bind;
          const _sp = _Some$2;
          _M0FP48pilotlog12ramprush__mb3src3web1g.flash = new _M0TP48pilotlog12ramprush__mb3src6render5Flash(_sp, _M0FP48pilotlog12ramprush__mb3src3web1g.s.t + 1.5, true);
          return;
        }
      }
    } else {
      if (!r.ok) {
        _M0FP48pilotlog12ramprush__mb3src3web5toast(r.code === "WONT_FIT" ? "bad" : "", r.msg);
        return;
      } else {
        if (r.caught) {
          _M0FP48pilotlog12ramprush__mb3src3web5toast("good", "MISFUEL CATCH · ticket was wrong — fueled to the placard +75");
          return;
        } else {
          return;
        }
      }
    }
  }
}
function _M0FP48pilotlog12ramprush__mb3src3web4tick(dt) {
  if (!_M0FP48pilotlog12ramprush__mb3src3web1g.running || _M0FP48pilotlog12ramprush__mb3src3web1g.s.done) {
    return undefined;
  }
  _M0FP48pilotlog12ramprush__mb3src5model4step(_M0FP48pilotlog12ramprush__mb3src3web1g.s, dt);
  if (_M0FP48pilotlog12ramprush__mb3src3web1g.demo) {
    while (true) {
      if (_M0FP48pilotlog12ramprush__mb3src3web1g.s.t >= _M0FP48pilotlog12ramprush__mb3src3web1g.next_auto && !_M0FP48pilotlog12ramprush__mb3src3web1g.s.done) {
        const _bind = _M0FP48pilotlog12ramprush__mb3src5model16autoplay__action(_M0FP48pilotlog12ramprush__mb3src3web1g.s);
        if (_bind === undefined) {
        } else {
          const _Some = _bind;
          const _a = _Some;
          _M0FP48pilotlog12ramprush__mb3src3web1g.selected = _a.id;
          _M0FP48pilotlog12ramprush__mb3src3web8feedback(_a.result, _M0FP48pilotlog12ramprush__mb3src5model16aircraft__by__id(_M0FP48pilotlog12ramprush__mb3src3web1g.s, _a.id));
        }
        _M0FP48pilotlog12ramprush__mb3src3web1g.next_auto = _M0FP48pilotlog12ramprush__mb3src3web1g.next_auto + 0.7;
        continue;
      } else {
        break;
      }
    }
  }
  if (_M0FP48pilotlog12ramprush__mb3src3web1g.s.done) {
    _M0FP48pilotlog12ramprush__mb3src3web1g.debrief = true;
    return;
  } else {
    return;
  }
}
function _M0FP48pilotlog12ramprush__mb3src3web6attach(ctx) {
  _M0FP48pilotlog12ramprush__mb3src3web1g.ctx = new _M0DTPC16option6OptionGRP48pilotlog12ramprush__mb3src3web5JsCtxE4Some(ctx);
}
function _M0FP48pilotlog12ramprush__mb3src3web5start(demo, length, seed) {
  const sd = Number(BigInt.asUintN(32, $i64_trunc_f64_u(seed))) | 0;
  _M0FP48pilotlog12ramprush__mb3src3web1g.s = _M0FP48pilotlog12ramprush__mb3src5model13create__shift(sd, length, 0);
  _M0FP48pilotlog12ramprush__mb3src3web1g.running = true;
  _M0FP48pilotlog12ramprush__mb3src3web1g.paused = false;
  _M0FP48pilotlog12ramprush__mb3src3web1g.demo = demo;
  _M0FP48pilotlog12ramprush__mb3src3web1g.selected = undefined;
  _M0FP48pilotlog12ramprush__mb3src3web1g.next_auto = 0;
  _M0FP48pilotlog12ramprush__mb3src3web1g.flash = undefined;
  _M0FP48pilotlog12ramprush__mb3src3web1g.debrief = false;
  _M0FP48pilotlog12ramprush__mb3src3web1g.panel_key = "";
  _M0FP48pilotlog12ramprush__mb3src3web5toast("good", demo ? "DEMO SHIFT · watch the lead line tech" : "SHIFT START · Quiet Morning");
}
function _M0FP48pilotlog12ramprush__mb3src3web11panel__list() {
  const _p = _M0FP48pilotlog12ramprush__mb3src5model16active__aircraft(_M0FP48pilotlog12ramprush__mb3src3web1g.s);
  const _p$2 = new _M0TPB5ArrayGRP48pilotlog12ramprush__mb3src5model8AircraftE([], 0);
  const _p$3 = _p.len;
  const _p$4 = _p.buf;
  let _tmp;
  let _tmp$2 = 0;
  while (true) {
    const _p$5 = _tmp$2;
    if (_p$5 < _p$3) {
      const _p$6 = _p$4[_p$5];
      if (_M0IP016_24default__implPB2Eq10not__equalGRP48pilotlog12ramprush__mb3src5model5PhaseE(_p$6.phase, 4)) {
        _M0MPC15array5Array4pushGRP48pilotlog12ramprush__mb3src5model5EventE(_p$2, _p$6);
      }
      _tmp$2 = _p$5 + 1 | 0;
      continue;
    } else {
      _tmp = _p$2;
      break;
    }
  }
  return _M0FP48pilotlog12ramprush__mb3src5model8by__slot(_tmp);
}
function _M0FP48pilotlog12ramprush__mb3src3web14panel__changed() {
  const list = _M0FP48pilotlog12ramprush__mb3src3web11panel__list();
  const _bind = _M0FP48pilotlog12ramprush__mb3src3web1g.selected;
  if (_bind === undefined) {
  } else {
    const _bind$2 = _M0FP48pilotlog12ramprush__mb3src3web12selected__ac();
    if (_bind$2 === undefined) {
      _M0FP48pilotlog12ramprush__mb3src3web1g.selected = undefined;
    }
  }
  const _bind$2 = _M0FP48pilotlog12ramprush__mb3src3web1g.selected;
  if (_bind$2 === undefined) {
    if (list.len > 0) {
      if (_M0FP48pilotlog12ramprush__mb3src3web1g.running) {
        if (0 >= list.len) {
          $panic();
        }
        let pick = list.buf[0].id;
        const _bind$3 = list.len;
        const _bind$4 = list.buf;
        let _tmp = 0;
        while (true) {
          const _ = _tmp;
          if (_ < _bind$3) {
            const a = _bind$4[_];
            if (_M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(a.phase, 0)) {
              pick = a.id;
              break;
            }
            _tmp = _ + 1 | 0;
            continue;
          } else {
            break;
          }
        }
        _M0FP48pilotlog12ramprush__mb3src3web1g.selected = pick;
      }
    }
  }
  const buf = _M0MPB13StringBuilder21StringBuilder_2einner(8);
  const _bind$3 = list.len;
  const _bind$4 = list.buf;
  let _tmp = 0;
  while (true) {
    const _ = _tmp;
    if (_ < _bind$3) {
      const a = _bind$4[_];
      const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
      _M0MPB13StringBuilder13write__objectGiE(_string_builder, a.id);
      const _p = ",";
      _string_builder.val = `${_string_builder.val}${_p}`;
      _M0MPB13StringBuilder13write__objectGsE(_string_builder, _M0MP48pilotlog12ramprush__mb3src5model5Phase4name(a.phase));
      const _p$2 = ",";
      _string_builder.val = `${_string_builder.val}${_p$2}`;
      _M0MPB13StringBuilder13write__objectGiE(_string_builder, _M0MPC16double6Double7to__int(_M0MPC16double6Double4ceil(a.slot_at - _M0FP48pilotlog12ramprush__mb3src3web1g.s.t)));
      const _p$3 = ",";
      _string_builder.val = `${_string_builder.val}${_p$3}`;
      _M0MPB13StringBuilder13write__objectGbE(_string_builder, a.chocked);
      const _p$4 = ",";
      _string_builder.val = `${_string_builder.val}${_p$4}`;
      _M0MPB13StringBuilder13write__objectGbE(_string_builder, a.fueled);
      const _p$5 = ",";
      _string_builder.val = `${_string_builder.val}${_p$5}`;
      _M0MPB13StringBuilder13write__objectGbE(_string_builder, a.fueling);
      const _p$6 = ",";
      _string_builder.val = `${_string_builder.val}${_p$6}`;
      _M0MPB13StringBuilder13write__objectGbE(_string_builder, a.gpu_on);
      const _p$7 = ",";
      _string_builder.val = `${_string_builder.val}${_p$7}`;
      _M0MPB13StringBuilder13write__objectGbE(_string_builder, a.late);
      const _p$8 = ";";
      _string_builder.val = `${_string_builder.val}${_p$8}`;
      const _p$9 = _string_builder.val;
      buf.val = `${buf.val}${_p$9}`;
      _tmp = _ + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
  const _p = "|";
  _string_builder.val = `${_string_builder.val}${_p}`;
  _M0MPB13StringBuilder13write__objectGiE(_string_builder, _M0MPC16option6Option10unwrap__orGiE(_M0FP48pilotlog12ramprush__mb3src3web1g.selected, -1));
  const _p$2 = "|";
  _string_builder.val = `${_string_builder.val}${_p$2}`;
  _M0MPB13StringBuilder13write__objectGbE(_string_builder, _M0FP48pilotlog12ramprush__mb3src3web1g.s.done);
  const _p$3 = "|";
  _string_builder.val = `${_string_builder.val}${_p$3}`;
  const _p$4 = _string_builder.val;
  buf.val = `${buf.val}${_p$4}`;
  const _string_builder$2 = _M0MPB13StringBuilder21StringBuilder_2einner(8);
  _M0MPB13StringBuilder13write__objectGiE(_string_builder$2, _M0MPC16option6Option10unwrap__orGiE(_M0FP48pilotlog12ramprush__mb3src3web1g.s.avgas_truck.busy_with, -1));
  const _p$5 = ",";
  _string_builder$2.val = `${_string_builder$2.val}${_p$5}`;
  _M0MPB13StringBuilder13write__objectGiE(_string_builder$2, _M0MPC16option6Option10unwrap__orGiE(_M0FP48pilotlog12ramprush__mb3src3web1g.s.jet_truck.busy_with, -1));
  const _p$6 = ",";
  _string_builder$2.val = `${_string_builder$2.val}${_p$6}`;
  _M0MPB13StringBuilder13write__objectGiE(_string_builder$2, _M0MPC16option6Option10unwrap__orGiE(_M0FP48pilotlog12ramprush__mb3src3web1g.s.gpu_with, -1));
  const _p$7 = ",";
  _string_builder$2.val = `${_string_builder$2.val}${_p$7}`;
  _M0MPB13StringBuilder13write__objectGiE(_string_builder$2, _M0MPC16option6Option10unwrap__orGiE(_M0FP48pilotlog12ramprush__mb3src3web1g.s.tug.busy_with, -1));
  const _p$8 = "|";
  _string_builder$2.val = `${_string_builder$2.val}${_p$8}`;
  _M0MPB13StringBuilder13write__objectGiE(_string_builder$2, _M0FP48pilotlog12ramprush__mb3src3web1g.s.events.len);
  const _p$9 = "|";
  _string_builder$2.val = `${_string_builder$2.val}${_p$9}`;
  _M0MPB13StringBuilder13write__objectGbE(_string_builder$2, _M0FP48pilotlog12ramprush__mb3src3web1g.s.t > 0);
  const _p$10 = _string_builder$2.val;
  buf.val = `${buf.val}${_p$10}`;
  const key = buf.val;
  if (key === _M0FP48pilotlog12ramprush__mb3src3web1g.panel_key) {
    return false;
  } else {
    _M0FP48pilotlog12ramprush__mb3src3web1g.panel_key = key;
    return true;
  }
}
function _M0FP48pilotlog12ramprush__mb3src3web5frame(ts, cw, ch) {
  const dt0 = _M0FP48pilotlog12ramprush__mb3src3web1g.last_ts !== 0 ? (ts - _M0FP48pilotlog12ramprush__mb3src3web1g.last_ts) / 1000 : 0;
  const dt = dt0 < 0.1 ? dt0 : 0.1;
  _M0FP48pilotlog12ramprush__mb3src3web1g.last_ts = ts;
  _M0FP48pilotlog12ramprush__mb3src3web1g.frames = _M0FP48pilotlog12ramprush__mb3src3web1g.frames + 1 | 0;
  if (_M0FP48pilotlog12ramprush__mb3src3web1g.running && !_M0FP48pilotlog12ramprush__mb3src3web1g.paused) {
    _M0FP48pilotlog12ramprush__mb3src3web4tick(dt * (_M0FP48pilotlog12ramprush__mb3src3web1g.speed + 0));
  }
  const tgt = _M0FP48pilotlog12ramprush__mb3src6render18equipment__targets(_M0FP48pilotlog12ramprush__mb3src3web1g.s);
  const f = dt * 6 < 1 ? dt * 6 : 1;
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 4) {
      const _bind = _M0FP48pilotlog12ramprush__mb3src3web1g.eq;
      if (k < 0 || k >= _bind.len) {
        $panic();
      }
      const p = _bind.buf[k];
      if (!_M0FP48pilotlog12ramprush__mb3src3web1g.eq_init) {
        if (k < 0 || k >= tgt.len) {
          $panic();
        }
        p.x = tgt.buf[k].x;
        if (k < 0 || k >= tgt.len) {
          $panic();
        }
        p.y = tgt.buf[k].y;
      }
      const _tmp$2 = p.x;
      if (k < 0 || k >= tgt.len) {
        $panic();
      }
      p.x = _tmp$2 + (tgt.buf[k].x - p.x) * f;
      const _tmp$3 = p.y;
      if (k < 0 || k >= tgt.len) {
        $panic();
      }
      p.y = _tmp$3 + (tgt.buf[k].y - p.y) * f;
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  _M0FP48pilotlog12ramprush__mb3src3web1g.eq_init = true;
  const _bind = _M0FP48pilotlog12ramprush__mb3src3web1g.ctx;
  if (_bind.$tag === 1) {
    const _Some = _bind;
    const _c = _Some._0;
    _M0FP48pilotlog12ramprush__mb3src3web17c__set__transform(_c, cw / _M0FP48pilotlog12ramprush__mb3src6render1w, ch / _M0FP48pilotlog12ramprush__mb3src6render1h);
    _M0FP48pilotlog12ramprush__mb3src6render4drawGRP48pilotlog12ramprush__mb3src3web5JsCtxE(_c, _M0FP48pilotlog12ramprush__mb3src3web1g.s, _M0FP48pilotlog12ramprush__mb3src3web1g.selected, _M0FP48pilotlog12ramprush__mb3src3web1g.eq, _M0FP48pilotlog12ramprush__mb3src3web1g.flash);
  }
  let flags = 0;
  if (_M0FP48pilotlog12ramprush__mb3src3web1g.debrief) {
    _M0FP48pilotlog12ramprush__mb3src3web1g.debrief = false;
    flags = flags + 1 | 0;
  }
  if (_M0FP48pilotlog12ramprush__mb3src3web14panel__changed()) {
    flags = flags + 2 | 0;
  }
  return flags;
}
function _M0FP48pilotlog12ramprush__mb3src3web9draw__now(ctx) {
  _M0FP48pilotlog12ramprush__mb3src6render4drawGRP48pilotlog12ramprush__mb3src3web5JsCtxE(ctx, _M0FP48pilotlog12ramprush__mb3src3web1g.s, _M0FP48pilotlog12ramprush__mb3src3web1g.selected, _M0FP48pilotlog12ramprush__mb3src6render18equipment__targets(_M0FP48pilotlog12ramprush__mb3src3web1g.s), _M0FP48pilotlog12ramprush__mb3src3web1g.flash);
}
function _M0FP48pilotlog12ramprush__mb3src3web11act__resultN4failS1369(code, msg) {
  return new _M0TP48pilotlog12ramprush__mb3src5model9ActResult(false, code, msg, false, false);
}
function _M0FP48pilotlog12ramprush__mb3src3web11act__result(kind, id, arg) {
  if (!_M0FP48pilotlog12ramprush__mb3src3web1g.running || _M0FP48pilotlog12ramprush__mb3src3web1g.s.done) {
    return _M0FP48pilotlog12ramprush__mb3src3web11act__resultN4failS1369("NOT_RUNNING", "Start a shift first");
  }
  const target = id >= 0 ? id : _M0FP48pilotlog12ramprush__mb3src3web1g.selected;
  let ac;
  if (target === undefined) {
    ac = undefined;
  } else {
    const _Some = target;
    const _i = _Some;
    ac = _M0FP48pilotlog12ramprush__mb3src5model16aircraft__by__id(_M0FP48pilotlog12ramprush__mb3src3web1g.s, _i);
  }
  let a;
  if (ac === undefined) {
    const r = _M0FP48pilotlog12ramprush__mb3src3web11act__resultN4failS1369("NO_SELECTION", "Select an aircraft first");
    _M0FP48pilotlog12ramprush__mb3src3web8feedback(r, undefined);
    return r;
  } else {
    const _Some = ac;
    a = _Some;
  }
  let r;
  if (kind === "marshal") {
    const r$2 = _M0FP48pilotlog12ramprush__mb3src5model7marshal(_M0FP48pilotlog12ramprush__mb3src3web1g.s, a.id, arg);
    if (r$2.code === "CLEARANCE" || r$2.code === "WONT_FIT") {
      _M0FP48pilotlog12ramprush__mb3src3web1g.flash = new _M0TP48pilotlog12ramprush__mb3src6render5Flash(arg, _M0FP48pilotlog12ramprush__mb3src3web1g.s.t + 1.5, true);
    } else {
      if (r$2.ok) {
        _M0FP48pilotlog12ramprush__mb3src3web1g.flash = new _M0TP48pilotlog12ramprush__mb3src6render5Flash(arg, _M0FP48pilotlog12ramprush__mb3src3web1g.s.t + 1, false);
      }
    }
    r = r$2;
  } else {
    r = kind === "chock" ? _M0FP48pilotlog12ramprush__mb3src5model5chock(_M0FP48pilotlog12ramprush__mb3src3web1g.s, a.id) : kind === "fuel" ? _M0FP48pilotlog12ramprush__mb3src5model4fuel(_M0FP48pilotlog12ramprush__mb3src3web1g.s, a.id, arg) : kind === "gpu" ? _M0FP48pilotlog12ramprush__mb3src5model3gpu(_M0FP48pilotlog12ramprush__mb3src3web1g.s, a.id) : kind === "release" ? _M0FP48pilotlog12ramprush__mb3src5model7release(_M0FP48pilotlog12ramprush__mb3src3web1g.s, a.id) : _M0FP48pilotlog12ramprush__mb3src3web11act__resultN4failS1369("UNKNOWN", "Unknown action");
  }
  _M0FP48pilotlog12ramprush__mb3src3web8feedback(r, a);
  if (_M0FP48pilotlog12ramprush__mb3src3web1g.s.done) {
    _M0FP48pilotlog12ramprush__mb3src3web1g.debrief = true;
  }
  _M0FP48pilotlog12ramprush__mb3src3web1g.panel_key = "";
  return r;
}
function _M0FP48pilotlog12ramprush__mb3src3web3act(kind, id, arg) {
  return _M0MPC14json4Json17stringify_2einner(_M0MP48pilotlog12ramprush__mb3src5model9ActResult4json(_M0FP48pilotlog12ramprush__mb3src3web11act__result(kind, id, arg)), false, 0, undefined);
}
function _M0FP48pilotlog12ramprush__mb3src3web6select(id) {
  _M0FP48pilotlog12ramprush__mb3src3web1g.selected = id >= 0 ? id : undefined;
  _M0FP48pilotlog12ramprush__mb3src3web1g.panel_key = "";
}
function _M0FP48pilotlog12ramprush__mb3src3web7pointer(x, y) {
  const hit = _M0FP48pilotlog12ramprush__mb3src6render9hit__test(_M0FP48pilotlog12ramprush__mb3src3web1g.s, x, y);
  if (hit.kind === 0) {
    return undefined;
  }
  const sel = _M0FP48pilotlog12ramprush__mb3src3web12selected__ac();
  if (sel === undefined) {
  } else {
    const _Some = sel;
    const _a = _Some;
    if (hit.kind === 2 && _M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(_a.phase, 0)) {
      _M0FP48pilotlog12ramprush__mb3src3web11act__result("marshal", _a.id, hit.spot);
      return undefined;
    }
  }
  if (hit.kind === 1) {
    _M0FP48pilotlog12ramprush__mb3src3web6select(hit.id);
    return;
  } else {
    const _bind = _M0FP48pilotlog12ramprush__mb3src5model8occupant(_M0FP48pilotlog12ramprush__mb3src3web1g.s, hit.spot);
    if (_bind === undefined) {
      return;
    } else {
      const _Some = _bind;
      const _o = _Some;
      _M0FP48pilotlog12ramprush__mb3src3web6select(_o.id);
      return;
    }
  }
}
function _M0FP48pilotlog12ramprush__mb3src3web5cycle(dir) {
  const list = _M0FP48pilotlog12ramprush__mb3src3web11panel__list();
  if (list.len === 0) {
    _M0FP48pilotlog12ramprush__mb3src3web1g.selected = undefined;
    return undefined;
  }
  let i = -1;
  let _tmp = 0;
  while (true) {
    const j = _tmp;
    if (j < list.len) {
      if (j < 0 || j >= list.len) {
        $panic();
      }
      if (_M0IPC16option6OptionPB2Eq5equalGiE(list.buf[j].id, _M0FP48pilotlog12ramprush__mb3src3web1g.selected)) {
        i = j;
      }
      _tmp = j + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const n = list.len;
  const _bind = (((i + dir | 0) % n | 0) + n | 0) % n | 0;
  if (_bind < 0 || _bind >= list.len) {
    $panic();
  }
  _M0FP48pilotlog12ramprush__mb3src3web1g.selected = list.buf[_bind].id;
  _M0FP48pilotlog12ramprush__mb3src3web1g.panel_key = "";
}
function _M0FP48pilotlog12ramprush__mb3src3web11set__paused(v) {
  _M0FP48pilotlog12ramprush__mb3src3web1g.paused = v && (_M0FP48pilotlog12ramprush__mb3src3web1g.running && !_M0FP48pilotlog12ramprush__mb3src3web1g.s.done);
  return _M0FP48pilotlog12ramprush__mb3src3web1g.paused;
}
function _M0FP48pilotlog12ramprush__mb3src3web10set__speed(v) {
  _M0FP48pilotlog12ramprush__mb3src3web1g.speed = v === 2 ? 2 : 1;
  return _M0FP48pilotlog12ramprush__mb3src3web1g.speed;
}
function _M0FP48pilotlog12ramprush__mb3src3web3key(k, shift) {
  if (k === " " || k === "p") {
    const _p = !_M0FP48pilotlog12ramprush__mb3src3web1g.paused;
    _M0FP48pilotlog12ramprush__mb3src3web1g.paused = _p && (_M0FP48pilotlog12ramprush__mb3src3web1g.running && !_M0FP48pilotlog12ramprush__mb3src3web1g.s.done);
    _M0FP48pilotlog12ramprush__mb3src3web1g.paused;
    return 5;
  }
  if (k === "x") {
    const _p = _M0FP48pilotlog12ramprush__mb3src3web1g.speed === 2 ? 1 : 2;
    _M0FP48pilotlog12ramprush__mb3src3web1g.speed = _p === 2 ? 2 : 1;
    _M0FP48pilotlog12ramprush__mb3src3web1g.speed;
    return 10;
  }
  if (k === "tab" || k === "n") {
    _M0FP48pilotlog12ramprush__mb3src3web5cycle(shift ? -1 : 1);
    return 1;
  }
  if (!_M0FP48pilotlog12ramprush__mb3src3web1g.running || _M0FP48pilotlog12ramprush__mb3src3web1g.paused) {
    return 0;
  }
  const _bind = _M0FP48pilotlog12ramprush__mb3src3web12selected__ac();
  if (_bind === undefined) {
  } else {
    const _Some = _bind;
    const _a = _Some;
    if (_M0IP48pilotlog12ramprush__mb3src5model5PhasePB2Eq5equal(_a.phase, 0) && k.length === 1) {
      const c = _M0MPC16option6Option10unwrap__orGcE(_M0MPC16string6String9get__char(k, 0), 32);
      if (c >= 49 && c <= 56) {
        const idx = c - 49 | 0;
        const _tmp = _a.id;
        if (idx < 0 || idx >= _M0FP48pilotlog12ramprush__mb3src5model5spots.len) {
          $panic();
        }
        _M0FP48pilotlog12ramprush__mb3src3web11act__result("marshal", _tmp, _M0FP48pilotlog12ramprush__mb3src5model5spots.buf[idx].id);
        return 2;
      }
    }
  }
  if (k === "c") {
    _M0FP48pilotlog12ramprush__mb3src3web11act__result("chock", -1, "");
  } else {
    if (k === "f") {
      _M0FP48pilotlog12ramprush__mb3src3web11act__result("fuel", -1, _M0FP48pilotlog12ramprush__mb3src5model5avgas);
    } else {
      if (k === "j") {
        _M0FP48pilotlog12ramprush__mb3src3web11act__result("fuel", -1, _M0FP48pilotlog12ramprush__mb3src5model4jeta);
      } else {
        if (k === "g") {
          _M0FP48pilotlog12ramprush__mb3src3web11act__result("gpu", -1, "");
        } else {
          if (k === "r") {
            _M0FP48pilotlog12ramprush__mb3src3web11act__result("release", -1, "");
          } else {
            return 0;
          }
        }
      }
    }
  }
  return 2;
}
function _M0FP48pilotlog12ramprush__mb3src3web13fast__forward(sec) {
  let left = sec;
  while (true) {
    if (left > 0 && (_M0FP48pilotlog12ramprush__mb3src3web1g.running && !_M0FP48pilotlog12ramprush__mb3src3web1g.s.done)) {
      const h = left < 0.25 ? left : 0.25;
      _M0FP48pilotlog12ramprush__mb3src3web4tick(h);
      left = left - h;
      continue;
    } else {
      break;
    }
  }
  _M0FP48pilotlog12ramprush__mb3src3web1g.panel_key = "";
}
function _M0FP48pilotlog12ramprush__mb3src3web5spawn(ty, quick, bad) {
  const a = _M0FP48pilotlog12ramprush__mb3src5model15spawn__aircraft(_M0FP48pilotlog12ramprush__mb3src3web1g.s, _M0FP48pilotlog12ramprush__mb3src5model11type__index(ty), quick, bad);
  _M0FP48pilotlog12ramprush__mb3src3web1g.panel_key = "";
  return a.id;
}
function _M0FP48pilotlog12ramprush__mb3src3web11take__toast() {
  if (_M0FP48pilotlog12ramprush__mb3src3web1g.toasts.len === 0) {
    return "";
  } else {
    const _bind = _M0FP48pilotlog12ramprush__mb3src3web1g.toasts;
    const _bind$2 = _M0FP48pilotlog12ramprush__mb3src3web1g.toasts.len - 1 | 0;
    if (_bind$2 < 0 || _bind$2 >= _bind.len) {
      $panic();
    }
    const last = _bind.buf[_bind$2];
    _M0MPC15array5Array5clearGsE(_M0FP48pilotlog12ramprush__mb3src3web1g.toasts);
    return last;
  }
}
function _M0FP48pilotlog12ramprush__mb3src3web11state__json() {
  return _M0MPC14json4Json17stringify_2einner(_M0MP48pilotlog12ramprush__mb3src5model5State4json(_M0FP48pilotlog12ramprush__mb3src3web1g.s), false, 0, undefined);
}
function _M0FP48pilotlog12ramprush__mb3src3web13summary__json() {
  return _M0MPC14json4Json17stringify_2einner(_M0MP48pilotlog12ramprush__mb3src5model7Summary4json(_M0FP48pilotlog12ramprush__mb3src5model7summary(_M0FP48pilotlog12ramprush__mb3src3web1g.s)), false, 0, undefined);
}
function _M0FP48pilotlog12ramprush__mb3src3web10view__json() {
  const _bind = _M0FP48pilotlog12ramprush__mb3src3web1g.selected;
  let sel;
  if (_bind === undefined) {
    sel = _M0DTPC14json4Json4Null__;
  } else {
    const _Some = _bind;
    const _i = _Some;
    const _p = _i + 0;
    const _p$2 = undefined;
    sel = new _M0DTPC14json4Json6Number(_p, _p$2);
  }
  const _p = _M0FP48pilotlog12ramprush__mb3src3web1g.running;
  const _tmp = { _0: "running", _1: _p ? _M0DTPC14json4Json4True__ : _M0DTPC14json4Json5False__ };
  const _p$2 = _M0FP48pilotlog12ramprush__mb3src3web1g.paused;
  const _tmp$2 = { _0: "paused", _1: _p$2 ? _M0DTPC14json4Json4True__ : _M0DTPC14json4Json5False__ };
  const _p$3 = _M0FP48pilotlog12ramprush__mb3src3web1g.speed + 0;
  const _p$4 = undefined;
  const _tmp$3 = { _0: "speed", _1: new _M0DTPC14json4Json6Number(_p$3, _p$4) };
  const _p$5 = _M0FP48pilotlog12ramprush__mb3src3web1g.demo;
  const _tmp$4 = { _0: "demo", _1: _p$5 ? _M0DTPC14json4Json4True__ : _M0DTPC14json4Json5False__ };
  const _tmp$5 = { _0: "selectedId", _1: sel };
  const _p$6 = _M0FP48pilotlog12ramprush__mb3src3web1g.frames + 0;
  const _p$7 = undefined;
  const _bind$2 = [_tmp, _tmp$2, _tmp$3, _tmp$4, _tmp$5, { _0: "frames", _1: new _M0DTPC14json4Json6Number(_p$6, _p$7) }];
  const _p$8 = _M0MPB3Map3MapGsRPC14json4JsonE(new _M0TPB9ArrayViewGUsRPC14json4JsonEE(_bind$2, 0, 6), undefined);
  const v = new _M0DTPC14json4Json6Object(_p$8);
  return _M0MPC14json4Json17stringify_2einner(v, false, 0, undefined);
}
function _M0FP48pilotlog12ramprush__mb3src3web10fmt__clock(sec) {
  const c = _M0MPC16double6Double4ceil(sec);
  const v = c > 0 ? _M0MPC16double6Double7to__int(c) : 0;
  const ss = v % 60 | 0;
  const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
  _M0MPB13StringBuilder13write__objectGiE(_string_builder, v / 60 | 0);
  const _p = ":";
  _string_builder.val = `${_string_builder.val}${_p}`;
  const _tmp = _string_builder.val;
  const _tmp$2 = ss < 10 ? "0" : "";
  const _string_builder$2 = _M0MPB13StringBuilder21StringBuilder_2einner(8);
  _M0MPB13StringBuilder13write__objectGiE(_string_builder$2, ss);
  return `${_tmp}${_tmp$2}${_string_builder$2.val}`;
}
function _M0FP48pilotlog12ramprush__mb3src3web3hud() {
  const w = _M0FP48pilotlog12ramprush__mb3src5model8wave__at(_M0FP48pilotlog12ramprush__mb3src3web1g.s.t, _M0FP48pilotlog12ramprush__mb3src3web1g.s.duration);
  const label = _M0FP48pilotlog12ramprush__mb3src3web1g.running ? `${_M0FP48pilotlog12ramprush__mb3src3web1g.s.done ? "SHIFT OVER" : _M0MPC16string6String9to__upper(w.label)}${_M0FP48pilotlog12ramprush__mb3src3web1g.demo ? " · DEMO" : ""}` : "READY";
  const _tmp = _M0FP48pilotlog12ramprush__mb3src3web1g.running ? w.key : "";
  const _tmp$2 = _M0FP48pilotlog12ramprush__mb3src3web10fmt__clock(_M0FP48pilotlog12ramprush__mb3src3web1g.s.duration - _M0FP48pilotlog12ramprush__mb3src3web1g.s.t);
  const _string_builder = _M0MPB13StringBuilder21StringBuilder_2einner(8);
  const _p = "|";
  _string_builder.val = `${_string_builder.val}${_p}`;
  _M0MPB13StringBuilder13write__objectGiE(_string_builder, _M0FP48pilotlog12ramprush__mb3src3web1g.s.score);
  const _p$2 = "|";
  _string_builder.val = `${_string_builder.val}${_p$2}`;
  _M0MPB13StringBuilder13write__objectGiE(_string_builder, _M0FP48pilotlog12ramprush__mb3src3web1g.s.combo);
  const _p$3 = "|";
  _string_builder.val = `${_string_builder.val}${_p$3}`;
  _M0MPB13StringBuilder13write__objectGiE(_string_builder, _M0FP48pilotlog12ramprush__mb3src3web1g.s.strikes);
  return `${label}|${_tmp}|${_tmp$2}${_string_builder.val}`;
}
function _M0FP48pilotlog12ramprush__mb3src3web10next__step(id) {
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model16aircraft__by__id(_M0FP48pilotlog12ramprush__mb3src3web1g.s, id);
  if (_bind === undefined) {
    return "";
  } else {
    const _Some = _bind;
    const _a = _Some;
    return _M0FP48pilotlog12ramprush__mb3src5model10next__step(_a);
  }
}
function _M0FP48pilotlog12ramprush__mb3src3web8spot__ok(id, spot) {
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model16aircraft__by__id(_M0FP48pilotlog12ramprush__mb3src3web1g.s, id);
  if (_bind === undefined) {
    return false;
  } else {
    const _Some = _bind;
    const _a = _Some;
    return _M0FP48pilotlog12ramprush__mb3src5model11spot__check(_M0FP48pilotlog12ramprush__mb3src3web1g.s, _a, spot).ok;
  }
}
function _M0FP48pilotlog12ramprush__mb3src3web8occupied(spot) {
  const _bind = _M0FP48pilotlog12ramprush__mb3src5model8occupant(_M0FP48pilotlog12ramprush__mb3src3web1g.s, spot);
  return !(_bind === undefined);
}
function _M0FP48pilotlog12ramprush__mb3src3web12selected__id() {
  const _bind = _M0FP48pilotlog12ramprush__mb3src3web12selected__ac();
  if (_bind === undefined) {
    return -1;
  } else {
    const _Some = _bind;
    const _a = _Some;
    return _a.id;
  }
}
function _M0FP48pilotlog12ramprush__mb3src3web11build__info() {
  return "ramprush_mb 0.1.0 · MoonBit → JS";
}
function _M0FP48pilotlog12ramprush__mb3src3web13take__debrief() {
  const d = _M0FP48pilotlog12ramprush__mb3src3web1g.debrief;
  _M0FP48pilotlog12ramprush__mb3src3web1g.debrief = false;
  return d;
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4save(self) {
  _M0FP48pilotlog12ramprush__mb3src3web7c__save(self);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7restore(self) {
  _M0FP48pilotlog12ramprush__mb3src3web10c__restore(self);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9translate(self, x, y) {
  _M0FP48pilotlog12ramprush__mb3src3web12c__translate(self, x, y);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6rotate(self, a) {
  _M0FP48pilotlog12ramprush__mb3src3web9c__rotate(self, a);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__fill(self, s) {
  _M0FP48pilotlog12ramprush__mb3src3web14c__fill__style(self, s);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11set__stroke(self, s) {
  _M0FP48pilotlog12ramprush__mb3src3web16c__stroke__style(self, s);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas16set__line__width(self, v) {
  _M0FP48pilotlog12ramprush__mb3src3web14c__line__width(self, v);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__dash(self, a, b) {
  _M0FP48pilotlog12ramprush__mb3src3web7c__dash(self, a, b);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas9set__font(self, s) {
  _M0FP48pilotlog12ramprush__mb3src3web7c__font(self, s);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas13set__baseline(self, s) {
  _M0FP48pilotlog12ramprush__mb3src3web11c__baseline(self, s);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10set__align(self, s) {
  _M0FP48pilotlog12ramprush__mb3src3web8c__align(self, s);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11begin__path(self) {
  _M0FP48pilotlog12ramprush__mb3src3web14c__begin__path(self);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas11close__path(self) {
  _M0FP48pilotlog12ramprush__mb3src3web14c__close__path(self);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8move__to(self, x, y) {
  _M0FP48pilotlog12ramprush__mb3src3web11c__move__to(self, x, y);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas8line__to(self, x, y) {
  _M0FP48pilotlog12ramprush__mb3src3web11c__line__to(self, x, y);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4rect(self, x, y, w, h) {
  _M0FP48pilotlog12ramprush__mb3src3web7c__rect(self, x, y, w, h);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__rect(self, x, y, w, h) {
  _M0FP48pilotlog12ramprush__mb3src3web13c__fill__rect(self, x, y, w, h);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas12stroke__rect(self, x, y, w, h) {
  _M0FP48pilotlog12ramprush__mb3src3web15c__stroke__rect(self, x, y, w, h);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7ellipse(self, x, y, rx, ry, rot, a0, a1) {
  _M0FP48pilotlog12ramprush__mb3src3web10c__ellipse(self, x, y, rx, ry, rot, a0, a1);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas7arc__to(self, x1, y1, x2, y2, r) {
  _M0FP48pilotlog12ramprush__mb3src3web10c__arc__to(self, x1, y1, x2, y2, r);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas20quadratic__curve__to(self, cx, cy, x, y) {
  _M0FP48pilotlog12ramprush__mb3src3web7c__quad(self, cx, cy, x, y);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas4fill(self) {
  _M0FP48pilotlog12ramprush__mb3src3web7c__fill(self);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas6stroke(self) {
  _M0FP48pilotlog12ramprush__mb3src3web9c__stroke(self);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas10fill__text(self, s, x, y) {
  _M0FP48pilotlog12ramprush__mb3src3web13c__fill__text(self, s, x, y);
}
function _M0IP48pilotlog12ramprush__mb3src3web5JsCtxP48pilotlog12ramprush__mb3src6render6Canvas13measure__text(self, s) {
  return _M0FP48pilotlog12ramprush__mb3src3web10c__measure(self, s);
}
export { _M0FP48pilotlog12ramprush__mb3src3web6attach as rr_attach, _M0FP48pilotlog12ramprush__mb3src3web5start as rr_start, _M0FP48pilotlog12ramprush__mb3src3web5frame as rr_frame, _M0FP48pilotlog12ramprush__mb3src3web9draw__now as rr_draw_now, _M0FP48pilotlog12ramprush__mb3src3web3act as rr_act, _M0FP48pilotlog12ramprush__mb3src3web6select as rr_select, _M0FP48pilotlog12ramprush__mb3src3web7pointer as rr_pointer, _M0FP48pilotlog12ramprush__mb3src3web5cycle as rr_cycle, _M0FP48pilotlog12ramprush__mb3src3web11set__paused as rr_set_paused, _M0FP48pilotlog12ramprush__mb3src3web10set__speed as rr_set_speed, _M0FP48pilotlog12ramprush__mb3src3web3key as rr_key, _M0FP48pilotlog12ramprush__mb3src3web13fast__forward as rr_fast_forward, _M0FP48pilotlog12ramprush__mb3src3web5spawn as rr_spawn, _M0FP48pilotlog12ramprush__mb3src3web11take__toast as rr_take_toast, _M0FP48pilotlog12ramprush__mb3src3web11state__json as rr_state_json, _M0FP48pilotlog12ramprush__mb3src3web13summary__json as rr_summary_json, _M0FP48pilotlog12ramprush__mb3src3web10view__json as rr_view_json, _M0FP48pilotlog12ramprush__mb3src3web3hud as rr_hud, _M0FP48pilotlog12ramprush__mb3src3web10next__step as rr_next_step, _M0FP48pilotlog12ramprush__mb3src3web8spot__ok as rr_spot_ok, _M0FP48pilotlog12ramprush__mb3src3web8occupied as rr_occupied, _M0FP48pilotlog12ramprush__mb3src3web12selected__id as rr_selected, _M0FP48pilotlog12ramprush__mb3src3web11build__info as rr_build, _M0FP48pilotlog12ramprush__mb3src3web13take__debrief as rr_take_debrief }
