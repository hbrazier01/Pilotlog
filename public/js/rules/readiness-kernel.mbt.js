function $make_array_len_and_init(a, b) {
  const arr = new Array(a);
  arr.fill(b);
  return arr;
}
function $oob() {
  throw new Error("Index out of bounds");
}
function _M0FP38pilotlog5rules5ready7pct__of(c, t) {
  return c >= t ? 100 : ((Math.imul(200, c) | 0) + t | 0) / (Math.imul(2, t) | 0) | 0;
}
function _M0FP38pilotlog5rules5ready8training(total) {
  const r = $make_array_len_and_init(3, 0);
  if (0 >>> 0 < r.length) {
    r[0] = total >= 400 ? 2 : 1;
  } else {
    $oob();
  }
  if (1 >>> 0 < r.length) {
    r[1] = _M0FP38pilotlog5rules5ready7pct__of(total, 400);
  } else {
    $oob();
  }
  if (2 >>> 0 < r.length) {
    r[2] = total >= 400 ? 0 : 400 - total | 0;
  } else {
    $oob();
  }
  return r;
}
function _M0FP38pilotlog5rules5ready15required__hours(dual, solo, xc) {
  const r = $make_array_len_and_init(5, 0);
  if (1 >>> 0 < r.length) {
    r[1] = dual >= 200 ? 0 : 200 - dual | 0;
  } else {
    $oob();
  }
  if (2 >>> 0 < r.length) {
    r[2] = solo >= 100 ? 0 : 100 - solo | 0;
  } else {
    $oob();
  }
  if (3 >>> 0 < r.length) {
    r[3] = xc >= 30 ? 0 : 30 - xc | 0;
  } else {
    $oob();
  }
  if (0 >>> 0 < r.length) {
    r[0] = dual >= 200 && (solo >= 100 && xc >= 30) ? 2 : 1;
  } else {
    $oob();
  }
  if (4 >>> 0 < r.length) {
    r[4] = dual < 200 ? 0 : solo < 100 ? 1 : xc < 30 ? 2 : -1;
  } else {
    $oob();
  }
  return r;
}
function _M0FP38pilotlog5rules5ready11solo__ready(total, landings) {
  const r = $make_array_len_and_init(3, 0);
  if (0 >>> 0 < r.length) {
    r[0] = total >= 150 && landings >= 10 ? 2 : 1;
  } else {
    $oob();
  }
  if (1 >>> 0 < r.length) {
    r[1] = total >= 150 ? 0 : 150 - total | 0;
  } else {
    $oob();
  }
  if (2 >>> 0 < r.length) {
    r[2] = landings >= 10 ? 0 : 10 - landings | 0;
  } else {
    $oob();
  }
  return r;
}
function _M0FP38pilotlog5rules5ready9phase__of(p, total) {
  const r = $make_array_len_and_init(2, 0);
  if (0 >>> 0 < r.length) {
    r[0] = p !== 0 && total < 400 ? 0 : p;
  } else {
    $oob();
  }
  if (1 >>> 0 < r.length) {
    r[1] = (0 >>> 0 < r.length ? r[0] : $oob()) === 6 ? 0 : 0 >>> 0 < r.length ? r[0] : $oob();
  } else {
    $oob();
  }
  return r;
}
function _M0FP38pilotlog5rules5ready12cand__counts(a, sb, pb, t, b, n) {
  const r = $make_array_len_and_init(6, 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < n) {
      const _tmp$2 = (b + 1 | 0) + k | 0;
      const d = _tmp$2 >>> 0 < t.length ? t[_tmp$2] : $oob();
      const _tmp$3 = k + 1 | 0;
      const _tmp$4 = k >>> 0 < r.length ? r[k] : $oob();
      let _tmp$5;
      let _tmp$6;
      const _tmp$7 = sb + d | 0;
      if ((_tmp$7 >>> 0 < a.length ? a[_tmp$7] : $oob()) !== 2) {
        const _tmp$8 = pb + d | 0;
        _tmp$6 = (_tmp$8 >>> 0 < a.length ? a[_tmp$8] : $oob()) !== 3;
      } else {
        _tmp$6 = false;
      }
      if (_tmp$6) {
        _tmp$5 = 1;
      } else {
        _tmp$5 = 0;
      }
      if (_tmp$3 >>> 0 < r.length) {
        r[_tmp$3] = _tmp$4 + _tmp$5 | 0;
      } else {
        $oob();
      }
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return r;
}
function _M0FP38pilotlog5rules5ready10pick__slot(a, sb, pb, t, b, n) {
  let best = -1;
  let br = 4;
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < n) {
      const _tmp$2 = (b + 1 | 0) + k | 0;
      const d = _tmp$2 >>> 0 < t.length ? t[_tmp$2] : $oob();
      let _tmp$3;
      const _tmp$4 = sb + d | 0;
      if ((_tmp$4 >>> 0 < a.length ? a[_tmp$4] : $oob()) !== 2) {
        let _tmp$5;
        const _tmp$6 = pb + d | 0;
        if ((_tmp$6 >>> 0 < a.length ? a[_tmp$6] : $oob()) !== 3) {
          let _tmp$7;
          if (best === -1) {
            _tmp$7 = true;
          } else {
            const _tmp$8 = pb + d | 0;
            _tmp$7 = (_tmp$8 >>> 0 < a.length ? a[_tmp$8] : $oob()) < br;
          }
          _tmp$5 = _tmp$7;
        } else {
          _tmp$5 = false;
        }
        _tmp$3 = _tmp$5;
      } else {
        _tmp$3 = false;
      }
      if (_tmp$3) {
        best = k;
        const _tmp$5 = pb + d | 0;
        br = _tmp$5 >>> 0 < a.length ? a[_tmp$5] : $oob();
      }
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return best;
}
function _M0FP38pilotlog5rules5ready9dom__prio(i, st, d) {
  if (d <= 1) {
    return st === 2 ? 3 : st === 1 ? 1 : 0;
  } else {
    if (d >= 7 && d <= 9) {
      return st === 2 ? 3 : 1;
    } else {
      const _tmp = 19 + d | 0;
      return _tmp >>> 0 < i.length ? i[_tmp] : $oob();
    }
  }
}
function _M0FP38pilotlog5rules5ready11dom__status(i, s7, s8, s9, d) {
  if (d === 0) {
    return 6 >>> 0 < i.length ? i[6] : $oob();
  } else {
    if (d === 1) {
      return 7 >>> 0 < i.length ? i[7] : $oob();
    } else {
      if (d === 7) {
        return s7;
      } else {
        if (d === 8) {
          return s8;
        } else {
          if (d === 9) {
            return s9;
          } else {
            const _tmp = 8 + d | 0;
            return _tmp >>> 0 < i.length ? i[_tmp] : $oob();
          }
        }
      }
    }
  }
}
function _M0FP38pilotlog5rules5ready12status__prio(i, s7, s8, s9) {
  const r = $make_array_len_and_init(22, 0);
  let _tmp = 0;
  while (true) {
    const d = _tmp;
    if (d < 11) {
      const st = _M0FP38pilotlog5rules5ready11dom__status(i, s7, s8, s9, d);
      if (d >>> 0 < r.length) {
        r[d] = st;
      } else {
        $oob();
      }
      const _tmp$2 = 11 + d | 0;
      if (_tmp$2 >>> 0 < r.length) {
        r[_tmp$2] = _M0FP38pilotlog5rules5ready9dom__prio(i, st, d);
      } else {
        $oob();
      }
      _tmp = d + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return r;
}
function _M0FP38pilotlog5rules5ready5gates(met, tot, prof, tasks, s7, s8, s9) {
  const r = $make_array_len_and_init(5, 0);
  if (0 >>> 0 < r.length) {
    r[0] = tot > 0 && met >= tot ? 1 : 0;
  } else {
    $oob();
  }
  if (1 >>> 0 < r.length) {
    r[1] = tasks > 0 && prof >= tasks ? 1 : 0;
  } else {
    $oob();
  }
  if (2 >>> 0 < r.length) {
    r[2] = s7 === 2 && (s8 === 2 && s9 === 2) ? 1 : 0;
  } else {
    $oob();
  }
  if (3 >>> 0 < r.length) {
    r[3] = ((0 >>> 0 < r.length ? r[0] : $oob()) + (1 >>> 0 < r.length ? r[1] : $oob()) | 0) + (2 >>> 0 < r.length ? r[2] : $oob()) | 0;
  } else {
    $oob();
  }
  if (4 >>> 0 < r.length) {
    r[4] = (0 >>> 0 < r.length ? r[0] : $oob()) === 1 && ((1 >>> 0 < r.length ? r[1] : $oob()) === 1 && (2 >>> 0 < r.length ? r[2] : $oob()) === 1) ? 1 : 0;
  } else {
    $oob();
  }
  return r;
}
function _M0FP38pilotlog5rules5ready4pack(hd, sp, fg, tl, g, c) {
  const r = $make_array_len_and_init(47, 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 3) {
      if (k >>> 0 < r.length) {
        r[k] = k >>> 0 < hd.length ? hd[k] : $oob();
      } else {
        $oob();
      }
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  let _tmp$2 = 0;
  while (true) {
    const k = _tmp$2;
    if (k < 22) {
      const _tmp$3 = 3 + k | 0;
      if (_tmp$3 >>> 0 < r.length) {
        r[_tmp$3] = k >>> 0 < sp.length ? sp[k] : $oob();
      } else {
        $oob();
      }
      _tmp$2 = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  let _tmp$3 = 0;
  while (true) {
    const k = _tmp$3;
    if (k < 8) {
      const _tmp$4 = 25 + k | 0;
      if (_tmp$4 >>> 0 < r.length) {
        r[_tmp$4] = k >>> 0 < fg.length ? fg[k] : $oob();
      } else {
        $oob();
      }
      _tmp$3 = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  let _tmp$4 = 0;
  while (true) {
    const k = _tmp$4;
    if (k < 3) {
      const _tmp$5 = 33 + k | 0;
      if (_tmp$5 >>> 0 < r.length) {
        r[_tmp$5] = k >>> 0 < tl.length ? tl[k] : $oob();
      } else {
        $oob();
      }
      _tmp$4 = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  let _tmp$5 = 0;
  while (true) {
    const k = _tmp$5;
    if (k < 5) {
      const _tmp$6 = 36 + k | 0;
      if (_tmp$6 >>> 0 < r.length) {
        r[_tmp$6] = k >>> 0 < g.length ? g[k] : $oob();
      } else {
        $oob();
      }
      _tmp$5 = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  let _tmp$6 = 0;
  while (true) {
    const k = _tmp$6;
    if (k < 6) {
      const _tmp$7 = 41 + k | 0;
      if (_tmp$7 >>> 0 < r.length) {
        r[_tmp$7] = k >>> 0 < c.length ? c[k] : $oob();
      } else {
        $oob();
      }
      _tmp$6 = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return r;
}
function _M0FP38pilotlog5rules5ready8assemble(t, ph, n, a, k, c, fg, g) {
  const b = Math.imul(6, 1 >>> 0 < ph.length ? ph[1] : $oob()) | 0;
  let dom;
  if (k >= 0) {
    const _tmp = (b + 1 | 0) + k | 0;
    dom = _tmp >>> 0 < t.length ? t[_tmp] : $oob();
  } else {
    dom = -1;
  }
  const _p = 0 >>> 0 < ph.length ? ph[0] : $oob();
  const _p$2 = 1 >>> 0 < ph.length ? ph[1] : $oob();
  const _p$3 = $make_array_len_and_init(3, 0);
  if (0 >>> 0 < _p$3.length) {
    _p$3[0] = _p;
  } else {
    $oob();
  }
  if (1 >>> 0 < _p$3.length) {
    _p$3[1] = _p$2;
  } else {
    $oob();
  }
  if (2 >>> 0 < _p$3.length) {
    _p$3[2] = n;
  } else {
    $oob();
  }
  const _p$4 = n >>> 0 < c.length ? c[n] : $oob();
  const _p$5 = $make_array_len_and_init(3, 0);
  if (0 >>> 0 < _p$5.length) {
    _p$5[0] = _p$4;
  } else {
    $oob();
  }
  if (1 >>> 0 < _p$5.length) {
    _p$5[1] = k;
  } else {
    $oob();
  }
  if (2 >>> 0 < _p$5.length) {
    _p$5[2] = dom;
  } else {
    $oob();
  }
  const p = _M0FP38pilotlog5rules5ready4pack(_p$3, a, fg, _p$5, g, c);
  Math.imul(6, 1 >>> 0 < p.length ? p[1] : $oob()) | 0;
  2 >>> 0 < p.length ? p[2] : $oob();
  34 >>> 0 < p.length ? p[34] : $oob();
  1 >>> 0 < ph.length ? ph[1] : $oob();
  1 >>> 0 < p.length ? p[1] : $oob();
  return p;
}
function _M0FP38pilotlog5rules5ready5figs8(tr, rq, sv) {
  const r = $make_array_len_and_init(8, 0);
  if (0 >>> 0 < r.length) {
    r[0] = 1 >>> 0 < tr.length ? tr[1] : $oob();
  } else {
    $oob();
  }
  if (1 >>> 0 < r.length) {
    r[1] = 2 >>> 0 < tr.length ? tr[2] : $oob();
  } else {
    $oob();
  }
  if (2 >>> 0 < r.length) {
    r[2] = 1 >>> 0 < rq.length ? rq[1] : $oob();
  } else {
    $oob();
  }
  if (3 >>> 0 < r.length) {
    r[3] = 2 >>> 0 < rq.length ? rq[2] : $oob();
  } else {
    $oob();
  }
  if (4 >>> 0 < r.length) {
    r[4] = 3 >>> 0 < rq.length ? rq[3] : $oob();
  } else {
    $oob();
  }
  if (5 >>> 0 < r.length) {
    r[5] = 4 >>> 0 < rq.length ? rq[4] : $oob();
  } else {
    $oob();
  }
  if (6 >>> 0 < r.length) {
    r[6] = 1 >>> 0 < sv.length ? sv[1] : $oob();
  } else {
    $oob();
  }
  if (7 >>> 0 < r.length) {
    r[7] = 2 >>> 0 < sv.length ? sv[2] : $oob();
  } else {
    $oob();
  }
  return r;
}
function _M0FP38pilotlog5rules5ready14checked__ready(i, t) {
  const ph = _M0FP38pilotlog5rules5ready9phase__of(0 >>> 0 < i.length ? i[0] : $oob(), 1 >>> 0 < i.length ? i[1] : $oob());
  const b = Math.imul(6, 1 >>> 0 < ph.length ? ph[1] : $oob()) | 0;
  const _p = 1 >>> 0 < ph.length ? ph[1] : $oob();
  const _tmp = Math.imul(6, _p) | 0;
  const n = _tmp >>> 0 < t.length ? t[_tmp] : $oob();
  const tr = _M0FP38pilotlog5rules5ready8training(1 >>> 0 < i.length ? i[1] : $oob());
  const rq = _M0FP38pilotlog5rules5ready15required__hours(2 >>> 0 < i.length ? i[2] : $oob(), 3 >>> 0 < i.length ? i[3] : $oob(), 4 >>> 0 < i.length ? i[4] : $oob());
  const sv = _M0FP38pilotlog5rules5ready11solo__ready(1 >>> 0 < i.length ? i[1] : $oob(), 5 >>> 0 < i.length ? i[5] : $oob());
  const a = _M0FP38pilotlog5rules5ready12status__prio(i, 0 >>> 0 < tr.length ? tr[0] : $oob(), 0 >>> 0 < rq.length ? rq[0] : $oob(), 0 >>> 0 < sv.length ? sv[0] : $oob());
  const k = _M0FP38pilotlog5rules5ready10pick__slot(a, 0, 11, t, b, n);
  const c = _M0FP38pilotlog5rules5ready12cand__counts(a, 0, 11, t, b, n);
  const g = _M0FP38pilotlog5rules5ready5gates(30 >>> 0 < i.length ? i[30] : $oob(), 31 >>> 0 < i.length ? i[31] : $oob(), 32 >>> 0 < i.length ? i[32] : $oob(), 33 >>> 0 < i.length ? i[33] : $oob(), 0 >>> 0 < tr.length ? tr[0] : $oob(), 0 >>> 0 < rq.length ? rq[0] : $oob(), 0 >>> 0 < sv.length ? sv[0] : $oob());
  return _M0FP38pilotlog5rules5ready8assemble(t, ph, n, a, k, c, _M0FP38pilotlog5rules5ready5figs8(tr, rq, sv), g);
}
function _M0FP38pilotlog5rules12jsapi__ready15kernel__version() {
  return "pilotlog-rules-readiness/0.1.0";
}
function _M0FP38pilotlog5rules12jsapi__ready11ready__eval(inputs, table) {
  const invalid = $make_array_len_and_init(48, 0);
  if (0 >>> 0 < invalid.length) {
    invalid[0] = -1;
  } else {
    $oob();
  }
  if (inputs.length !== 34 || table.length !== 36) {
    return invalid;
  }
  if ((0 >>> 0 < inputs.length ? inputs[0] : $oob()) < 0 || (0 >>> 0 < inputs.length ? inputs[0] : $oob()) > 6) {
    return invalid;
  }
  let _tmp = 1;
  while (true) {
    const k = _tmp;
    if (k <= 5) {
      if ((k >>> 0 < inputs.length ? inputs[k] : $oob()) < 0 || (k >>> 0 < inputs.length ? inputs[k] : $oob()) > 100000000) {
        return invalid;
      }
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  let _tmp$2 = 6;
  while (true) {
    const k = _tmp$2;
    if (k <= 18) {
      if ((k >>> 0 < inputs.length ? inputs[k] : $oob()) < 0 || (k >>> 0 < inputs.length ? inputs[k] : $oob()) > 2) {
        return invalid;
      }
      _tmp$2 = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  let _tmp$3 = 19;
  while (true) {
    const k = _tmp$3;
    if (k <= 29) {
      if ((k >>> 0 < inputs.length ? inputs[k] : $oob()) < 0 || (k >>> 0 < inputs.length ? inputs[k] : $oob()) > 3) {
        return invalid;
      }
      _tmp$3 = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  if ((30 >>> 0 < inputs.length ? inputs[30] : $oob()) < 0 || ((30 >>> 0 < inputs.length ? inputs[30] : $oob()) > (31 >>> 0 < inputs.length ? inputs[31] : $oob()) || (31 >>> 0 < inputs.length ? inputs[31] : $oob()) > 1000)) {
    return invalid;
  }
  if ((32 >>> 0 < inputs.length ? inputs[32] : $oob()) < 0 || ((32 >>> 0 < inputs.length ? inputs[32] : $oob()) > (33 >>> 0 < inputs.length ? inputs[33] : $oob()) || (33 >>> 0 < inputs.length ? inputs[33] : $oob()) > 64)) {
    return invalid;
  }
  let _tmp$4 = 0;
  while (true) {
    const k = _tmp$4;
    if (k < 36) {
      if ((k >>> 0 < table.length ? table[k] : $oob()) < 0 || (k >>> 0 < table.length ? table[k] : $oob()) > 10) {
        return invalid;
      }
      _tmp$4 = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  let _tmp$5 = 0;
  while (true) {
    const r = _tmp$5;
    if (r < 6) {
      let _tmp$6;
      const _tmp$7 = Math.imul(6, r) | 0;
      if ((_tmp$7 >>> 0 < table.length ? table[_tmp$7] : $oob()) < 1) {
        _tmp$6 = true;
      } else {
        const _tmp$8 = Math.imul(6, r) | 0;
        _tmp$6 = (_tmp$8 >>> 0 < table.length ? table[_tmp$8] : $oob()) > 5;
      }
      if (_tmp$6) {
        return invalid;
      }
      _tmp$5 = r + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const figs = _M0FP38pilotlog5rules5ready14checked__ready(inputs, table);
  const out = $make_array_len_and_init(48, 0);
  if (0 >>> 0 < out.length) {
    out[0] = 1;
  } else {
    $oob();
  }
  let _tmp$6 = 0;
  while (true) {
    const k = _tmp$6;
    if (k < 47) {
      const _tmp$7 = 1 + k | 0;
      if (_tmp$7 >>> 0 < out.length) {
        out[_tmp$7] = k >>> 0 < figs.length ? figs[k] : $oob();
      } else {
        $oob();
      }
      _tmp$6 = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return out;
}
export { _M0FP38pilotlog5rules12jsapi__ready15kernel__version as kernel_version, _M0FP38pilotlog5rules12jsapi__ready11ready__eval as ready_eval }
