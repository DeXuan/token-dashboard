# -*- coding: utf-8 -*-
"""token-data.js lossless codec v2.

Wire format: columnar + global delta + varint + base64.

The encoded object is what the browser sees as ``window.D`` and is decoded by
the inline ``token-dash-decoder`` before the dashboard scripts run.  The encoder
always performs a full encode -> decode -> row-by-row comparison before returning,
so a bug in the codec can never silently corrupt the dashboard.

Public API:
    encode(data)  -> dict         # data = {'genMs','gen','ws','models','sess':[...]}
    decode(obj)   -> dict         # inverse of encode, for self-check/tools
    to_js(obj)    -> str          # 'window.D={...};'
"""

from __future__ import annotations

import base64
import json

NCOL = 6


def _zig(v: int) -> int:
    return (v << 1) if v >= 0 else ((-v << 1) - 1)


def _unzig(u: int) -> int:
    return (u >> 1) if (u & 1) == 0 else -((u + 1) >> 1)


def _venc(vals) -> bytes:
    out = bytearray()
    for v in vals:
        u = _zig(int(v))
        while True:
            b = u & 0x7F
            u >>= 7
            if u:
                out.append(b | 0x80)
            else:
                out.append(b)
                break
    return bytes(out)


def _vdec(buf: bytes):
    out, u, sh = [], 0, 0
    for b in buf:
        u |= (b & 0x7F) << sh
        if b & 0x80:
            sh += 7
        else:
            out.append(_unzig(u))
            u, sh = 0, 0
    return out


def _dlt(v):
    if not v:
        return []
    return [v[0]] + [v[i] - v[i - 1] for i in range(1, len(v))]


def _undlt(v):
    out, acc = [], 0
    for i, d in enumerate(v):
        acc = d if i == 0 else acc + d
        out.append(acc)
    return out


def _b64(b: bytes) -> str:
    return base64.b64encode(b).decode("ascii")


def _pack7(vals) -> bytes:
    bits = bytearray()
    acc = nb = 0
    for v in vals:
        acc |= int(v) << nb
        nb += 7
        while nb >= 8:
            bits.append(acc & 0xFF)
            acc >>= 8
            nb -= 8
    if nb:
        bits.append(acc & 0xFF)
    return bytes(bits)


def _unpack7(raw: bytes, n: int):
    out, acc, nb, bi = [], 0, 0, 0
    while len(out) < n:
        while nb < 7:
            acc |= raw[bi] << nb
            nb += 8
            bi += 1
        out.append(acc & 0x7F)
        acc >>= 7
        nb -= 7
    return out


def _iter_rows(sess):
    counts, rows, c6 = [], [], []
    for it in sess:
        rs = it.get("r") or []
        counts.append(len(rs))
        for x in rs:
            if len(x) < NCOL:
                raise ValueError("row width %d < %d" % (len(x), NCOL))
            rows.append([int(x[c]) for c in range(NCOL)])
            c6.append(int(x[6]) if len(x) > 6 else 0)
    return counts, rows, c6


def encode(data: dict, verify: bool = True) -> dict:
    """Encode a dashboard payload.  Raises ValueError on malformed input."""
    sess = data.get("sess")
    if not isinstance(sess, list):
        raise ValueError("data.sess must be a list")
    counts, rows, c6 = _iter_rows(sess)
    n = len(rows)
    if not n:
        raise ValueError("no rows")

    cols = [[rows[i][c] for i in range(n)] for c in range(NCOL)]

    # col2 == col3 + col4 for most rows; store only the exceptions.
    exc = [(i, cols[2][i]) for i in range(n) if cols[2][i] != cols[3][i] + cols[4][i]]
    eidx = [i for i, _ in exc]
    eval_ = [v for _, v in exc]

    payload = {}
    for c in (0, 3, 4, 5):
        payload["c%d" % c] = _b64(_venc(_dlt(cols[c])))

    max_model = max(cols[1]) if cols[1] else 0
    if max_model < 128:
        payload["c1"] = _b64(_pack7(cols[1]))
        c1mode = "7"
    else:
        payload["c1"] = _b64(_venc(cols[1]))
        c1mode = "v"

    payload["c2x"] = _b64(_venc(_dlt(eidx)))
    payload["c2v"] = _b64(_venc(eval_))

    # col6 (cache-write tokens) is zero for current WorkBuddy logs, but keep it
    # when present so the codec never loses data as providers change.
    if any(c6):
        payload["c6"] = _b64(_venc(c6))

    meta = [{"w": it.get("w"), "id": it.get("id"), "t": it.get("t"), "st": it.get("st")} for it in sess]
    obj = {
        "v": 2,
        "enc": "col-delta-varint-b64",
        "genMs": data.get("genMs"),
        "gen": data.get("gen"),
        "ws": data.get("ws"),
        "models": data.get("models"),
        "n": n,
        "ncol": NCOL,
        "cnt": counts,
        "c1m": c1mode,
        "sess": meta,
        "p": payload,
    }
    if verify:
        back = decode(obj)
        orig_rows = []
        for it in sess:
            for x in it.get("r") or []:
                orig_rows.append([int(x[c]) for c in range(NCOL)] + [int(x[6]) if len(x) > 6 else 0])
        back_rows = []
        for it in back["sess"]:
            back_rows.extend(it["r"])
        if back_rows != orig_rows:
            for i, (a, b) in enumerate(zip(orig_rows, back_rows)):
                if a != b:
                    raise AssertionError("row %d mismatch: %r != %r" % (i, a, b))
            raise AssertionError("row count mismatch: %d != %d" % (len(back_rows), len(orig_rows)))
        for si, it in enumerate(sess):
            m = back["sess"][si]
            for f in ("w", "id", "t", "st"):
                if m.get(f) != it.get(f):
                    raise AssertionError("sess[%d].%s mismatch" % (si, f))
    return obj


def decode(obj: dict) -> dict:
    """Decode an encoded payload back to the plain dashboard structure."""
    n = int(obj["n"])
    p = obj["p"]
    cols = {}
    for k, val in p.items():
        if k in ("c1", "c2x", "c2v", "c6"):
            continue
        cols[int(k[1:])] = _undlt(_vdec(base64.b64decode(val)))
    if obj.get("c1m") == "v":
        cols[1] = _vdec(base64.b64decode(p["c1"]))
    else:
        cols[1] = _unpack7(base64.b64decode(p["c1"]), n)
    cols[2] = [cols[3][i] + cols[4][i] for i in range(n)]
    xe = _undlt(_vdec(base64.b64decode(p["c2x"])))
    xv = _vdec(base64.b64decode(p["c2v"]))
    for a, b in zip(xe, xv):
        cols[2][a] = b
    cols[6] = _vdec(base64.b64decode(p["c6"])) if p.get("c6") else [0] * n

    out_sess = []
    off = 0
    for i, meta in enumerate(obj["sess"]):
        m = int(obj["cnt"][i])
        rs = []
        for _ in range(m):
            rs.append([cols[0][off], cols[1][off], cols[2][off], cols[3][off], cols[4][off], cols[5][off], cols[6][off]])
            off += 1
        out_sess.append({"w": meta.get("w"), "id": meta.get("id"), "t": meta.get("t"), "st": meta.get("st"), "r": rs})
    return {
        "v": 2,
        "genMs": obj.get("genMs"),
        "gen": obj.get("gen"),
        "ws": obj.get("ws"),
        "models": obj.get("models"),
        "sess": out_sess,
    }


def to_js(obj: dict) -> str:
    return "window.D=" + json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";"
