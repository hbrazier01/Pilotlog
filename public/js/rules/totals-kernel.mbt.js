function $make_array_len_and_init(a, b) {
  const arr = new Array(a);
  arr.fill(b);
  return arr;
}
function $oob() {
  throw new Error("Index out of bounds");
}
function _M0FP38pilotlog5rules6totals8prefix64(a) {
  const p = $make_array_len_and_init(65, 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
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
function _M0FP38pilotlog5rules6totals5sum64(a, p) {
  let acc = 0;
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
      acc = acc + (k >>> 0 < a.length ? a[k] : $oob()) | 0;
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return acc;
}
function _M0FP38pilotlog5rules6totals14first__invalid(t, d, s, p, n, x, ai, si) {
  let bad = -1;
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
      if (bad === -1) {
        if (!(0 <= (k >>> 0 < t.length ? t[k] : $oob()) && ((k >>> 0 < t.length ? t[k] : $oob()) <= 240 && (0 <= (k >>> 0 < d.length ? d[k] : $oob()) && (0 <= (k >>> 0 < s.length ? s[k] : $oob()) && (0 <= (k >>> 0 < p.length ? p[k] : $oob()) && (0 <= (k >>> 0 < n.length ? n[k] : $oob()) && (0 <= (k >>> 0 < x.length ? x[k] : $oob()) && (0 <= (k >>> 0 < ai.length ? ai[k] : $oob()) && (0 <= (k >>> 0 < si.length ? si[k] : $oob()) && (((k >>> 0 < d.length ? d[k] : $oob()) + (k >>> 0 < s.length ? s[k] : $oob()) | 0) <= (k >>> 0 < t.length ? t[k] : $oob()) && ((k >>> 0 < p.length ? p[k] : $oob()) <= (k >>> 0 < t.length ? t[k] : $oob()) && ((k >>> 0 < n.length ? n[k] : $oob()) <= (k >>> 0 < t.length ? t[k] : $oob()) && ((k >>> 0 < x.length ? x[k] : $oob()) <= (k >>> 0 < t.length ? t[k] : $oob()) && ((k >>> 0 < ai.length ? ai[k] : $oob()) + (k >>> 0 < si.length ? si[k] : $oob()) | 0) <= (k >>> 0 < t.length ? t[k] : $oob()))))))))))))))) {
          bad = k;
        }
      }
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return bad;
}
function _M0FP38pilotlog5rules6totals14lemma__sum__le(a, c, pa, pc) {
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
function _M0FP38pilotlog5rules6totals15lemma__sum__le2(a, b, c, pa, pb, pc) {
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
function _M0FP38pilotlog5rules6totals15lemma__sum__cap(a, pa) {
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
function _M0FP38pilotlog5rules6totals14checked__chunk(t, d, s, p, n, x, ai, si) {
  const pt = _M0FP38pilotlog5rules6totals8prefix64(t);
  const pd = _M0FP38pilotlog5rules6totals8prefix64(d);
  const ps = _M0FP38pilotlog5rules6totals8prefix64(s);
  const pp = _M0FP38pilotlog5rules6totals8prefix64(p);
  const pn = _M0FP38pilotlog5rules6totals8prefix64(n);
  const px = _M0FP38pilotlog5rules6totals8prefix64(x);
  const pai = _M0FP38pilotlog5rules6totals8prefix64(ai);
  const psi = _M0FP38pilotlog5rules6totals8prefix64(si);
  _M0FP38pilotlog5rules6totals15lemma__sum__le2(d, s, t, pd, ps, pt);
  _M0FP38pilotlog5rules6totals14lemma__sum__le(p, t, pp, pt);
  _M0FP38pilotlog5rules6totals14lemma__sum__le(n, t, pn, pt);
  _M0FP38pilotlog5rules6totals14lemma__sum__le(x, t, px, pt);
  _M0FP38pilotlog5rules6totals15lemma__sum__le2(ai, si, t, pai, psi, pt);
  _M0FP38pilotlog5rules6totals15lemma__sum__cap(t, pt);
  return [64 >>> 0 < pt.length ? pt[64] : $oob(), 64 >>> 0 < pd.length ? pd[64] : $oob(), 64 >>> 0 < ps.length ? ps[64] : $oob(), 64 >>> 0 < pp.length ? pp[64] : $oob(), 64 >>> 0 < pn.length ? pn[64] : $oob(), 64 >>> 0 < px.length ? px[64] : $oob(), 64 >>> 0 < pai.length ? pai[64] : $oob(), 64 >>> 0 < psi.length ? psi[64] : $oob()];
}
function _M0FP38pilotlog5rules13jsapi__totals15kernel__version() {
  return "pilotlog-rules-totals/0.1.0";
}
function _M0FP38pilotlog5rules13jsapi__totals6column(flat, c) {
  const a = $make_array_len_and_init(64, 0);
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < 64) {
      const _tmp$2 = (Math.imul(c, 64) | 0) + i | 0;
      if (i >>> 0 < a.length) {
        a[i] = _tmp$2 >>> 0 < flat.length ? flat[_tmp$2] : $oob();
      } else {
        $oob();
      }
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return a;
}
function _M0FP38pilotlog5rules13jsapi__totals12totals__eval(flat) {
  const invalid = $make_array_len_and_init(15, 0);
  if (0 >>> 0 < invalid.length) {
    invalid[0] = -1;
  } else {
    $oob();
  }
  if (14 >>> 0 < invalid.length) {
    invalid[14] = -1;
  } else {
    $oob();
  }
  if (flat.length !== 832) {
    return invalid;
  }
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < 832) {
      if ((i >>> 0 < flat.length ? flat[i] : $oob()) < 0 || (i >>> 0 < flat.length ? flat[i] : $oob()) > 1000000) {
        return invalid;
      }
      _tmp = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const t = _M0FP38pilotlog5rules13jsapi__totals6column(flat, 0);
  const d = _M0FP38pilotlog5rules13jsapi__totals6column(flat, 1);
  const s = _M0FP38pilotlog5rules13jsapi__totals6column(flat, 2);
  const p = _M0FP38pilotlog5rules13jsapi__totals6column(flat, 3);
  const n = _M0FP38pilotlog5rules13jsapi__totals6column(flat, 4);
  const x = _M0FP38pilotlog5rules13jsapi__totals6column(flat, 5);
  const ai = _M0FP38pilotlog5rules13jsapi__totals6column(flat, 6);
  const si = _M0FP38pilotlog5rules13jsapi__totals6column(flat, 7);
  const out = $make_array_len_and_init(15, 0);
  if (0 >>> 0 < out.length) {
    out[0] = 1;
  } else {
    $oob();
  }
  const bad = _M0FP38pilotlog5rules6totals14first__invalid(t, d, s, p, n, x, ai, si);
  if (14 >>> 0 < out.length) {
    out[14] = bad;
  } else {
    $oob();
  }
  if (bad === -1) {
    const c = _M0FP38pilotlog5rules6totals14checked__chunk(t, d, s, p, n, x, ai, si);
    let _tmp$2 = 0;
    while (true) {
      const i = _tmp$2;
      if (i < 8) {
        const _tmp$3 = 1 + i | 0;
        if (_tmp$3 >>> 0 < out.length) {
          out[_tmp$3] = i >>> 0 < c.length ? c[i] : $oob();
        } else {
          $oob();
        }
        _tmp$2 = i + 1 | 0;
        continue;
      } else {
        break;
      }
    }
  } else {
    let _tmp$2 = 0;
    while (true) {
      const i = _tmp$2;
      if (i < 8) {
        const a = _M0FP38pilotlog5rules13jsapi__totals6column(flat, i);
        const _tmp$3 = 1 + i | 0;
        if (_tmp$3 >>> 0 < out.length) {
          out[_tmp$3] = _M0FP38pilotlog5rules6totals5sum64(a, _M0FP38pilotlog5rules6totals8prefix64(a));
        } else {
          $oob();
        }
        _tmp$2 = i + 1 | 0;
        continue;
      } else {
        break;
      }
    }
  }
  let _tmp$2 = 8;
  while (true) {
    const i = _tmp$2;
    if (i < 13) {
      const a = _M0FP38pilotlog5rules13jsapi__totals6column(flat, i);
      const _tmp$3 = 1 + i | 0;
      if (_tmp$3 >>> 0 < out.length) {
        out[_tmp$3] = _M0FP38pilotlog5rules6totals5sum64(a, _M0FP38pilotlog5rules6totals8prefix64(a));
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
export { _M0FP38pilotlog5rules13jsapi__totals15kernel__version as kernel_version, _M0FP38pilotlog5rules13jsapi__totals12totals__eval as totals_eval }
