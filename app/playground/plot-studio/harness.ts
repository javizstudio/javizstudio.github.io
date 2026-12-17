// The Python that runs a Plot Studio mission. The same text runs in the browser (Pyodide, in a Web Worker) and in the tests.
//
// A run builds fresh data for a "variant": 0 is the data the player sees, 1 is hidden data with the same names and shapes
// but different values. The player's code and the mission's solution both run on both variants. Then the two Figure
// objects are described (axes, lines, bars, labels, limits ...) and compared aspect by aspect. The pictures are only for
// the player to look at. Nothing is judged by pixels. An answer that types the numbers in by hand fails on variant 1.

export const HARNESS = String.raw`
import warnings
warnings.filterwarnings("ignore")
import logging
logging.getLogger("matplotlib").setLevel(logging.ERROR)

import base64, contextlib, io, json, math, os, re, traceback
from datetime import date, timedelta
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import colors as mcolors

# ---------------------------------------------------------------- the data

def build_data(variant=0, with_pandas=False):
    v = 1 if variant else 0
    rs = np.random.RandomState(7 if v == 0 else 4242)
    d = {}
    # a week of weather
    d["days"] = list(range(1, 8))
    d["temps"] = [round(float(t), 1) for t in 12 + 10 * rs.rand(7)]
    d["rain"] = [round(float(t), 1) for t in 8 * rs.rand(7)]
    # half a year of shop sales
    d["months"] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"]
    d["sales"] = [int(t) for t in 40 + 60 * rs.rand(6)]
    d["costs"] = [int(t) for t in 20 + 30 * rs.rand(6)]
    # three devices over six years
    d["years"] = [2018, 2019, 2020, 2021, 2022, 2023]
    d["phones"] = [int(t) for t in np.cumsum(10 + 20 * rs.rand(6))]
    d["tablets"] = [int(t) for t in 60 - np.cumsum(2 + 5 * rs.rand(6))]
    d["laptops"] = [int(t) for t in 30 + 25 * rs.rand(6)]
    # a fruit stall
    pool = ["Apple", "Banana", "Cherry", "Grape", "Kiwi", "Lemon", "Mango", "Pear"]
    start = 0 if v == 0 else 3
    d["fruits"] = pool[start:start + 5]
    d["fruit_counts"] = [int(t) for t in 8 + 30 * rs.rand(5)]
    # exam marks
    d["scores"] = np.clip(np.round(rs.normal(60 if v == 0 else 72, 12 if v == 0 else 9, 150)), 0, 100)
    # pupils: height, weight, age
    d["height"] = np.round(rs.normal(150, 10, 40), 1)
    d["weight"] = np.round(0.5 * d["height"] - 30 + rs.normal(0, 3, 40), 1)
    d["age"] = np.round(8 + 6 * rs.rand(40), 1)
    # a class survey
    d["pets"] = ["Dogs", "Cats", "Fish", "Birds"] if v == 0 else ["Dogs", "Cats", "Rabbits", "Birds"]
    d["pet_counts"] = [int(t) for t in 4 + 14 * rs.rand(4)]
    # marks of three classes
    d["marks"] = [np.round(rs.normal(m, s, 30), 1) for m, s in ((55, 8), (65, 14), (72, 6))]
    d["class_names"] = ["Class A", "Class B", "Class C"]
    # a measurement with errors
    d["trials"] = [1, 2, 3, 4, 5, 6]
    d["mean_time"] = [round(float(t), 2) for t in 5 + 3 * rs.rand(6)]
    d["spread"] = [round(float(t), 2) for t in 0.2 + 0.8 * rs.rand(6)]
    # a battery that drains in steps
    d["hours"] = list(range(0, 9))
    d["battery"] = [int(t) for t in np.sort(100 * rs.rand(9))[::-1]]
    # a share price over 30 days
    d["dates"] = [date(2024, 3, 1) + timedelta(days=k) for k in range(30)]
    d["price"] = [round(float(t), 2) for t in 100 + np.cumsum(rs.normal(0, 2, 30))]
    # a small grid of numbers, and a smooth hill
    d["heat"] = np.round(10 * rs.rand(8, 8), 1)
    d["xs"] = np.linspace(-3, 3, 40)
    d["ys"] = np.linspace(-3, 3, 40)
    cx, cy = (0.0, 0.0) if v == 0 else (1.0, -0.5)
    gx, gy = np.meshgrid(d["xs"], d["ys"])
    d["Z"] = np.exp(-((gx - cx) ** 2 + (gy - cy) ** 2) / 2.0)
    if with_pandas:
        import pandas as pd
        d["df"] = pd.DataFrame({"year": d["years"], "phones": d["phones"], "tablets": d["tablets"], "laptops": d["laptops"]})
    return d

# ---------------------------------------------------------------- running code

def _where(e):
    mine = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == "<your code>"]
    line = mine[-1].lineno if mine else getattr(e, "lineno", None)
    if isinstance(e, SyntaxError):
        text = "SyntaxError: " + (e.msg or "invalid syntax")
    else:
        text = "".join(traceback.format_exception_only(type(e), e)).strip().splitlines()
        text = text[-1] if text else type(e).__name__
    if "'numpy.ndarray' object has no attribute" in text:
        text += "  (plt.subplots() with several plots gives you a NumPy array of axes. Pick one first, like axs[0].)"
    elif "object is not subscriptable" in text and "Axes" in text:
        text += "  (plt.subplots() with a single plot gives one Axes, not a list. Write fig, ax = plt.subplots().)"
    elif "has no attribute 'set_title'" in text or "has no attribute 'set_xlabel'" in text:
        text += "  (set_title and set_xlabel belong to an Axes. With pyplot, use plt.title() and plt.xlabel().)"
    elif isinstance(e, NameError):
        text += "  (Is it spelled right? The Data tab lists the names you can use.)"
    return ("line %d: " % line if line else "") + text

def _run_code(code, variant, with_pandas):
    plt.close("all")
    matplotlib.rcdefaults()
    plt.style.use("default")
    for f in ("chart.png", "chart.pdf", "chart.svg", "plot.png"):
        if os.path.exists(f):
            os.remove(f)
    data = build_data(variant, with_pandas)
    ns = {"__name__": "__main__", "plt": plt, "np": np}
    if with_pandas:
        import pandas as pd
        ns["pd"] = pd
    ns.update(data)
    buf = io.StringIO()
    err = ""
    real_show = plt.show
    plt.show = lambda *a, **k: None
    with contextlib.redirect_stdout(buf):
        try:
            exec(compile(code, "<your code>", "exec"), ns)
        except BaseException as e:
            err = _where(e)
    plt.show = real_show
    fig = plt.gcf() if plt.get_fignums() else None
    saved = sorted(f for f in ("chart.png", "chart.pdf", "chart.svg", "plot.png") if os.path.exists(f))
    return {"ns": ns, "data": data, "fig": fig, "out": buf.getvalue(), "err": err, "saved": saved, "nfigs": len(plt.get_fignums())}

def _png(fig):
    if fig is None:
        return None
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=max(40.0, min(float(fig.dpi), 110.0)))
    return base64.b64encode(buf.getvalue()).decode("ascii")

# ---------------------------------------------------------------- describing a figure

_STYLE_NAMES = {"-": "solid", "--": "dashed", "-.": "dash-dot", ":": "dotted", "None": "hidden (no line)"}
_MARKER_NAMES = {"o": "circle", "s": "square", "^": "triangle (up)", "v": "triangle (down)", "<": "triangle (left)", ">": "triangle (right)",
                 "*": "star", "+": "plus", "x": "cross", "D": "diamond", "d": "thin diamond", ".": "dot", ",": "pixel", "p": "pentagon",
                 "h": "hexagon", "H": "hexagon", "|": "vertical bar", "_": "horizontal bar", "8": "octagon"}
_COLOR_NAMES = {}
for _n, _h in list(mcolors.CSS4_COLORS.items()) + list(mcolors.TABLEAU_COLORS.items()):
    _COLOR_NAMES.setdefault(mcolors.to_hex(_h).lower(), _n)

def _rgba(c):
    try:
        return tuple(round(float(x), 4) for x in mcolors.to_rgba(c))
    except Exception:
        return (0.0, 0.0, 0.0, 0.0)

def _cname(rgba):
    hx = mcolors.to_hex(rgba[:3]).lower()
    name = _COLOR_NAMES.get(hx)
    shown = "%s (%s)" % (name, hx) if name else hx
    if rgba[3] < 0.999:
        shown += " at %d%% opacity" % round(rgba[3] * 100)
    return shown

def _samecolor(a, b):
    return all(abs(x - y) < 0.02 for x, y in zip(a, b))

def _num(x):
    return ("%.4g" % float(x))

def _arr(x):
    try:
        return np.asarray(x, dtype=float)
    except Exception:
        return None

def _close(a, b):
    a, b = _arr(a), _arr(b)
    if a is None or b is None or a.shape != b.shape:
        return False
    return bool(np.allclose(a, b, rtol=1e-6, atol=1e-6, equal_nan=True))

def _short(a, n=4):
    a = np.asarray(a).ravel()
    s = ", ".join(_num(x) for x in a[:n])
    return "[" + s + (", ..." if len(a) > n else "") + "]"

def _is_cbar(ax):
    return ax.get_label() == "<colorbar>"

def _topspec(ax):
    f = getattr(ax, "get_subplotspec", None)
    ss = f() if f else None
    if ss is None:
        return None
    ss = ss.get_topmost_subplotspec()
    nr, nc = ss.get_gridspec().get_geometry()
    return (nr, nc, ss.rowspan.start, ss.rowspan.stop, ss.colspan.start, ss.colspan.stop)

def _ax_facts(ax, twin):
    a = {"twin": twin, "pos": _topspec(ax), "box": tuple(round(float(x), 2) for x in ax.get_position().bounds)}
    a["title"] = ax.get_title()
    a["xlabel"], a["ylabel"] = ax.get_xlabel(), ax.get_ylabel()
    # lines
    lines = []
    for ln in ax.lines:
        lab = ln.get_label()
        mk = ln.get_marker()
        mk = "none" if mk in (None, "None", "", " ", "none") else str(mk)
        ls = str(ln.get_linestyle())
        lines.append({"x": np.asarray(ln.get_xdata(orig=False), dtype=float), "y": np.asarray(ln.get_ydata(orig=False), dtype=float),
                      "color": _rgba(ln.get_color()), "ls": ls if ls in _STYLE_NAMES else ls, "marker": mk, "lw": float(ln.get_linewidth()),
                      "ms": float(ln.get_markersize()), "ds": str(ln.get_drawstyle()), "label": "" if lab.startswith("_") else lab})
    a["lines"] = lines
    # patches: bars, wedges, other shapes
    rects, wedges, shapes = [], [], []
    for p in ax.patches:
        n = type(p).__name__
        if n == "Rectangle":
            rects.append({"x": float(p.get_x()), "y": float(p.get_y()), "w": float(p.get_width()), "h": float(p.get_height()), "color": _rgba(p.get_facecolor())})
        elif n == "Wedge":
            wedges.append({"t1": float(p.theta1), "t2": float(p.theta2), "r": float(p.r), "color": _rgba(p.get_facecolor())})
        else:
            try:
                verts = np.asarray(p.get_xy() if hasattr(p, "get_xy") else p.get_path().vertices, dtype=float)
            except Exception:
                verts = np.zeros((0, 2))
            shapes.append({"kind": n, "verts": verts, "color": _rgba(p.get_facecolor())})
    a["rects"], a["wedges"] = rects, wedges
    # collections: scatter points and every other kind of collection
    scat = []
    for c in ax.collections:
        n = type(c).__name__
        if n == "PathCollection" and len(c.get_sizes()) > 0:
            arr = c.get_array()
            scat.append({"off": np.asarray(c.get_offsets(), dtype=float), "sizes": np.asarray(c.get_sizes(), dtype=float),
                         "faces": np.asarray(c.get_facecolor(), dtype=float), "array": None if arr is None else np.asarray(arr, dtype=float),
                         "cmap": c.get_cmap().name if arr is not None else None, "marker_n": len(c.get_paths()[0].vertices) if len(c.get_paths()) else 0})
            continue
        try:
            if n == "LineCollection":
                verts = np.asarray([np.asarray(s, dtype=float) for s in c.get_segments()], dtype=float) if len(c.get_segments()) else np.zeros((0, 2, 2))
            elif n == "QuadMesh":
                verts = np.asarray(c.get_array(), dtype=float)
            else:
                paths = c.get_paths()
                verts = np.concatenate([np.asarray(p.vertices, dtype=float) for p in paths]) if len(paths) else np.zeros((0, 2))
        except Exception:
            verts = np.zeros((0, 2))
        fc = c.get_facecolor()
        shapes.append({"kind": n, "verts": verts, "color": _rgba(fc[0]) if len(fc) else (0, 0, 0, 0), "count": len(c.get_paths()) if hasattr(c, "get_paths") else 0})
    a["scatter"], a["shapes"] = scat, shapes
    # images
    imgs = []
    for im in ax.images:
        imgs.append({"arr": np.asarray(im.get_array(), dtype=float), "cmap": im.get_cmap().name, "clim": tuple(float(t) for t in im.get_clim()), "extent": tuple(float(t) for t in im.get_extent()),
                     "interp": str(im.get_interpolation())})
    a["images"] = imgs
    # texts
    texts = []
    for t in ax.texts:
        arrow = getattr(t, "arrow_patch", None) is not None
        xy = tuple(float(z) for z in (getattr(t, "xy", None) or t.get_position()))
        pos = tuple(float(z) for z in t.get_position())
        texts.append({"text": t.get_text(), "pos": pos, "xy": xy, "arrow": arrow, "ann": hasattr(t, "xy")})
    a["texts"] = texts
    # legend
    lg = ax.get_legend()
    if lg is not None and len(lg.get_texts()) > 0:
        a["legend"] = {"labels": [t.get_text() for t in lg.get_texts()], "loc": int(getattr(lg, "_loc", 0)), "title": lg.get_title().get_text(), "ncol": int(getattr(lg, "_ncol", 1))}
    else:
        a["legend"] = None
    # scales, limits, ticks
    a["xlim"], a["ylim"] = tuple(float(t) for t in ax.get_xlim()), tuple(float(t) for t in ax.get_ylim())
    a["xscale"], a["yscale"] = ax.get_xscale(), ax.get_yscale()
    for name, axis, lim in (("x", ax.xaxis, a["xlim"]), ("y", ax.yaxis, a["ylim"])):
        lo, hi = min(lim), max(lim)
        eps = 1e-9 * max(1.0, abs(hi - lo))
        locs = [float(t) for t in axis.get_majorticklocs()]
        labs = [t.get_text() for t in axis.get_ticklabels()]
        pairs = [(p, s) for p, s in zip(locs, labs) if lo - eps <= p <= hi + eps]
        a[name + "ticks"] = [p for p, s in pairs]
        a[name + "labels"] = [s for p, s in pairs]
        rot = [t.get_rotation() for t in axis.get_ticklabels()]
        a[name + "rot"] = float(rot[0]) if rot else 0.0
        a[name + "grid"] = any(g.get_visible() for g in axis.get_gridlines())
    asp = ax.get_aspect()
    a["aspect"] = 1.0 if asp == "equal" else asp
    a["face"] = _rgba(ax.get_facecolor())
    a["axison"] = bool(ax.axison)
    a["polar"] = ax.name == "polar"
    return a

def facts(fig):
    fig.canvas.draw()
    F = {"size": tuple(round(float(s), 3) for s in fig.get_size_inches()), "dpi": float(fig.dpi)}
    st = getattr(fig, "_suptitle", None)
    F["suptitle"] = st.get_text() if st is not None else ""
    sp = fig.subplotpars
    F["pars"] = (sp.left, sp.right, sp.top, sp.bottom, sp.wspace, sp.hspace)
    F["constrained"] = bool(fig.get_constrained_layout())
    F["tightflag"] = bool(fig.get_tight_layout())
    F["face"] = _rgba(fig.get_facecolor())
    mains = [a for a in fig.axes if not _is_cbar(a)]
    cbars = [a for a in fig.axes if _is_cbar(a)]
    axes = []
    for i, ax in enumerate(mains):
        twin = None
        for j in range(i):
            o = mains[j]
            if np.allclose(ax.get_position().bounds, o.get_position().bounds):
                if ax.get_shared_x_axes().joined(ax, o) and not ax.get_shared_y_axes().joined(ax, o):
                    twin = "x"
                elif ax.get_shared_y_axes().joined(ax, o) and not ax.get_shared_x_axes().joined(ax, o):
                    twin = "y"
        axes.append(_ax_facts(ax, twin))
    for i, ax in enumerate(mains):
        sx = [o for o in mains if o is not ax and ax.get_shared_x_axes().joined(ax, o) and not np.allclose(ax.get_position().bounds, o.get_position().bounds)]
        sy = [o for o in mains if o is not ax and ax.get_shared_y_axes().joined(ax, o) and not np.allclose(ax.get_position().bounds, o.get_position().bounds)]
        axes[i]["sharex"], axes[i]["sharey"] = len(sx) > 0, len(sy) > 0
    F["axes"] = axes
    F["cbars"] = [{"label": (c.get_ylabel() or c.get_xlabel())} for c in cbars]
    return F

# ---------------------------------------------------------------- comparing two figures

def _ordinal(i):
    return ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"][i] if i < 10 else "%dth" % (i + 1)

def _plural(n, word):
    return "%d %s%s" % (n, word, "" if n == 1 else "s")

def _grid_of(F):
    ps = [a["pos"] for a in F["axes"] if a["pos"] and not a["twin"]]
    return ps

def _loc(F, i):
    """The words that say which axes a message is about."""
    a = F["axes"][i]
    main = [k for k, x in enumerate(F["axes"]) if not x["twin"]]
    if a["twin"]:
        return "On the twin axis (the one made by twinx or twiny), "
    if any(x["twin"] for x in F["axes"]):
        return "On the main axis (the left one), "
    if len(main) <= 1 or a["pos"] is None:
        return ""
    nr, nc, r0, r1, c0, c1 = a["pos"]
    return "In subplot %d (row %d, column %d), " % (r0 * nc + c0 + 1, r0 + 1, c0 + 1)

def _nm(s):
    return "'%s'" % s if s != "" else "nothing"

def _cmp_axes(g, w, o):
    gm = [a for a in g["axes"] if not a["twin"]]
    wm = [a for a in w["axes"] if not a["twin"]]
    if len(g["axes"]) == 0:
        return "I found a figure, but nothing is drawn on it. Make axes with fig, ax = plt.subplots()."
    if len(gm) != len(wm):
        return "Your figure has %d plot area%s (axes), but the target has %d." % (len(gm), "" if len(gm) == 1 else "s", len(wm))
    gp, wp = sorted(p for p in _grid_of(g)), sorted(p for p in _grid_of(w))
    if gp != wp:
        gs = sorted(set((p[0], p[1]) for p in gp))
        ws = sorted(set((p[0], p[1]) for p in wp))
        if gs != ws:
            return "Your axes sit in a %s grid, but the target uses %s." % (" and ".join("%d x %d (rows x columns)" % s for s in gs), " and ".join("%d x %d (rows x columns)" % s for s in ws))
        return "The axes are laid out differently. The target has axes at (row, column) %s, yours at %s." % (
            ", ".join("(%d, %d)" % (p[2] + 1, p[4] + 1) + ("" if (p[3] - p[2], p[5] - p[4]) == (1, 1) else " spanning %d x %d" % (p[3] - p[2], p[5] - p[4])) for p in wp),
            ", ".join("(%d, %d)" % (p[2] + 1, p[4] + 1) + ("" if (p[3] - p[2], p[5] - p[4]) == (1, 1) else " spanning %d x %d" % (p[3] - p[2], p[5] - p[4])) for p in gp))
    return None

def _cmp_twin(g, w, o):
    gt = [a["twin"] for a in g["axes"] if a["twin"]]
    wt = [a["twin"] for a in w["axes"] if a["twin"]]
    if len(wt) and not len(gt):
        return "The target has a second axis that shares the x axis (ax.twinx()), but yours has only one."
    if len(gt) and not len(wt):
        return "Your figure has a twin axis, but the target does not need one."
    if gt != wt:
        return "Your twin axis shares the %s axis, but the target's shares the %s axis." % (gt[0], wt[0])
    return None

def _opts(o, default):
    return set(o.split(",")) if o else set(default.split(","))

_LOWER = re.compile(r"^(Your|The|Line|Bar|Bin|Slice|Note|Legend|Shape|Image|Each|Yours)\b")

def _s(p, m):
    """Put the where-words in front of a message."""
    if not p:
        return m
    return p + (m[0].lower() + m[1:] if _LOWER.match(m) else m)

def _each(g, w, fn):
    """Run fn(got_axes, want_axes) on every pair of axes; return the first message, with the subplot named."""
    for i in range(min(len(g["axes"]), len(w["axes"]))):
        m = fn(g["axes"][i], w["axes"][i])
        if m:
            return _s(_loc(w, i), m)
    return None

def _cmp_lines(g, w, o):
    want = _opts(o, "data,color,ls,marker,lw,ds")
    def fn(a, b):
        la, lb = a["lines"], b["lines"]
        if len(la) != len(lb):
            return "Your plot has %s, but the target has %s." % (_plural(len(la), "line"), _plural(len(lb), "line"))
        for k, (x, y) in enumerate(zip(la, lb)):
            who = "Line %d" % (k + 1)
            if "data" in want:
                if len(x["x"]) != len(y["x"]):
                    return "%s has %s, but the target's has %d." % (who, _plural(len(x["x"]), "point"), len(y["x"]))
                if not _close(x["x"], y["x"]):
                    j = int(np.argmax(~np.isclose(x["x"], y["x"], rtol=1e-6, atol=1e-6)))
                    return "%s has x values that differ from the target's. First difference at point %d: yours is %s, the target's is %s." % (who, j + 1, _num(x["x"][j]), _num(y["x"][j]))
                if not _close(x["y"], y["y"]):
                    j = int(np.argmax(~np.isclose(x["y"], y["y"], rtol=1e-6, atol=1e-6, equal_nan=True)))
                    return "%s has y values that differ from the target's. First difference at point %d: yours is %s, the target's is %s." % (who, j + 1, _num(x["y"][j]), _num(y["y"][j]))
            if "color" in want and not _samecolor(x["color"], y["color"]):
                return "%s is %s, but the target's is %s." % (who, _cname(x["color"]), _cname(y["color"]))
            if "ds" in want and x["ds"] != y["ds"]:
                return "%s is drawn with the style '%s', but the target's is '%s'. For steps, use ax.step()." % (who, x["ds"], y["ds"])
            if "ls" in want and x["ls"] != y["ls"]:
                return "%s is %s, but the target's is %s." % (who, _STYLE_NAMES.get(x["ls"], x["ls"]), _STYLE_NAMES.get(y["ls"], y["ls"]))
            if "marker" in want and x["marker"] != y["marker"]:
                gx = "has no markers" if x["marker"] == "none" else "has %s markers (%s)" % (_MARKER_NAMES.get(x["marker"], x["marker"]), x["marker"])
                wx = "has none" if y["marker"] == "none" else "has %s markers (%s)" % (_MARKER_NAMES.get(y["marker"], y["marker"]), y["marker"])
                return "%s %s, but the target's %s." % (who, gx, wx)
            if "lw" in want and abs(x["lw"] - y["lw"]) > 0.05:
                return "%s is %s points wide, but the target's is %s." % (who, _num(x["lw"]), _num(y["lw"]))
            if "ms" in want and x["marker"] != "none" and abs(x["ms"] - y["ms"]) > 0.05:
                return "The markers of line %d have size %s, but the target's have %s." % (k + 1, _num(x["ms"]), _num(y["ms"]))
            if "label" in want and x["label"] != y["label"]:
                return "%s has the label %s, but the target's is %s." % (who, _nm(x["label"]), _nm(y["label"]))
        return None
    return _each(g, w, fn)

def _horizontal(rs):
    hs = np.array([r["h"] for r in rs])
    ws = np.array([r["w"] for r in rs])
    return len(rs) > 1 and bool(np.allclose(hs, hs[0]) and not np.allclose(ws, ws[0]))

def _cmp_bars(g, w, o):
    want = _opts(o, "pos,size,color")
    hist = "hist" in want
    def fn(a, b):
        ra, rb = a["rects"], b["rects"]
        if not ra and not rb:
            return None
        if not ra:
            return "I could not find any bars in your plot. The target has %s. Use ax.bar(), ax.barh() or ax.hist()." % _plural(len(rb), "bar")
        if not rb:
            return "Your plot has bars, but the target has none."
        if len(ra) != len(rb):
            if hist:
                return "Your histogram has %s, but the target has %s. The bins argument sets that." % (_plural(len(ra), "bin"), _plural(len(rb), "bin"))
            return "Your chart has %s, but the target has %s." % (_plural(len(ra), "bar"), _plural(len(rb), "bar"))
        ha, hb = _horizontal(ra), _horizontal(rb)
        if ha != hb:
            return "Your bars are %s, but the target's are %s. Use %s." % ("horizontal" if ha else "vertical", "horizontal" if hb else "vertical", "ax.barh()" if hb else "ax.bar()")
        along, across = ("y", "h") if hb else ("x", "w")
        len_key = "w" if hb else "h"
        base_key = "x" if hb else "y"
        unit = "bin" if hist else "bar"
        for k, (x, y) in enumerate(zip(ra, rb)):
            who = "%s %d" % (unit.capitalize(), k + 1)
            if "pos" in want:
                if abs(x[across] - y[across]) > 1e-6 * max(1, abs(y[across])) or abs(x[along] - y[along]) > 1e-6 * max(1, abs(y[along])):
                    if hist:
                        return "The bins are different. The target's bins run from %s to %s and each is %s wide. Your first bin starts at %s and is %s wide." % (_num(rb[0]["x"]), _num(rb[-1]["x"] + rb[-1]["w"]), _num(rb[0]["w"]), _num(ra[0]["x"]), _num(ra[0]["w"]))
                    if abs(x[across] - y[across]) > 1e-6 * max(1, abs(y[across])):
                        return "%s is %s %s, but the target's is %s." % (who, _num(x[across]), "thick" if hb else "wide", _num(y[across]))
                    return "%s is at position %s, but the target's is at %s." % (who, _num(x[along]), _num(y[along]))
            if "size" in want and abs(x[len_key] - y[len_key]) > 1e-6 * max(1, abs(y[len_key])):
                if hist:
                    return "%s counts %s values, but the target's counts %s. Check the data you pass to hist()." % (who, _num(x[len_key]), _num(y[len_key]))
                return "%s is %s %s, but the target's is %s." % (who, _num(x[len_key]), "long" if hb else "tall", _num(y[len_key]))
            if ("stack" in want or "pos" in want) and abs(x[base_key] - y[base_key]) > 1e-6 * max(1, abs(y[base_key])):
                return "%s starts at %s, but the target's starts at %s. To stack bars, give the next call bottom=(the values below it)." % (who, _num(x[base_key]), _num(y[base_key]))
            if "color" in want and not _samecolor(x["color"], y["color"]):
                return "%s is %s, but the target's is %s." % (who, _cname(x["color"]), _cname(y["color"]))
        return None
    return _each(g, w, fn)

def _cmp_scatter(g, w, o):
    want = _opts(o, "pos,size,color")
    def fn(a, b):
        sa, sb = a["scatter"], b["scatter"]
        if len(sa) != len(sb):
            if not sa:
                return "I could not find scatter points in your plot. The target uses ax.scatter()."
            return "Your plot has %d scatter sets, but the target has %d." % (len(sa), len(sb))
        for x, y in zip(sa, sb):
            if "pos" in want and not _close(x["off"], y["off"]):
                if len(x["off"]) != len(y["off"]):
                    return "Your scatter has %s, but the target has %d." % (_plural(len(x["off"]), "point"), len(y["off"]))
                return "The positions of your points differ from the target's (first point: yours %s, the target's %s). Check which data goes to x and which to y." % (_short(x["off"][0]), _short(y["off"][0]))
            if "size" in want:
                n = len(y["off"])
                ga, gb = np.resize(x["sizes"], n), np.resize(y["sizes"], n)
                if not _close(ga, gb):
                    va, vb = len(set(np.round(ga, 6))) > 1, len(set(np.round(gb, 6))) > 1
                    if vb and not va:
                        return "The target's points have different sizes, but yours are all the same size. Pass a list of sizes with s=..."
                    if va and not vb:
                        return "The target's points are all the same size (s=%s), but yours vary." % _num(gb[0])
                    return "The point sizes differ. Yours start %s, the target's start %s (the s argument)." % (_short(ga, 3), _short(gb, 3))
            if "color" in want:
                if (x["array"] is None) != (y["array"] is None):
                    return "The target colours its points by a list of numbers (c=..., with a colour map), but yours use one fixed colour." if y["array"] is not None else "The target's points have one fixed colour, but yours are coloured by numbers."
                if y["array"] is not None:
                    if not _close(x["array"], y["array"]):
                        return "The numbers that colour your points differ from the target's (the c argument)."
                    if x["cmap"] != y["cmap"]:
                        return "Your points use the colour map '%s', but the target uses '%s'." % (x["cmap"], y["cmap"])
                else:
                    n = len(y["off"])
                    fa = np.resize(x["faces"], (n, 4)) if len(x["faces"]) else np.zeros((n, 4))
                    fb = np.resize(y["faces"], (n, 4))
                    if not np.allclose(fa, fb, atol=0.02):
                        j = int(np.argmax(~np.all(np.isclose(fa, fb, atol=0.02), axis=1)))
                        return "Your points are %s, but the target's are %s." % (_cname(tuple(fa[j])), _cname(tuple(fb[j])))
        return None
    return _each(g, w, fn)

def _cmp_wedges(g, w, o):
    want = _opts(o, "angle,color")
    def fn(a, b):
        wa, wb = a["wedges"], b["wedges"]
        if not wa and not wb:
            return None
        if not wa:
            return "I could not find a pie chart in your plot. The target uses ax.pie()."
        if len(wa) != len(wb):
            return "Your pie has %s, but the target has %s." % (_plural(len(wa), "slice"), _plural(len(wb), "slice"))
        for k, (x, y) in enumerate(zip(wa, wb)):
            if abs((x["t2"] - x["t1"]) - (y["t2"] - y["t1"])) > 0.05:
                return "Slice %d covers %d degrees, but the target's covers %d degrees." % (k + 1, round(x["t2"] - x["t1"]), round(y["t2"] - y["t1"]))
            if "angle" in want and abs(((x["t1"] - y["t1"]) + 180) % 360 - 180) > 0.05:
                return "The slices start at a different angle. The first slice of the target starts at %d degrees (startangle=...)." % round(wb[0]["t1"])
            if "color" in want and not _samecolor(x["color"], y["color"]):
                return "Slice %d is %s, but the target's is %s." % (k + 1, _cname(x["color"]), _cname(y["color"]))
        return None
    return _each(g, w, fn)

def _cmp_shapes(g, w, o):
    want = _opts(o, "data")
    def fn(a, b):
        sa, sb = a["shapes"], b["shapes"]
        ka, kb = [s["kind"] for s in sa], [s["kind"] for s in sb]
        if len(ka) != len(kb) or sorted(ka) != sorted(kb):
            return "The target has these extra shapes: %s. Yours has: %s." % (", ".join(sorted(set(kb))) or "none", ", ".join(sorted(set(ka))) or "none")
        for k, (x, y) in enumerate(zip(sa, sb)):
            if "data" in want:
                if x["verts"].shape != y["verts"].shape:
                    return "Shape %d (%s) is built from different data than the target's." % (k + 1, y["kind"])
                if not _close(x["verts"], y["verts"]):
                    return "Shape %d (%s) is drawn in a different place or from different numbers than the target's." % (k + 1, y["kind"])
            if "color" in want and not _samecolor(x["color"], y["color"]):
                return "Shape %d (%s) is %s, but the target's is %s." % (k + 1, y["kind"], _cname(x["color"]), _cname(y["color"]))
        return None
    return _each(g, w, fn)

def _cmp_images(g, w, o):
    want = _opts(o, "data,cmap")
    def fn(a, b):
        ia, ib = a["images"], b["images"]
        if len(ia) != len(ib):
            return "The target shows an image (imshow), but yours does not." if ib else "Your plot has an image, but the target does not."
        for x, y in zip(ia, ib):
            if "data" in want and not _close(x["arr"], y["arr"]):
                return "The image shows different numbers than the target's."
            if "cmap" in want and x["cmap"] != y["cmap"]:
                return "Your image uses the colour map '%s', but the target uses '%s' (cmap=...)." % (x["cmap"], y["cmap"])
            if "clim" in want and not _close(x["clim"], y["clim"]):
                return "The colours of your image run from %s to %s, but the target's run from %s to %s (vmin and vmax)." % (_num(x["clim"][0]), _num(x["clim"][1]), _num(y["clim"][0]), _num(y["clim"][1]))
            if "extent" in want and not _close(x["extent"], y["extent"]):
                return "The image covers a different area: the extent is %s, the target's is %s." % (_short(x["extent"]), _short(y["extent"]))
        return None
    return _each(g, w, fn)

def _cmp_colorbar(g, w, o):
    if len(g["cbars"]) != len(w["cbars"]):
        return "The target has a colour bar (fig.colorbar), but yours does not." if len(w["cbars"]) > len(g["cbars"]) else "Your figure has a colour bar that the target does not have."
    if "label" in _opts(o, "") and g["cbars"] and g["cbars"][0]["label"] != w["cbars"][0]["label"]:
        return "The label of your colour bar is %s, but the target's is %s." % (_nm(g["cbars"][0]["label"]), _nm(w["cbars"][0]["label"]))
    return None

def _cmp_text(g, w, o):
    want = _opts(o, "title,xlabel,ylabel")
    if "suptitle" in want and g["suptitle"].strip() != w["suptitle"].strip():
        return "The title of the whole figure (suptitle) is %s, but the target's is %s." % (_nm(g["suptitle"]), _nm(w["suptitle"]))
    def fn(a, b):
        if "xlabel" in want and "ylabel" in want and a["xlabel"].strip() == b["ylabel"].strip() and a["ylabel"].strip() == b["xlabel"].strip() and a["xlabel"] != a["ylabel"]:
            return "The x label and the y label look swapped. The x label should be %s and the y label %s." % (_nm(b["xlabel"]), _nm(b["ylabel"]))
        for key, word in (("title", "title"), ("xlabel", "x label"), ("ylabel", "y label")):
            if key in want and a[key].strip() != b[key].strip():
                if not a[key].strip():
                    return "The %s is missing. The target says %s." % (word, _nm(b[key]))
                if not b[key].strip():
                    return "The target has no %s, but yours says %s." % (word, _nm(a[key]))
                return "The %s is %s, but the target's is %s." % (word, _nm(a[key]), _nm(b[key]))
        return None
    return _each(g, w, fn)

def _cmp_legend(g, w, o):
    want = _opts(o, "labels")
    def fn(a, b):
        la, lb = a["legend"], b["legend"]
        if lb is None and la is None:
            return None
        if lb is not None and la is None:
            return "The target has a legend, but yours does not. Give each line a label=... and call ax.legend()."
        if lb is None:
            return "Your plot has a legend, but the target has none."
        if "labels" in want and la["labels"] != lb["labels"]:
            if len(la["labels"]) != len(lb["labels"]):
                return "Your legend has %s, but the target's has %d: %s." % (_plural(len(la["labels"]), "entry"), len(lb["labels"]), ", ".join(lb["labels"]))
            j = [k for k in range(len(la["labels"])) if la["labels"][k] != lb["labels"][k]][0]
            return "Legend entry %d says %s, but the target's says %s." % (j + 1, _nm(la["labels"][j]), _nm(lb["labels"][j]))
        if "loc" in want and la["loc"] != lb["loc"]:
            return "Your legend is in a different place than the target's (loc=...)."
        if "title" in want and la["title"] != lb["title"]:
            return "The legend title is %s, but the target's is %s." % (_nm(la["title"]), _nm(lb["title"]))
        if "ncol" in want and la["ncol"] != lb["ncol"]:
            return "Your legend has %d column(s), but the target's has %d (ncol=...)." % (la["ncol"], lb["ncol"])
        return None
    return _each(g, w, fn)

def _cmp_lim(g, w, o):
    want = _opts(o, "x,y")
    def fn(a, b):
        for k in ("x", "y"):
            if k in want:
                la, lb = a[k + "lim"], b[k + "lim"]
                if not _close(la, lb):
                    if _close(la[::-1], lb):
                        return "The %s axis runs the other way round. Yours goes from %s to %s, the target's from %s to %s." % (k, _num(la[0]), _num(la[1]), _num(lb[0]), _num(lb[1]))
                    return "The %s limits are (%s, %s), but the target's are (%s, %s)." % (k, _num(la[0]), _num(la[1]), _num(lb[0]), _num(lb[1]))
        return None
    return _each(g, w, fn)

def _cmp_scale(g, w, o):
    want = _opts(o, "x,y")
    nice = lambda s: "log scale" if s == "log" else "linear scale" if s == "linear" else s + " scale"
    def fn(a, b):
        for k in ("x", "y"):
            if k in want and a[k + "scale"] != b[k + "scale"]:
                return "The %s axis is on a %s, but the target uses a %s." % (k, nice(a[k + "scale"]), nice(b[k + "scale"]))
        return None
    return _each(g, w, fn)

def _cmp_ticks(g, w, o):
    want = _opts(o, "x,y")
    def fn(a, b):
        for k in ("x", "y"):
            if k in want and not _close(a[k + "ticks"], b[k + "ticks"]):
                return "The %s ticks are at %s, but the target's are at %s." % (k, _short(a[k + "ticks"], 8), _short(b[k + "ticks"], 8))
        return None
    return _each(g, w, fn)

def _cmp_ticklabels(g, w, o):
    want = _opts(o, "x,y")
    def fn(a, b):
        for k in ("x", "y"):
            if k in want and a[k + "labels"] != b[k + "labels"]:
                sa = ", ".join(a[k + "labels"][:6]) + (", ..." if len(a[k + "labels"]) > 6 else "")
                sb = ", ".join(b[k + "labels"][:6]) + (", ..." if len(b[k + "labels"]) > 6 else "")
                return "The %s tick labels read [%s], but the target's read [%s]." % (k, sa, sb)
        if "rot" in want:
            for k in ("x", "y"):
                if abs(a[k + "rot"] - b[k + "rot"]) > 0.5:
                    return "The %s tick labels are turned %s degrees, but the target's are turned %s degrees (rotation=...)." % (k, _num(a[k + "rot"]), _num(b[k + "rot"]))
        return None
    return _each(g, w, fn)

def _cmp_annot(g, w, o):
    want = _opts(o, "text,pos,arrow")
    def fn(a, b):
        ta, tb = a["texts"], b["texts"]
        if len(ta) != len(tb):
            return "Your plot has %s, but the target has %d." % (_plural(len(ta), "text or annotation"), len(tb))
        for k, (x, y) in enumerate(zip(ta, tb)):
            if "text" in want and x["text"] != y["text"]:
                return "Note %d says %s, but the target's says %s." % (k + 1, _nm(x["text"]), _nm(y["text"]))
            if "pos" in want:
                key = "xy" if y["ann"] else "pos"
                if not _close(x[key], y[key]):
                    if y["ann"]:
                        return "The arrow of the note %s points at %s, but the target's points at %s." % (_nm(y["text"]), _short(x[key]), _short(y[key]))
                    return "The note %s is at %s, but the target's is at %s." % (_nm(y["text"]), _short(x[key]), _short(y[key]))
            if "textpos" in want and not _close(x["pos"], y["pos"]):
                return "The note %s sits at %s, but the target's sits at %s." % (_nm(y["text"]), _short(x["pos"]), _short(y["pos"]))
            if "arrow" in want and x["arrow"] != y["arrow"]:
                return "The target's note %s has an arrow, but yours does not (arrowprops=...)." % _nm(y["text"]) if y["arrow"] else "Your note %s has an arrow, but the target's does not." % _nm(y["text"])
        return None
    return _each(g, w, fn)

def _cmp_grid(g, w, o):
    want = _opts(o, "x,y")
    def fn(a, b):
        for k in ("x", "y"):
            if k in want and a[k + "grid"] != b[k + "grid"]:
                return "The %s grid lines are %s, but the target's are %s." % (k, "on" if a[k + "grid"] else "off", "on" if b[k + "grid"] else "off")
        return None
    return _each(g, w, fn)

def _cmp_size(g, w, o):
    want = _opts(o, "size,dpi")
    if "size" in want and not _close(g["size"], w["size"]):
        return "Your figure is %s by %s inches, but the target's is %s by %s (figsize=(width, height))." % (_num(g["size"][0]), _num(g["size"][1]), _num(w["size"][0]), _num(w["size"][1]))
    if "dpi" in want and abs(g["dpi"] - w["dpi"]) > 0.5:
        return "Your figure has dpi=%s, but the target has dpi=%s." % (_num(g["dpi"]), _num(w["dpi"]))
    return None

def _applied(F):
    d = (0.125, 0.9, 0.88, 0.11, 0.2, 0.2)
    return F["constrained"] or F["tightflag"] or any(abs(x - y) > 0.004 for x, y in zip(F["pars"], d))

def _cmp_layout(g, w, o):
    want = _opts(o, "any")
    if "constrained" in want:
        if g["constrained"] != w["constrained"]:
            return "The target uses constrained layout (layout=\"constrained\"), but yours does not." if w["constrained"] else "Your figure uses constrained layout, but the target does not."
        return None
    if _applied(w) and not _applied(g):
        return "The target spaces its plots with tight_layout() (or constrained layout), but yours keeps the default spacing, so labels may overlap."
    if not _applied(w) and _applied(g):
        return "Your figure has an automatic layout that the target does not use."
    return None

def _cmp_share(g, w, o):
    want = _opts(o, "x,y")
    def fn(a, b):
        for k in ("x", "y"):
            if k in want and a["share" + k] != b["share" + k]:
                return "The target's axes %s the %s axis (share%s=True), but yours %s." % ("share" if b["share" + k] else "do not share", k, k, "do not" if b["share" + k] else "do")
        return None
    return _each(g, w, fn)

def _cmp_aspect(g, w, o):
    def fn(a, b):
        x, y = a["aspect"], b["aspect"]
        same = (x == y) if isinstance(x, str) or isinstance(y, str) else abs(x - y) < 1e-6
        if not same:
            return "The aspect is %s, but the target's is %s (ax.set_aspect)." % (x, y)
        return None
    return _each(g, w, fn)

def _cmp_style(g, w, o):
    def fn(a, b):
        if not _samecolor(a["face"], b["face"]):
            return "The background of your plot is %s, but the target's is %s. A style sheet changes it (plt.style.use)." % (_cname(a["face"]), _cname(b["face"]))
        if a["xgrid"] != b["xgrid"] or a["ygrid"] != b["ygrid"]:
            return "The grid lines are %s, but the target's are %s. A style sheet can switch them on." % ("on" if a["ygrid"] else "off", "on" if b["ygrid"] else "off")
        return None
    return _each(g, w, fn)

def _cmp_axison(g, w, o):
    def fn(a, b):
        if a["axison"] != b["axison"]:
            return "The target %s the axes lines and ticks, but yours %s them." % ("shows" if b["axison"] else "hides", "shows" if a["axison"] else "hides")
        return None
    return _each(g, w, fn)


_ASPECTS = {"axes": _cmp_axes, "twin": _cmp_twin, "lines": _cmp_lines, "bars": _cmp_bars, "scatter": _cmp_scatter, "wedges": _cmp_wedges,
            "shapes": _cmp_shapes, "images": _cmp_images, "colorbar": _cmp_colorbar, "text": _cmp_text, "legend": _cmp_legend,
            "lim": _cmp_lim, "scale": _cmp_scale, "ticks": _cmp_ticks, "ticklabels": _cmp_ticklabels, "annot": _cmp_annot, "grid": _cmp_grid,
            "size": _cmp_size, "layout": _cmp_layout, "share": _cmp_share, "aspect": _cmp_aspect, "style": _cmp_style, "axison": _cmp_axison}

def compare_figs(got, want, look):
    """Return None when the two figure descriptions agree on everything in look, or a friendly sentence about the first difference."""
    for item in look:
        name, _, opts = item.partition(":")
        m = _ASPECTS[name](got, want, opts)
        if m:
            return m[0].upper() + m[1:]
    return None

# ---------------------------------------------------------------- the mission check

def _plain(code):
    return re.sub(r"#.*", "", code)

def run_check(req):
    code, solution, chk = req["code"], req["solution"], req.get("check") or {}
    pandas_on = bool(req.get("pandas"))
    out = {"passed": False, "message": "", "error": "", "output": "", "image": None, "target": None}
    plain = _plain(code)
    look = chk.get("look") or ["axes"]
    for variant in (0, 1):
        r = _run_code(code, variant, pandas_on)
        gf = None
        if variant == 0:
            out["output"] = r["out"][:2000]
            out["image"] = _png(r["fig"])
        if r["fig"] is not None and not r["err"]:
            gf = facts(r["fig"])
        s = _run_code(solution, variant, pandas_on)
        if s["err"]:
            out["message"] = "Mission bug: the example solution crashed. " + s["err"]
            return out
        if variant == 0:
            out["target"] = _png(s["fig"])
        sf = facts(s["fig"])
        if r["err"]:
            out["error"] = r["err"] if variant == 0 else "On a second set of data with the same names, your code crashed: " + r["err"]
            return out
        if variant == 0:
            for pattern, why in chk.get("forbid", []):
                if re.search(pattern, plain):
                    out["message"] = why
                    return out
        if r["fig"] is None:
            out["message"] = "I could not find a figure. Make one with fig, ax = plt.subplots() or plt.plot(...), and draw on it."
            return out
        problem = None
        if chk.get("saved") and chk["saved"] not in r["saved"]:
            problem = "I did not find the file %s. Save the figure with savefig(\"%s\")." % (chk["saved"], chk["saved"])
        if problem is None:
            problem = compare_figs(gf, sf, look)
        if problem is None and chk.get("extra"):
            try:
                exec(chk["extra"], {"ns": r["ns"], "ref": s["ns"], "fig": r["fig"], "ref_fig": s["fig"], "src": code, "plt": plt, "np": np, "variant": variant, "out": r["out"], "nfigs": r["nfigs"], "saved": r["saved"]})
            except AssertionError as e:
                problem = str(e) or "Not quite yet."
            except BaseException as e:
                problem = "My extra check crashed: %s: %s" % (type(e).__name__, e)
        if problem is not None:
            if variant == 0:
                out["message"] = problem
            else:
                out["message"] = "It works on the data you can see, but not on a second set of data with the same names. Do not type in numbers or labels you read from the data. Use the variables. Detail: " + problem
            return out
    for pattern, why in chk.get("require", []):
        if not re.search(pattern, plain):
            out["message"] = "The figure is right, but this mission asks you to practise something: " + why
            return out
    out["passed"] = True
    return out

def handle_json(req_json):
    try:
        req = json.loads(req_json)
        op = req.get("op")
        if op == "target":
            r = _run_code(req["solution"], 0, bool(req.get("pandas")))
            return json.dumps({"target": _png(r["fig"]), "error": r["err"]})
        if op == "warm":
            fig, ax = plt.subplots()
            ax.plot([1, 2], [1, 2])
            ax.set_title("warm up")
            _png(fig)
            plt.close("all")
            return json.dumps({"ok": True})
        return json.dumps(run_check(req))
    except BaseException as e:
        plt.close("all")
        return json.dumps({"passed": False, "message": "", "error": "Internal error: %s: %s" % (type(e).__name__, e), "output": "", "image": None, "target": None})
`;

export type RunResult = { passed: boolean; message: string; error: string; output: string; image: string | null; target: string | null };

/** What a mission checks. Each entry in look is an aspect, optionally followed by ":" and a comma list of details. */
export type Check = {
    /**
     * Aspects to compare, e.g. "axes", "lines:data,color,ls", "text:title,xlabel", "legend", "bars:pos,size,color,hist".
     * lines: data, color, ls, marker, lw, ms, label. bars: pos, size, color, stack, hist. scatter: pos, size, color.
     * text: title, xlabel, ylabel, suptitle. legend: labels, loc, title, ncol. lim/scale/ticks/ticklabels/grid/share: x, y (ticklabels also rot).
     * annot: text, pos, textpos, arrow. images: data, cmap, clim, extent. colorbar: label. size: size, dpi. layout: any, constrained.
     * Other aspects: twin, wedges, shapes, aspect, style, axison.
     */
    look: string[];
    /** [regex, message]: the code must not match */
    forbid?: [string, string][];
    /** [regex, message]: the code must match (checked last, when the figure is already right) */
    require?: [string, string][];
    /** The figure must have been saved to this file name */
    saved?: string;
    /** Python that asserts more things. It sees ns, ref, fig, ref_fig, src, plt, np, variant, out, nfigs, saved */
    extra?: string;
};
