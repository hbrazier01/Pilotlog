function $make_array_len_and_init(a, b) {
  const arr = new Array(a);
  arr.fill(b);
  return arr;
}
function $oob() {
  throw new Error("Index out of bounds");
}
function _M0FP38pilotlog5rules3acs11prefix__ind(a, v) {
  const p = $make_array_len_and_init(65, 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
      const _tmp$2 = k + 1 | 0;
      if (_tmp$2 >>> 0 < p.length) {
        p[_tmp$2] = (k >>> 0 < p.length ? p[k] : $oob()) + ((k >>> 0 < a.length ? a[k] : $oob()) === v ? 1 : 0) | 0;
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
function _M0FP38pilotlog5rules3acs16lemma__partition(a, p0, p1, p2) {
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
      _tmp = k + 1 | 0;
      continue;
    } else {
      return;
    }
  }
}
function _M0FP38pilotlog5rules3acs12lemma__range(a, p, v, lo, hi) {
  let _tmp = lo;
  while (true) {
    const k = _tmp;
    if (k < hi) {
      _tmp = k + 1 | 0;
      continue;
    } else {
      return;
    }
  }
}
function _M0FP38pilotlog5rules3acs14area__complete(a, p2, lo, hi) {
  let _tmp = lo;
  while (true) {
    const k = _tmp;
    if (k < hi) {
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return ((hi >>> 0 < p2.length ? p2[hi] : $oob()) - (lo >>> 0 < p2.length ? p2[lo] : $oob()) | 0) === (hi - lo | 0) ? 1 : 0;
}
function _M0FP38pilotlog5rules3acs10ratio__pct(c, t) {
  return c >= t ? 100 : ((Math.imul(200, c) | 0) + t | 0) / (Math.imul(2, t) | 0) | 0;
}
function _M0FP38pilotlog5rules3acs10area__slot(marks, p0, p1, p2, lo, hi) {
  _M0FP38pilotlog5rules3acs12lemma__range(marks, p0, 0, lo, hi);
  _M0FP38pilotlog5rules3acs12lemma__range(marks, p1, 1, lo, hi);
  _M0FP38pilotlog5rules3acs12lemma__range(marks, p2, 2, lo, hi);
  const comp = _M0FP38pilotlog5rules3acs14area__complete(marks, p2, lo, hi);
  const c2 = (hi >>> 0 < p2.length ? p2[hi] : $oob()) - (lo >>> 0 < p2.length ? p2[lo] : $oob()) | 0;
  const c1 = (hi >>> 0 < p1.length ? p1[hi] : $oob()) - (lo >>> 0 < p1.length ? p1[lo] : $oob()) | 0;
  const r = $make_array_len_and_init(5, 0);
  if (0 >>> 0 < r.length) {
    r[0] = c2;
  } else {
    $oob();
  }
  if (1 >>> 0 < r.length) {
    r[1] = c1;
  } else {
    $oob();
  }
  if (2 >>> 0 < r.length) {
    r[2] = hi - lo | 0;
  } else {
    $oob();
  }
  if (3 >>> 0 < r.length) {
    r[3] = comp;
  } else {
    $oob();
  }
  if (4 >>> 0 < r.length) {
    r[4] = _M0FP38pilotlog5rules3acs10ratio__pct(c2, hi - lo | 0);
  } else {
    $oob();
  }
  return r;
}
function _M0FP38pilotlog5rules3acs12checked__acs(marks, starts, na) {
  const p0 = _M0FP38pilotlog5rules3acs11prefix__ind(marks, 0);
  const p1 = _M0FP38pilotlog5rules3acs11prefix__ind(marks, 1);
  const p2 = _M0FP38pilotlog5rules3acs11prefix__ind(marks, 2);
  _M0FP38pilotlog5rules3acs16lemma__partition(marks, p0, p1, p2);
  const nt = na >>> 0 < starts.length ? starts[na] : $oob();
  const out = $make_array_len_and_init(86, 0);
  if (0 >>> 0 < out.length) {
    out[0] = nt >>> 0 < p0.length ? p0[nt] : $oob();
  } else {
    $oob();
  }
  if (1 >>> 0 < out.length) {
    out[1] = nt >>> 0 < p1.length ? p1[nt] : $oob();
  } else {
    $oob();
  }
  if (2 >>> 0 < out.length) {
    out[2] = nt >>> 0 < p2.length ? p2[nt] : $oob();
  } else {
    $oob();
  }
  if (3 >>> 0 < out.length) {
    out[3] = nt;
  } else {
    $oob();
  }
  if (4 >>> 0 < out.length) {
    out[4] = _M0FP38pilotlog5rules3acs10ratio__pct(nt >>> 0 < p2.length ? p2[nt] : $oob(), nt);
  } else {
    $oob();
  }
  let _tmp = 0;
  while (true) {
    const a = _tmp;
    if (a < na) {
      const _tmp$2 = a >>> 0 < starts.length ? starts[a] : $oob();
      const _tmp$3 = a + 1 | 0;
      const s = _M0FP38pilotlog5rules3acs10area__slot(marks, p0, p1, p2, _tmp$2, _tmp$3 >>> 0 < starts.length ? starts[_tmp$3] : $oob());
      const _tmp$4 = 6 + a | 0;
      if (_tmp$4 >>> 0 < out.length) {
        out[_tmp$4] = 0 >>> 0 < s.length ? s[0] : $oob();
      } else {
        $oob();
      }
      const _tmp$5 = 22 + a | 0;
      if (_tmp$5 >>> 0 < out.length) {
        out[_tmp$5] = 1 >>> 0 < s.length ? s[1] : $oob();
      } else {
        $oob();
      }
      const _tmp$6 = 38 + a | 0;
      if (_tmp$6 >>> 0 < out.length) {
        out[_tmp$6] = 2 >>> 0 < s.length ? s[2] : $oob();
      } else {
        $oob();
      }
      const _tmp$7 = 54 + a | 0;
      if (_tmp$7 >>> 0 < out.length) {
        out[_tmp$7] = 3 >>> 0 < s.length ? s[3] : $oob();
      } else {
        $oob();
      }
      const _tmp$8 = 70 + a | 0;
      if (_tmp$8 >>> 0 < out.length) {
        out[_tmp$8] = 4 >>> 0 < s.length ? s[4] : $oob();
      } else {
        $oob();
      }
      _tmp = a + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  let ncomp = 0;
  let _tmp$2 = 0;
  while (true) {
    const a = _tmp$2;
    if (a < na) {
      const _tmp$3 = 54 + a | 0;
      if ((_tmp$3 >>> 0 < out.length ? out[_tmp$3] : $oob()) === 1) {
        ncomp = ncomp + 1 | 0;
      }
      _tmp$2 = a + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  if (5 >>> 0 < out.length) {
    out[5] = ncomp;
  } else {
    $oob();
  }
  return out;
}
function _M0FP38pilotlog5rules3acs13mask__figures(vals, sel) {
  const out = $make_array_len_and_init(86, 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 86) {
      if ((k >>> 0 < sel.length ? sel[k] : $oob()) === 1) {
        if (k >>> 0 < out.length) {
          out[k] = k >>> 0 < vals.length ? vals[k] : $oob();
        } else {
          $oob();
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
function _M0FP38pilotlog5rules10jsapi__acs15kernel__version() {
  return "pilotlog-rules-acs/0.1.0";
}
function _M0FP38pilotlog5rules10jsapi__acs9acs__eval(marks, starts, na) {
  const invalid = $make_array_len_and_init(87, 0);
  if (0 >>> 0 < invalid.length) {
    invalid[0] = -1;
  } else {
    $oob();
  }
  if (marks.length !== 64 || (starts.length !== 17 || (na < 1 || na > 16))) {
    return invalid;
  }
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < 64) {
      if ((i >>> 0 < marks.length ? marks[i] : $oob()) < 0 || (i >>> 0 < marks.length ? marks[i] : $oob()) > 2) {
        return invalid;
      }
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  if ((0 >>> 0 < starts.length ? starts[0] : $oob()) !== 0 || ((na >>> 0 < starts.length ? starts[na] : $oob()) < 1 || (na >>> 0 < starts.length ? starts[na] : $oob()) > 64)) {
    return invalid;
  }
  let _tmp$2 = 0;
  while (true) {
    const i = _tmp$2;
    if (i <= na) {
      if ((i >>> 0 < starts.length ? starts[i] : $oob()) < 0 || (i >>> 0 < starts.length ? starts[i] : $oob()) > 64) {
        return invalid;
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
    if (i < na) {
      const _tmp$4 = i >>> 0 < starts.length ? starts[i] : $oob();
      const _tmp$5 = i + 1 | 0;
      if (_tmp$4 >= (_tmp$5 >>> 0 < starts.length ? starts[_tmp$5] : $oob())) {
        return invalid;
      }
      _tmp$3 = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const figs = _M0FP38pilotlog5rules3acs12checked__acs(marks, starts, na);
  const out = $make_array_len_and_init(87, 0);
  if (0 >>> 0 < out.length) {
    out[0] = 1;
  } else {
    $oob();
  }
  let _tmp$4 = 0;
  while (true) {
    const i = _tmp$4;
    if (i < 86) {
      const _tmp$5 = 1 + i | 0;
      if (_tmp$5 >>> 0 < out.length) {
        out[_tmp$5] = i >>> 0 < figs.length ? figs[i] : $oob();
      } else {
        $oob();
      }
      _tmp$4 = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return out;
}
function _M0FP38pilotlog5rules10jsapi__acs9acs__mask(vals, sel) {
  const invalid = $make_array_len_and_init(87, 0);
  if (0 >>> 0 < invalid.length) {
    invalid[0] = -1;
  } else {
    $oob();
  }
  if (vals.length !== 86 || sel.length !== 86) {
    return invalid;
  }
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < 86) {
      if ((i >>> 0 < sel.length ? sel[i] : $oob()) < 0 || ((i >>> 0 < sel.length ? sel[i] : $oob()) > 1 || ((i >>> 0 < vals.length ? vals[i] : $oob()) < 0 || (i >>> 0 < vals.length ? vals[i] : $oob()) > 1000000))) {
        return invalid;
      }
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const m = _M0FP38pilotlog5rules3acs13mask__figures(vals, sel);
  const out = $make_array_len_and_init(87, 0);
  if (0 >>> 0 < out.length) {
    out[0] = 1;
  } else {
    $oob();
  }
  let _tmp$2 = 0;
  while (true) {
    const i = _tmp$2;
    if (i < 86) {
      const _tmp$3 = 1 + i | 0;
      if (_tmp$3 >>> 0 < out.length) {
        out[_tmp$3] = i >>> 0 < m.length ? m[i] : $oob();
      } else {
        $oob();
      }
      _tmp$2 = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return out;
}
export { _M0FP38pilotlog5rules10jsapi__acs15kernel__version as kernel_version, _M0FP38pilotlog5rules10jsapi__acs9acs__eval as acs_eval, _M0FP38pilotlog5rules10jsapi__acs9acs__mask as acs_mask }
