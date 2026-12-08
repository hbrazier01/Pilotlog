function $make_array_len_and_init(a, b) {
  const arr = new Array(a);
  arr.fill(b);
  return arr;
}
function $oob() {
  throw new Error("Index out of bounds");
}
function _M0FP38pilotlog5rules4reqs8prefix64(a) {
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
function _M0FP38pilotlog5rules4reqs11prefix__dxc(d, x) {
  const p = $make_array_len_and_init(65, 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
      const r = (k >>> 0 < d.length ? d[k] : $oob()) > 0 && (k >>> 0 < x.length ? x[k] : $oob()) > 0 ? ((k >>> 0 < x.length ? x[k] : $oob()) <= (k >>> 0 < d.length ? d[k] : $oob()) ? (k >>> 0 < x.length ? x[k] : $oob()) : k >>> 0 < d.length ? d[k] : $oob()) : 0;
      const _tmp$2 = k + 1 | 0;
      if (_tmp$2 >>> 0 < p.length) {
        p[_tmp$2] = (k >>> 0 < p.length ? p[k] : $oob()) + r | 0;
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
function _M0FP38pilotlog5rules4reqs11prefix__sxc(s, x, c) {
  const p = $make_array_len_and_init(65, 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
      const r = (k >>> 0 < s.length ? s[k] : $oob()) > 0 && (k >>> 0 < x.length ? x[k] : $oob()) > 0 ? ((k >>> 0 < x.length ? x[k] : $oob()) <= (k >>> 0 < s.length ? s[k] : $oob()) ? (k >>> 0 < x.length ? x[k] : $oob()) : k >>> 0 < s.length ? s[k] : $oob()) : k >>> 0 < c.length ? c[k] : $oob();
      const _tmp$2 = k + 1 | 0;
      if (_tmp$2 >>> 0 < p.length) {
        p[_tmp$2] = (k >>> 0 < p.length ? p[k] : $oob()) + r | 0;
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
function _M0FP38pilotlog5rules4reqs13prefix__ndual(n, d) {
  const p = $make_array_len_and_init(65, 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
      const r = (k >>> 0 < n.length ? n[k] : $oob()) > 0 && (k >>> 0 < d.length ? d[k] : $oob()) > 0 ? ((k >>> 0 < n.length ? n[k] : $oob()) <= (k >>> 0 < d.length ? d[k] : $oob()) ? (k >>> 0 < n.length ? n[k] : $oob()) : k >>> 0 < d.length ? d[k] : $oob()) : 0;
      const _tmp$2 = k + 1 | 0;
      if (_tmp$2 >>> 0 < p.length) {
        p[_tmp$2] = (k >>> 0 < p.length ? p[k] : $oob()) + r | 0;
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
function _M0FP38pilotlog5rules4reqs13prefix__gate2(c, g1, g2) {
  const p = $make_array_len_and_init(65, 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
      const r = (k >>> 0 < g1.length ? g1[k] : $oob()) > 0 && (k >>> 0 < g2.length ? g2[k] : $oob()) > 0 ? (k >>> 0 < c.length ? c[k] : $oob()) : 0;
      const _tmp$2 = k + 1 | 0;
      if (_tmp$2 >>> 0 < p.length) {
        p[_tmp$2] = (k >>> 0 < p.length ? p[k] : $oob()) + r | 0;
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
function _M0FP38pilotlog5rules4reqs13prefix__gate1(c, g) {
  const p = $make_array_len_and_init(65, 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
      const r = (k >>> 0 < g.length ? g[k] : $oob()) > 0 ? (k >>> 0 < c.length ? c[k] : $oob()) : 0;
      const _tmp$2 = k + 1 | 0;
      if (_tmp$2 >>> 0 < p.length) {
        p[_tmp$2] = (k >>> 0 < p.length ? p[k] : $oob()) + r | 0;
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
function _M0FP38pilotlog5rules4reqs13prefix__instr(ai, si, t) {
  const p = $make_array_len_and_init(65, 0);
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
      const s2 = (k >>> 0 < ai.length ? ai[k] : $oob()) + (k >>> 0 < si.length ? si[k] : $oob()) | 0;
      const r = (k >>> 0 < t.length ? t[k] : $oob()) > 0 && s2 > (k >>> 0 < t.length ? t[k] : $oob()) ? (k >>> 0 < t.length ? t[k] : $oob()) : s2;
      const _tmp$2 = k + 1 | 0;
      if (_tmp$2 >>> 0 < p.length) {
        p[_tmp$2] = (k >>> 0 < p.length ? p[k] : $oob()) + r | 0;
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
function _M0FP38pilotlog5rules4reqs19lemma__inc__le__col(pa, c, pc) {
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
function _M0FP38pilotlog5rules4reqs20lemma__inc__le__col2(pa, c1, c2, p1, p2) {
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
function _M0FP38pilotlog5rules4reqs14checked__chunk(t, d, s, x, c, n, ai, si, nto, nfs, twr, prep) {
  const pt = _M0FP38pilotlog5rules4reqs8prefix64(t);
  const pd = _M0FP38pilotlog5rules4reqs8prefix64(d);
  const ps = _M0FP38pilotlog5rules4reqs8prefix64(s);
  const px = _M0FP38pilotlog5rules4reqs8prefix64(x);
  const pc = _M0FP38pilotlog5rules4reqs8prefix64(c);
  const pn = _M0FP38pilotlog5rules4reqs8prefix64(n);
  const pai = _M0FP38pilotlog5rules4reqs8prefix64(ai);
  const psi = _M0FP38pilotlog5rules4reqs8prefix64(si);
  const pnto = _M0FP38pilotlog5rules4reqs8prefix64(nto);
  const pnfs = _M0FP38pilotlog5rules4reqs8prefix64(nfs);
  const ptwr = _M0FP38pilotlog5rules4reqs8prefix64(twr);
  const pprep = _M0FP38pilotlog5rules4reqs8prefix64(prep);
  const qdxc = _M0FP38pilotlog5rules4reqs11prefix__dxc(d, x);
  const qsxc = _M0FP38pilotlog5rules4reqs11prefix__sxc(s, x, c);
  const qnd = _M0FP38pilotlog5rules4reqs13prefix__ndual(n, d);
  const qnto = _M0FP38pilotlog5rules4reqs13prefix__gate2(nto, n, d);
  const qnfs = _M0FP38pilotlog5rules4reqs13prefix__gate2(nfs, n, d);
  const qtwr = _M0FP38pilotlog5rules4reqs13prefix__gate1(twr, s);
  const qins = _M0FP38pilotlog5rules4reqs13prefix__instr(ai, si, t);
  _M0FP38pilotlog5rules4reqs19lemma__inc__le__col(qdxc, d, pd);
  _M0FP38pilotlog5rules4reqs19lemma__inc__le__col(qdxc, x, px);
  _M0FP38pilotlog5rules4reqs20lemma__inc__le__col2(qsxc, s, c, ps, pc);
  _M0FP38pilotlog5rules4reqs19lemma__inc__le__col(qnd, d, pd);
  _M0FP38pilotlog5rules4reqs19lemma__inc__le__col(qnd, n, pn);
  _M0FP38pilotlog5rules4reqs20lemma__inc__le__col2(qins, ai, si, pai, psi);
  _M0FP38pilotlog5rules4reqs19lemma__inc__le__col(qnto, nto, pnto);
  _M0FP38pilotlog5rules4reqs19lemma__inc__le__col(qnfs, nfs, pnfs);
  _M0FP38pilotlog5rules4reqs19lemma__inc__le__col(qtwr, twr, ptwr);
  _M0FP38pilotlog5rules4reqs19lemma__inc__le__col(pprep, d, pd);
  return [64 >>> 0 < pt.length ? pt[64] : $oob(), 64 >>> 0 < pd.length ? pd[64] : $oob(), 64 >>> 0 < ps.length ? ps[64] : $oob(), 64 >>> 0 < px.length ? px[64] : $oob(), 64 >>> 0 < pc.length ? pc[64] : $oob(), 64 >>> 0 < pn.length ? pn[64] : $oob(), 64 >>> 0 < pai.length ? pai[64] : $oob(), 64 >>> 0 < psi.length ? psi[64] : $oob(), 64 >>> 0 < pnto.length ? pnto[64] : $oob(), 64 >>> 0 < pnfs.length ? pnfs[64] : $oob(), 64 >>> 0 < ptwr.length ? ptwr[64] : $oob(), 64 >>> 0 < pprep.length ? pprep[64] : $oob(), 64 >>> 0 < qdxc.length ? qdxc[64] : $oob(), 64 >>> 0 < qsxc.length ? qsxc[64] : $oob(), 64 >>> 0 < qnd.length ? qnd[64] : $oob(), 64 >>> 0 < qins.length ? qins[64] : $oob(), 64 >>> 0 < qnto.length ? qnto[64] : $oob(), 64 >>> 0 < qnfs.length ? qnfs[64] : $oob(), 64 >>> 0 < qtwr.length ? qtwr[64] : $oob()];
}
function _M0FP38pilotlog5rules4reqs16first__night__xc(n, d, x, dist, mind) {
  let hit = -1;
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
      if (hit === -1 && ((k >>> 0 < n.length ? n[k] : $oob()) > 0 && ((k >>> 0 < d.length ? d[k] : $oob()) > 0 && ((k >>> 0 < x.length ? x[k] : $oob()) > 0 && (k >>> 0 < dist.length ? dist[k] : $oob()) > mind)))) {
        hit = k;
      }
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return hit;
}
function _M0FP38pilotlog5rules4reqs21first__long__solo__xc(s, x, dist, pts, leg, mind, minp, minl) {
  let hit = -1;
  let _tmp = 0;
  while (true) {
    const k = _tmp;
    if (k < 64) {
      if (hit === -1 && ((k >>> 0 < s.length ? s[k] : $oob()) > 0 && ((k >>> 0 < x.length ? x[k] : $oob()) > 0 && ((k >>> 0 < dist.length ? dist[k] : $oob()) >= mind && ((k >>> 0 < pts.length ? pts[k] : $oob()) >= minp && (k >>> 0 < leg.length ? leg[k] : $oob()) > minl))))) {
        hit = k;
      }
      _tmp = k + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  return hit;
}
function _M0FP38pilotlog5rules4reqs8req__pct(required, actual) {
  return actual >= required ? 100 : ((Math.imul(200, actual) | 0) + required | 0) / (Math.imul(2, required) | 0) | 0;
}
function _M0FP38pilotlog5rules11jsapi__reqs15kernel__version() {
  return "pilotlog-rules-requirements/0.1.0";
}
function _M0FP38pilotlog5rules11jsapi__reqs6column(flat, c) {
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
function _M0FP38pilotlog5rules11jsapi__reqs10reqs__eval(flat, params) {
  const invalid = $make_array_len_and_init(22, 0);
  if (0 >>> 0 < invalid.length) {
    invalid[0] = -1;
  } else {
    $oob();
  }
  if (20 >>> 0 < invalid.length) {
    invalid[20] = -1;
  } else {
    $oob();
  }
  if (21 >>> 0 < invalid.length) {
    invalid[21] = -1;
  } else {
    $oob();
  }
  if (flat.length !== 960 || params.length !== 4) {
    return invalid;
  }
  let _tmp = 0;
  while (true) {
    const i = _tmp;
    if (i < 960) {
      if ((i >>> 0 < flat.length ? flat[i] : $oob()) < 0 || (i >>> 0 < flat.length ? flat[i] : $oob()) > 1000000) {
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
    if (i < 4) {
      if ((i >>> 0 < params.length ? params[i] : $oob()) < 0 || (i >>> 0 < params.length ? params[i] : $oob()) > 1000000) {
        return invalid;
      }
      _tmp$2 = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const d = _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 1);
  const prep = _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 11);
  let _tmp$3 = 0;
  while (true) {
    const i = _tmp$3;
    if (i < 64) {
      if ((i >>> 0 < prep.length ? prep[i] : $oob()) > (i >>> 0 < d.length ? d[i] : $oob())) {
        return invalid;
      }
      _tmp$3 = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  const s = _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 2);
  const x = _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 3);
  const n = _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 5);
  const sums = _M0FP38pilotlog5rules4reqs14checked__chunk(_M0FP38pilotlog5rules11jsapi__reqs6column(flat, 0), d, s, x, _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 4), n, _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 6), _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 7), _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 8), _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 9), _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 10), prep);
  const out = $make_array_len_and_init(22, 0);
  if (0 >>> 0 < out.length) {
    out[0] = 1;
  } else {
    $oob();
  }
  let _tmp$4 = 0;
  while (true) {
    const i = _tmp$4;
    if (i < 19) {
      const _tmp$5 = 1 + i | 0;
      if (_tmp$5 >>> 0 < out.length) {
        out[_tmp$5] = i >>> 0 < sums.length ? sums[i] : $oob();
      } else {
        $oob();
      }
      _tmp$4 = i + 1 | 0;
      continue;
    } else {
      break;
    }
  }
  if (20 >>> 0 < out.length) {
    out[20] = _M0FP38pilotlog5rules4reqs16first__night__xc(n, d, x, _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 12), 0 >>> 0 < params.length ? params[0] : $oob());
  } else {
    $oob();
  }
  if (21 >>> 0 < out.length) {
    out[21] = _M0FP38pilotlog5rules4reqs21first__long__solo__xc(s, x, _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 12), _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 13), _M0FP38pilotlog5rules11jsapi__reqs6column(flat, 14), 1 >>> 0 < params.length ? params[1] : $oob(), 2 >>> 0 < params.length ? params[2] : $oob(), 3 >>> 0 < params.length ? params[3] : $oob());
  } else {
    $oob();
  }
  return out;
}
function _M0FP38pilotlog5rules11jsapi__reqs9req__eval(required, actual) {
  if (required < 0 || (required > 1000000 || (actual < 0 || actual > 10000000))) {
    return [-1, 0, 0, 0];
  }
  const met = actual >= required ? 1 : 0;
  const deficit = actual >= required ? 0 : required - actual | 0;
  const pct = required === 0 ? 100 : _M0FP38pilotlog5rules4reqs8req__pct(required, actual);
  return [1, met, deficit, pct];
}
export { _M0FP38pilotlog5rules11jsapi__reqs15kernel__version as kernel_version, _M0FP38pilotlog5rules11jsapi__reqs10reqs__eval as reqs_eval, _M0FP38pilotlog5rules11jsapi__reqs9req__eval as req_eval }
