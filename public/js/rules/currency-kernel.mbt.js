function $make_array_len_and_init(a, b) {
  const arr = new Array(a);
  arr.fill(b);
  return arr;
}
function $oob() {
  throw new Error("Index out of bounds");
}
function _M0FP38pilotlog5rules8currency12prefix__sums(a) {
  const p = $make_array_len_and_init(92, 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 91) {
      const _tmp$2 = k + 1 | 0;
      if (_tmp$2 >>> 0 < p.length) {
        p[_tmp$2] = (k >>> 0 < p.length ? p[k] : $oob()) + (k >>> 0 < a.length ? a[k] : $oob()) | 0;
      } else {
        $oob();
      }
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return p;
}
function _M0FP38pilotlog5rules8currency20landings__in__window(a, p) {
  let acc = 0;
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 91) {
      acc = acc + (k >>> 0 < a.length ? a[k] : $oob()) | 0;
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return acc;
}
function _M0FP38pilotlog5rules8currency18third__recent__age(p) {
  let g = -1;
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 91) {
      let _tmp$2;
      if (g === -1) {
        const _tmp$3 = k + 1 | 0;
        _tmp$2 = (_tmp$3 >>> 0 < p.length ? p[_tmp$3] : $oob()) >= 3;
      } else {
        _tmp$2 = false;
      }
      if (_tmp$2) {
        g = k;
      }
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return g;
}
function _M0FP38pilotlog5rules5jsapi15kernel__version() {
  return "pilotlog-rules-currency/0.1.0";
}
function _M0FP38pilotlog5rules5jsapi14currency__eval(buckets, today) {
  const invalid = [-1, 0, -1, -1, -1, 0];
  if (buckets.length !== 91 || (today < 0 || today > 2000000)) {
    return invalid;
  }
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < 91) {
      if ((i >>> 0 < buckets.length ? buckets[i] : $oob()) < 0 || (i >>> 0 < buckets.length ? buckets[i] : $oob()) > 10000) {
        return invalid;
      }
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const p = _M0FP38pilotlog5rules8currency12prefix__sums(buckets);
  const count = _M0FP38pilotlog5rules8currency20landings__in__window(buckets, p);
  const g = _M0FP38pilotlog5rules8currency18third__recent__age(p);
  const status = count < 3 ? 0 : g < 76 ? 2 : 1;
  const needed = count >= 3 ? 0 : 3 - count | 0;
  return g < 0 ? [status, count, -1, -1, -1, needed] : [status, count, g, 90 - g | 0, (today - g | 0) + 90 | 0, needed];
}
export { _M0FP38pilotlog5rules5jsapi15kernel__version as kernel_version, _M0FP38pilotlog5rules5jsapi14currency__eval as currency_eval }
