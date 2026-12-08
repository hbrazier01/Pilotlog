function $oob() {
  throw new Error("Index out of bounds");
}
function $make_array_len_and_init(a, b) {
  const arr = new Array(a);
  arr.fill(b);
  return arr;
}
function $f64_convert_i64(a) {
  return Number(BigInt.asIntN(64, a));
}
function _M0FP38pilotlog4wbda6kernel13total__weight(empty, front, rear, bag1, bag2, fuel) {
  let t = empty;
  t = BigInt.asUintN(64, t + front);
  t = BigInt.asUintN(64, t + rear);
  t = BigInt.asUintN(64, t + bag1);
  t = BigInt.asUintN(64, t + bag2);
  t = BigInt.asUintN(64, t + fuel);
  return t;
}
function _M0FP38pilotlog4wbda6kernel13total__moment(w, a) {
  const _p = 0 >>> 0 < w.length ? w[0] : $oob();
  const _p$2 = 0 >>> 0 < a.length ? a[0] : $oob();
  const _tmp = BigInt.asUintN(64, _p * _p$2);
  const _p$3 = 1 >>> 0 < w.length ? w[1] : $oob();
  const _p$4 = 1 >>> 0 < a.length ? a[1] : $oob();
  const _tmp$2 = BigInt.asUintN(64, _tmp + BigInt.asUintN(64, _p$3 * _p$4));
  const _p$5 = 2 >>> 0 < w.length ? w[2] : $oob();
  const _p$6 = 2 >>> 0 < a.length ? a[2] : $oob();
  const _tmp$3 = BigInt.asUintN(64, _tmp$2 + BigInt.asUintN(64, _p$5 * _p$6));
  const _p$7 = 3 >>> 0 < w.length ? w[3] : $oob();
  const _p$8 = 3 >>> 0 < a.length ? a[3] : $oob();
  const _tmp$4 = BigInt.asUintN(64, _tmp$3 + BigInt.asUintN(64, _p$7 * _p$8));
  const _p$9 = 4 >>> 0 < w.length ? w[4] : $oob();
  const _p$10 = 4 >>> 0 < a.length ? a[4] : $oob();
  const _tmp$5 = BigInt.asUintN(64, _tmp$4 + BigInt.asUintN(64, _p$9 * _p$10));
  const _p$11 = 5 >>> 0 < w.length ? w[5] : $oob();
  const _p$12 = 5 >>> 0 < a.length ? a[5] : $oob();
  return BigInt.asUintN(64, _tmp$5 + BigInt.asUintN(64, _p$11 * _p$12));
}
function _M0FP38pilotlog4wbda6kernel16first__violation(ex, ey, w, m) {
  const n = ex.length;
  let bad = -1;
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < (n - 1 | 0)) {
      if (bad === -1) {
        const xk = k >>> 0 < ex.length ? ex[k] : $oob();
        const yk = k >>> 0 < ey.length ? ey[k] : $oob();
        const _tmp$2 = k + 1 | 0;
        const xj = _tmp$2 >>> 0 < ex.length ? ex[_tmp$2] : $oob();
        const _tmp$3 = k + 1 | 0;
        const yj = _tmp$3 >>> 0 < ey.length ? ey[_tmp$3] : $oob();
        if (BigInt.asIntN(64, BigInt.asUintN(64, BigInt.asUintN(64, BigInt.asUintN(64, BigInt.asUintN(64, xj - xk) * BigInt.asUintN(64, w - yk)) * w) - BigInt.asUintN(64, BigInt.asUintN(64, yj - yk) * BigInt.asUintN(64, m - BigInt.asUintN(64, xk * w))))) < BigInt.asIntN(64, 0n)) {
          bad = k;
        }
      }
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  if (bad === -1) {
    const _tmp$2 = n - 1 | 0;
    const xk = _tmp$2 >>> 0 < ex.length ? ex[_tmp$2] : $oob();
    const _tmp$3 = n - 1 | 0;
    const yk = _tmp$3 >>> 0 < ey.length ? ey[_tmp$3] : $oob();
    const xj = 0 >>> 0 < ex.length ? ex[0] : $oob();
    const yj = 0 >>> 0 < ey.length ? ey[0] : $oob();
    if (BigInt.asIntN(64, BigInt.asUintN(64, BigInt.asUintN(64, BigInt.asUintN(64, BigInt.asUintN(64, xj - xk) * BigInt.asUintN(64, w - yk)) * w) - BigInt.asUintN(64, BigInt.asUintN(64, yj - yk) * BigInt.asUintN(64, m - BigInt.asUintN(64, xk * w))))) < BigInt.asIntN(64, 0n)) {
      bad = n - 1 | 0;
    }
  }
  return bad;
}
function _M0FP38pilotlog4wbda6kernel23density__altitude__x100(pa_ft, oat_tenths_c) {
  const dev = BigInt.asUintN(64, BigInt.asUintN(64, BigInt.asUintN(64, 50n * oat_tenths_c) - 7500n) + pa_ft);
  return BigInt.asUintN(64, BigInt.asUintN(64, 100n * pa_ft) + BigInt.asUintN(64, 24n * dev));
}
function _M0FP38pilotlog4wbda5jsapi15kernel__version() {
  return "pilotlog-wbda-kernel/0.1.0";
}
function _M0FP38pilotlog4wbda5jsapi12wb__evaluate(weights, arms, fuel_tenths_gal, env_x, env_y) {
  const invalid = [-1, 0, 0, -1, 0];
  if (weights.length !== 5 || arms.length !== 6) {
    return invalid;
  }
  if (env_x.length !== env_y.length || (env_x.length < 3 || env_x.length > 64)) {
    return invalid;
  }
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < 5) {
      const _p = i >>> 0 < weights.length ? weights[i] : $oob();
      if (!(_p >= 0 && _p <= 200000)) {
        return invalid;
      }
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  let _tmp$2 = 0;
  while (true) {
    const i = _tmp$2;
    if (i < 6) {
      const _p = i >>> 0 < arms.length ? arms[i] : $oob();
      if (!(_p >= -50000 && _p <= 50000)) {
        return invalid;
      }
      _tmp$2 = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  if (!(fuel_tenths_gal >= 0 && fuel_tenths_gal <= 20000)) {
    return invalid;
  }
  const ex = $make_array_len_and_init(env_x.length, 0n);
  const ey = $make_array_len_and_init(env_y.length, 0n);
  let _tmp$3 = 0;
  while (true) {
    const i = _tmp$3;
    if (i < env_x.length) {
      let _tmp$4;
      const _p = i >>> 0 < env_x.length ? env_x[i] : $oob();
      if (!(_p >= -50000 && _p <= 50000)) {
        _tmp$4 = true;
      } else {
        const _p$2 = i >>> 0 < env_y.length ? env_y[i] : $oob();
        _tmp$4 = !(_p$2 >= 0 && _p$2 <= 200000);
      }
      if (_tmp$4) {
        return invalid;
      }
      if (i >>> 0 < ex.length) {
        ex[i] = BigInt.asUintN(64, BigInt(i >>> 0 < env_x.length ? env_x[i] : $oob()));
      } else {
        $oob();
      }
      if (i >>> 0 < ey.length) {
        ey[i] = BigInt.asUintN(64, BigInt(i >>> 0 < env_y.length ? env_y[i] : $oob()));
      } else {
        $oob();
      }
      _tmp$3 = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const _p = BigInt.asUintN(64, BigInt(fuel_tenths_gal));
  const fw = BigInt.asUintN(64, 6n * _p);
  const w = [BigInt.asUintN(64, BigInt(0 >>> 0 < weights.length ? weights[0] : $oob())), BigInt.asUintN(64, BigInt(1 >>> 0 < weights.length ? weights[1] : $oob())), BigInt.asUintN(64, BigInt(2 >>> 0 < weights.length ? weights[2] : $oob())), BigInt.asUintN(64, BigInt(3 >>> 0 < weights.length ? weights[3] : $oob())), BigInt.asUintN(64, BigInt(4 >>> 0 < weights.length ? weights[4] : $oob())), fw];
  const a = [BigInt.asUintN(64, BigInt(0 >>> 0 < arms.length ? arms[0] : $oob())), BigInt.asUintN(64, BigInt(1 >>> 0 < arms.length ? arms[1] : $oob())), BigInt.asUintN(64, BigInt(2 >>> 0 < arms.length ? arms[2] : $oob())), BigInt.asUintN(64, BigInt(3 >>> 0 < arms.length ? arms[3] : $oob())), BigInt.asUintN(64, BigInt(4 >>> 0 < arms.length ? arms[4] : $oob())), BigInt.asUintN(64, BigInt(5 >>> 0 < arms.length ? arms[5] : $oob()))];
  const tw = _M0FP38pilotlog4wbda6kernel13total__weight(0 >>> 0 < w.length ? w[0] : $oob(), 1 >>> 0 < w.length ? w[1] : $oob(), 2 >>> 0 < w.length ? w[2] : $oob(), 3 >>> 0 < w.length ? w[3] : $oob(), 4 >>> 0 < w.length ? w[4] : $oob(), 5 >>> 0 < w.length ? w[5] : $oob());
  const tm = _M0FP38pilotlog4wbda6kernel13total__moment(w, a);
  if (BigInt.asIntN(64, tw) <= BigInt.asIntN(64, 0n)) {
    return [0, $f64_convert_i64(BigInt.asIntN(64, tw)), $f64_convert_i64(BigInt.asIntN(64, tm)), -2, $f64_convert_i64(BigInt.asIntN(64, fw))];
  }
  const v = _M0FP38pilotlog4wbda6kernel16first__violation(ex, ey, tw, tm);
  const status = v === -1 ? 1 : 0;
  return [status, $f64_convert_i64(BigInt.asIntN(64, tw)), $f64_convert_i64(BigInt.asIntN(64, tm)), v + 0, $f64_convert_i64(BigInt.asIntN(64, fw))];
}
function _M0FP38pilotlog4wbda5jsapi11da__compute(elev_ft, altimeter_hundredths, oat_tenths_c) {
  if (!(elev_ft >= -2000 && elev_ft <= 20000) || (!(altimeter_hundredths >= 2500 && altimeter_hundredths <= 3300) || !(oat_tenths_c >= -800 && oat_tenths_c <= 800))) {
    return [-1, 0, 0, 0];
  }
  const _p = BigInt.asUintN(64, BigInt(elev_ft));
  const _p$2 = BigInt.asUintN(64, BigInt(altimeter_hundredths));
  const pa = BigInt.asUintN(64, _p + BigInt.asUintN(64, BigInt.asUintN(64, 2992n - _p$2) * 10n));
  const _p$3 = BigInt.asUintN(64, BigInt(oat_tenths_c));
  const dev = BigInt.asUintN(64, BigInt.asUintN(64, BigInt.asUintN(64, 50n * _p$3) - 7500n) + pa);
  const da = _M0FP38pilotlog4wbda6kernel23density__altitude__x100(pa, BigInt.asUintN(64, BigInt(oat_tenths_c)));
  return [1, $f64_convert_i64(BigInt.asIntN(64, pa)), $f64_convert_i64(BigInt.asIntN(64, dev)), $f64_convert_i64(BigInt.asIntN(64, da))];
}
export { _M0FP38pilotlog4wbda5jsapi15kernel__version as kernel_version, _M0FP38pilotlog4wbda5jsapi12wb__evaluate as wb_evaluate, _M0FP38pilotlog4wbda5jsapi11da__compute as da_compute }
