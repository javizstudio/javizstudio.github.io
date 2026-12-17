// The Python that runs an OpenCV Lab mission. The same text runs in the browser (Pyodide, in a Web Worker) and in the tests.
//
// A run builds the test images for a "scene" and a "variant": 0 is the picture the player sees, 1 is a hidden picture of the same
// kind (other positions, sizes and colours). The player's code and the mission's solution both run on both variants, and the
// variable `result` is compared. An answer that only works on the visible picture (typed-in numbers or coordinates) fails on variant 1.
// All pictures are drawn with NumPy and OpenCV, so the repo has no image files. Everything is deterministic.

export const HARNESS = String.raw`
import warnings
warnings.filterwarnings("ignore")

import base64, builtins, contextlib, io, json, math, numbers, re, sys, traceback
import js
import numpy as np
import cv2

# ---------------------------------------------------------------- drawing helpers

def _rs(seed):
    return np.random.RandomState(seed)

def _noisy(img, sigma, seed):
    n = _rs(seed).normal(0, sigma, img.shape)
    return np.clip(img.astype(np.float32) + n, 0, 255).astype(np.uint8)

def _gradient(h, w, c1, c2):
    t = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :, None]
    a = np.array(c1, np.float32)[None, None, :]
    b = np.array(c2, np.float32)[None, None, :]
    return np.ascontiguousarray(np.broadcast_to(a + (b - a) * t, (h, w, 3)).astype(np.uint8))

def _gray(img):
    return cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

# ---------------------------------------------------------------- the scenes

def _shapes_base(v):
    h, w = (120, 160) if v == 0 else (110, 150)
    if v == 0:
        img = _gradient(h, w, (90, 50, 30), (140, 90, 60))
        cv2.rectangle(img, (30, 25), (80, 70), (40, 40, 220), -1)
        cv2.circle(img, (115, 80), 22, (60, 200, 60), -1)
        cv2.circle(img, (125, 30), 12, (40, 220, 240), -1)
    else:
        img = _gradient(h, w, (60, 70, 40), (110, 130, 70))
        cv2.rectangle(img, (75, 20), (125, 65), (40, 40, 220), -1)
        cv2.circle(img, (35, 75), 22, (60, 200, 60), -1)
        cv2.circle(img, (30, 25), 12, (40, 220, 240), -1)
    return img

def scene_shapes(v):
    return {"vars": {"img": _shapes_base(v)}, "truth": {}, "show": ["img"]}

def scene_balls(v):
    h, w = 120, 160
    img = _noisy(np.full((h, w, 3), 128, np.uint8), 2, 7 + v)
    cols = {"red": (0, 0, 255), "green": (0, 200, 0), "blue": (255, 0, 0), "yellow": (0, 255, 255)}
    if v == 0:
        balls = [("red", 30, 35, 16), ("green", 82, 30, 14), ("blue", 130, 40, 17), ("yellow", 55, 88, 15), ("green", 120, 92, 13)]
    else:
        balls = [("green", 28, 30, 15), ("blue", 78, 34, 13), ("red", 128, 32, 16), ("green", 60, 90, 17), ("yellow", 122, 88, 14), ("green", 20, 92, 11)]
    gm = np.zeros((h, w), np.uint8)
    for name, x, y, r in balls:
        cv2.circle(img, (x, y), r, cols[name], -1)
        if name == "green":
            cv2.circle(gm, (x, y), r, 255, -1)
    return {"vars": {"img": img}, "truth": {"green_mask": gm}, "show": ["img"]}

def _clean_scene(v):
    h, w = 120, 160
    img = _gradient(h, w, (200, 160, 120), (120, 190, 220)) if v == 0 else _gradient(h, w, (120, 200, 160), (200, 150, 230))
    cv2.rectangle(img, (25, 20) if v == 0 else (90, 25), (75, 75) if v == 0 else (140, 85), (30, 30, 200), -1)
    cv2.circle(img, (115, 80) if v == 0 else (45, 80), 24, (40, 160, 40), -1)
    cv2.rectangle(img, (10, 95), (70, 112), (50, 50, 50), -1)
    return img

def scene_noisy(v):
    return {"vars": {"img": _noisy(_clean_scene(v), 18, 21 + v)}, "truth": {"clean": _clean_scene(v)}, "show": ["img"]}

def scene_saltpepper(v):
    clean = _clean_scene(v)
    img = clean.copy()
    r = _rs(33 + v).rand(clean.shape[0], clean.shape[1])
    img[r < 0.03] = 0
    img[r > 0.97] = 255
    return {"vars": {"img": img}, "truth": {"clean": clean}, "show": ["img"]}

def scene_soft(v):
    return {"vars": {"img": cv2.GaussianBlur(_clean_scene(v), (9, 9), 0)}, "truth": {}, "show": ["img"]}

def scene_qr(v):
    n, k = 21, 4
    r = _rs(5 + v)
    m = (r.rand(n, n) > 0.5).astype(np.uint8)
    for (y0, x0) in ((0, 0), (0, n - 7), (n - 7, 0)):
        m[y0:y0 + 7, x0:x0 + 7] = 1
        m[y0 + 1:y0 + 6, x0 + 1:x0 + 6] = 0
        m[y0 + 2:y0 + 5, x0 + 2:x0 + 5] = 1
    big = np.kron(1 - m, np.ones((k, k), np.uint8)) * 255
    return {"vars": {"small": np.ascontiguousarray(big.astype(np.uint8))}, "truth": {}, "show": ["small"]}

def scene_doc(v):
    pw, ph = 200, 280
    paper = np.full((ph, pw, 3), (238, 242, 246), np.uint8)
    title, stamp = ("INVOICE", "PAID") if v == 0 else ("RECEIPT", "SENT")
    cv2.putText(paper, title, (14, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.1 if v == 0 else 0.95, (60, 60, 60), 3)
    for i in range(9 if v == 0 else 7):
        y = 70 + i * (20 if v == 0 else 26)
        cv2.line(paper, (14, y), (14 + ((170 if i % 3 else 110) if v == 0 else (90 + 17 * i)), y), (120, 120, 120), 2)
    cv2.circle(paper, (150, 235), 26, (40, 40, 200), 3)
    cv2.putText(paper, stamp, (128, 241), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (40, 40, 200), 2)
    h, w = 260, 220
    desk = _noisy(_gradient(h, w, (50, 80, 110), (70, 100, 130)), 5, 9 + v)
    quad = np.float32([[40, 22], [178, 40], [196, 236], [22, 206]]) if v == 0 else np.float32([[30, 35], [190, 20], [180, 238], [48, 222]])
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [pw - 1, 0], [pw - 1, ph - 1], [0, ph - 1]]), quad)
    warped = cv2.warpPerspective(paper, M, (w, h), flags=cv2.INTER_LINEAR)
    m = cv2.warpPerspective(np.full((ph, pw), 255, np.uint8), M, (w, h), flags=cv2.INTER_NEAREST)
    img = np.where(m[:, :, None] > 0, warped, desk).astype(np.uint8)
    return {"vars": {"img": img, "pts": quad.copy()}, "truth": {"paper": paper}, "show": ["img"]}

def scene_gray_obj(v):
    h, w = 120, 160
    g = np.tile(np.linspace(50, 90, w, dtype=np.float32), (h, 1))
    if v == 0:
        cv2.circle(g, (50, 60), 28, 180, -1)
        cv2.rectangle(g, (95, 25), (140, 85), 180, -1)
    else:
        cv2.circle(g, (110, 55), 30, 180, -1)
        cv2.rectangle(g, (20, 70), (75, 105), 180, -1)
    gray = np.clip(g + _rs(3 + v).normal(0, 8, g.shape), 0, 255).astype(np.uint8)
    return {"vars": {"gray": gray}, "truth": {}, "show": ["gray"]}

def scene_bimodal(v):
    h, w = 120, 160
    g = np.full((h, w), 40, np.float32)
    if v == 0:
        cv2.circle(g, (45, 55), 30, 115, -1)
        cv2.rectangle(g, (90, 30), (145, 95), 115, -1)
    else:
        cv2.circle(g, (115, 60), 32, 120, -1)
        cv2.rectangle(g, (15, 20), (70, 60), 120, -1)
        cv2.rectangle(g, (30, 80), (95, 105), 120, -1)
    gray = np.clip(g + _rs(8 + v).normal(0, 7, g.shape), 0, 255).astype(np.uint8)
    return {"vars": {"gray": gray}, "truth": {}, "show": ["gray"]}

def scene_text(v):
    h, w = 120, 160
    g = np.tile(np.linspace(215, 100, w, dtype=np.float32), (h, 1)).astype(np.uint8)
    a, b = ("Hello cv2", "Pixels 123") if v == 0 else ("Open CV 4", "Edges 987")
    cv2.putText(g, a, (8, 45), cv2.FONT_HERSHEY_SIMPLEX, 0.9, 60, 2)
    cv2.putText(g, b, (8, 95), cv2.FONT_HERSHEY_SIMPLEX, 0.9, 40, 2)
    gray = np.clip(g.astype(np.float32) + _rs(4 + v).normal(0, 3, g.shape), 0, 255).astype(np.uint8)
    return {"vars": {"gray": gray}, "truth": {}, "show": ["gray"]}

def _bw_shapes(v, specks=False, holes=False):
    h, w = 120, 180
    bw = np.zeros((h, w), np.uint8)
    cells = [(30, 30), (90, 30), (150, 30), (30, 90), (90, 90), (150, 90)]
    if v == 0:
        plan = ["rect", "circle", "tri", "ring", "diamond", "rect2"]
    else:
        plan = ["rect3", "rect", "rect2", "ring", "diamond", None]
    for (cx, cy), kind in zip(cells, plan):
        if kind == "rect":
            cv2.rectangle(bw, (cx - 20, cy - 15), (cx + 20, cy + 15), 255, -1)
        elif kind == "rect2":
            cv2.rectangle(bw, (cx - 12, cy - 18), (cx + 12, cy + 18), 255, -1)
        elif kind == "rect3":
            cv2.rectangle(bw, (cx - 26, cy - 24), (cx + 26, cy + 24), 255, -1)
        elif kind == "circle":
            cv2.circle(bw, (cx, cy), 26, 255, -1)
        elif kind == "tri":
            cv2.fillPoly(bw, [np.array([[cx, cy - 22], [cx - 22, cy + 18], [cx + 22, cy + 18]], np.int32)], 255)
        elif kind == "ring":
            cv2.circle(bw, (cx, cy), 20, 255, -1)
            cv2.circle(bw, (cx, cy), 9, 0, -1)
        elif kind == "diamond":
            cv2.fillPoly(bw, [np.array([[cx, cy - 22], [cx + 22, cy], [cx, cy + 22], [cx - 22, cy]], np.int32)], 255)
    quads = sum(1 for k in plan if k in ("rect", "rect2", "rect3", "diamond"))
    return bw, len([k for k in plan if k]), quads

def scene_blobs(v):
    bw, n, quads = _bw_shapes(v)
    return {"vars": {"bw": bw}, "truth": {"shapes": n, "quads": quads}, "show": ["bw"]}

def scene_specks(v):
    bw, n, quads = _bw_shapes(v)
    clean = bw.copy()
    r = _rs(51 + v)
    noisy = bw.copy()
    far = cv2.dilate(clean, np.ones((9, 9), np.uint8))
    for _ in range(160):
        x, y = r.randint(0, bw.shape[1]), r.randint(0, bw.shape[0])
        if far[y, x] == 0:
            noisy[y, x] = 255
    return {"vars": {"bw": noisy}, "truth": {"clean": clean}, "show": ["bw"]}

def scene_holes(v):
    bw, n, quads = _bw_shapes(v)
    clean = bw.copy()
    r = _rs(61 + v)
    noisy = bw.copy()
    erode = cv2.erode(clean, np.ones((9, 9), np.uint8))
    ys, xs = np.nonzero(erode)
    for i in r.choice(len(ys), 40, replace=False):
        noisy[ys[i], xs[i]] = 0
    return {"vars": {"bw": noisy}, "truth": {"clean": clean}, "show": ["bw"]}

def scene_coins(v):
    h, w = 120, 180
    img = np.full((h, w, 3), 45, np.uint8)
    xs = [25, 68, 111, 154]
    ys = [34, 88]
    cells = [(x, y) for y in ys for x in xs]
    use = [0, 1, 3, 4, 6, 7] if v == 0 else [0, 1, 2, 3, 4, 5, 6, 7]
    r = _rs(77 + v)
    for i in use:
        cx, cy = cells[i]
        cx += int(r.randint(-4, 5))
        cy += int(r.randint(-4, 5))
        rad = int(r.randint(14, 19))
        cv2.circle(img, (cx, cy), rad, (40, 160, 210), -1)
        cv2.circle(img, (cx, cy), rad - 5, (30, 130, 180), 2)
    for _ in range(6):
        x, y = int(r.randint(3, w - 3)), int(r.randint(3, h - 3))
        if int(img[y, x].sum()) == 135:
            cv2.circle(img, (x, y), 1, (40, 160, 210), -1)
    img = _noisy(img, 4, 15 + v)
    return {"vars": {"img": img}, "truth": {"coins": len(use)}, "show": ["img"]}

def scene_road(v):
    h, w = 150, 200
    img = _noisy(np.full((h, w, 3), 70, np.uint8), 3, 41 + v)
    if v == 0:
        lines = [(30, 149, 85, 70), (170, 149, 115, 70)]
    else:
        lines = [(18, 149, 80, 75), (182, 149, 122, 75)]
    for (x1, y1, x2, y2) in lines:
        cv2.line(img, (x1, y1), (x2, y2), (240, 240, 240), 4)
    return {"vars": {"img": img}, "truth": {"lanes": lines}, "show": ["img"]}

def scene_discs(v):
    h, w = 120, 160
    g = np.full((h, w), 40, np.uint8)
    r = _rs(90 + v)
    xs = [22, 62, 102, 140]
    ys = [32, 85]
    cells = [(x, y) for y in ys for x in xs]
    use = [0, 2, 3, 5, 6] if v == 0 else [0, 1, 2, 4, 5, 6, 7]
    for i in use:
        cx, cy = cells[i]
        cv2.circle(g, (cx + int(r.randint(-3, 4)), cy + int(r.randint(-3, 4))), int(r.randint(12, 18)), 190, -1)
    g = cv2.GaussianBlur(g, (3, 3), 0)
    gray = np.clip(g.astype(np.float32) + r.normal(0, 4, g.shape), 0, 255).astype(np.uint8)
    return {"vars": {"gray": gray}, "truth": {"discs": len(use)}, "show": ["gray"]}

def _logo():
    t = np.full((24, 24), 30, np.uint8)
    cv2.rectangle(t, (9, 2), (14, 21), 235, -1)
    cv2.rectangle(t, (2, 9), (21, 14), 235, -1)
    cv2.line(t, (0, 0), (23, 23), 120, 2)
    return t

def scene_shelf(v):
    h, w = 120, 160
    g = np.full((h, w), 95, np.uint8)
    r = _rs(120 + v)
    for _ in range(7):
        x, y = int(r.randint(5, w - 30)), int(r.randint(5, h - 30))
        if r.rand() > 0.5:
            cv2.circle(g, (x + 10, y + 10), int(r.randint(6, 11)), int(r.randint(150, 230)), -1)
        else:
            cv2.rectangle(g, (x, y), (x + int(r.randint(10, 24)), y + int(r.randint(10, 24))), int(r.randint(30, 70)), -1)
    ox, oy = (96, 40) if v == 0 else (35, 70)
    g[oy:oy + 24, ox:ox + 24] = _logo()
    gray = np.clip(g.astype(np.float32) + r.normal(0, 3, g.shape), 0, 255).astype(np.uint8)
    return {"vars": {"gray": gray, "tpl": _logo()}, "truth": {"pos": (ox, oy)}, "show": ["gray", "tpl"]}

def scene_dull(v):
    img = _shapes_base(v)
    g = _gray(img).astype(np.float32)
    dull = (90 + g * 60.0 / 255.0).astype(np.uint8)
    return {"vars": {"gray": dull}, "truth": {}, "show": ["gray"]}

SCENES = {k[6:]: f for k, f in list(globals().items()) if k.startswith("scene_")}

def build_scene(name, variant):
    return SCENES[name](1 if variant else 0)

# ---------------------------------------------------------------- running code

def _hint(e, text):
    if isinstance(e, ValueError) and re.search(r"expected 3, got 2|not enough values to unpack", text) and "unpack" in text:
        return "  (OpenCV 4 returns two values from findContours: contours, hierarchy. OpenCV 3 returned three.)"
    if isinstance(e, KeyError) or isinstance(e, NameError):
        return "  (Check the spelling. The ready-made variables are listed under the picture.)"
    if "NoneType" in text:
        return "  (Something returned None. Did a function find nothing, or did a variable not get set?)"
    if isinstance(e, cv2.error) and ("not implemented" in text or "imshow" in text or "Rebuild" in text):
        return "  (A window cannot open in the browser. Put your picture in result and I show it for you.)"
    if isinstance(e, cv2.error):
        return "  (OpenCV is picky about argument types and shapes. Check the cheat sheet for the right order.)"
    return ""

def _where(e):
    mine = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == "<your code>"]
    line = mine[-1].lineno if mine else getattr(e, "lineno", None)
    if isinstance(e, SyntaxError):
        text = "SyntaxError: " + (e.msg or "invalid syntax")
    else:
        parts = "".join(traceback.format_exception_only(type(e), e)).strip().splitlines()
        text = parts[-1] if parts else type(e).__name__
        if isinstance(e, cv2.error):
            msg = str(e)
            m = re.search(r"error: \(-?\d+:[^)]*\)\s*(.*)", msg.replace("\n", " "))
            text = "cv2.error: " + ((m.group(0) if m else msg).strip())[:260]
    return ("line %d: " % line if line else "") + text + _hint(e, text)

def _trace_global(frame, event, arg):
    return _trace_line if frame.f_code.co_filename == "<your code>" else None

def _trace_line(frame, event, arg):
    if event == "line":
        js.ocvLine = frame.f_lineno
    return _trace_line

def _run_code(code, scene, variant, trace=False):
    sc = build_scene(scene, variant)
    ns = {"__name__": "__main__", "cv2": cv2, "np": np}
    ns.update(sc["vars"])
    orig = {k: (x.copy() if isinstance(x, np.ndarray) else x) for k, x in sc["vars"].items()}
    buf = io.StringIO()
    err = ""
    with contextlib.redirect_stdout(buf):
        try:
            compiled = compile(code, "<your code>", "exec")
            if trace:
                # A failed OpenCV check cannot be caught in Python (it is fatal in Pyodide), so remember the line: the page reads js.ocvLine
                js.ocvLine = 0
                sys.settrace(_trace_global)
            exec(compiled, ns)
        except BaseException as e:
            err = _where(e)
        finally:
            sys.settrace(None)
    return ns, orig, sc, buf.getvalue(), err

# ---------------------------------------------------------------- pictures to show

def _png(a):
    if a.dtype == bool:
        a = a.astype(np.uint8) * 255
    ok, buf = cv2.imencode(".png", np.ascontiguousarray(a))
    return base64.b64encode(buf.tobytes()).decode("ascii") if ok else ""

def _is_image(x):
    return isinstance(x, np.ndarray) and x.dtype in (np.uint8, np.bool_) and x.ndim in (2, 3) and x.size > 0 and (x.ndim == 2 or x.shape[2] in (1, 3)) and x.shape[0] <= 1200 and x.shape[1] <= 1200

def _tile(name, a, note=""):
    a = np.squeeze(a, 2) if a.ndim == 3 and a.shape[2] == 1 else a
    return {"name": name, "png": _png(a), "w": int(a.shape[1]), "h": int(a.shape[0]), "note": note}

def _describe(name, x):
    if isinstance(x, np.ndarray):
        return "%s: array, shape %s, dtype %s" % (name, tuple(int(d) for d in x.shape), x.dtype)
    return "%s: %s" % (name, type(x).__name__ if not isinstance(x, (int, float)) else x)

def _draw_lines(img, lines):
    out = img.copy()
    if out.ndim == 2:
        out = cv2.cvtColor(out, cv2.COLOR_GRAY2BGR)
    try:
        for s in np.asarray(lines).reshape(-1, 4)[:200]:
            cv2.line(out, (int(s[0]), int(s[1])), (int(s[2]), int(s[3])), (0, 0, 255), 1)
    except Exception:
        pass
    return out

def _text(v):
    if isinstance(v, np.ndarray):
        if v.size <= 40:
            return "array %s\n%s" % (tuple(int(d) for d in v.shape), np.array2string(v, separator=", "))
        return "array of shape %s, dtype %s, min %s, max %s" % (tuple(int(d) for d in v.shape), v.dtype, v.min(), v.max())
    if isinstance(v, (float, np.floating)):
        return str(round(float(v), 5))
    return repr(v)[:400]

# ---------------------------------------------------------------- comparing

def _is_num(x):
    return isinstance(x, (numbers.Number, np.number)) and not isinstance(x, (bool, np.bool_))

def _metric(got, want, kind, tol):
    """True when the two pictures match."""
    if kind == "mask":
        a, b = got > 127, want > 127
        union = int((a | b).sum())
        return True if union == 0 else (int((a & b).sum()) / union) >= tol
    diff = np.abs(got.astype(np.int16) - want.astype(np.int16))
    if tol <= 0:
        return not diff.any()
    return float(diff.mean()) <= tol

def _same_picture(got, want, kind, tol):
    if got.shape != want.shape:
        return False
    return _metric(got, want, kind, tol)

def _describe_diff(got, want, kind, tol):
    diff = np.abs(got.astype(np.int16) - want.astype(np.int16))
    if kind == "mask":
        a, b = got > 127, want > 127
        union = max(1, int((a | b).sum()))
        return "Your mask overlaps the right one by %d%%, but it needs at least %d%%." % (round(100 * int((a & b).sum()) / union), round(100 * tol))
    if tol <= 0:
        return "%d of %d pixel values are different (mean difference %.1f). For this mission every pixel has to match." % (int((diff > 0).sum()), diff.size, float(diff.mean()))
    return "The picture is different from the expected one (mean pixel difference %.1f, allowed %.1f)." % (float(diff.mean()), tol)

def _compare_image(got, want, o, trapenv):
    kind = o.get("kind", "image")
    tol = o.get("tol", 0 if kind == "image" else 0.95)
    if not isinstance(got, np.ndarray):
        return "I expected a picture (a NumPy array), but your result is %s." % ("a " + type(got).__name__)
    if kind == "mask" and got.dtype == bool:
        got = got.astype(np.uint8) * 255
    if got.dtype != np.uint8:
        return "Your picture has dtype %s, but I expected uint8 (whole numbers from 0 to 255). Convert it with .astype(np.uint8) or cv2.convertScaleAbs()." % got.dtype
    if want.ndim == 3 and got.ndim == 2:
        return "Your picture has one channel (grayscale), but I expected a colour picture with 3 channels."
    if want.ndim == 2 and got.ndim == 3:
        return "Your picture has %d channels (colour), but I expected a grayscale picture with one channel. Convert it, for example with cv2.cvtColor." % got.shape[2]
    if got.shape != want.shape:
        swapped = got.shape[:2] == want.shape[:2][::-1] and got.shape[:2] != want.shape[:2]
        extra = " Your height and width look swapped. OpenCV functions such as resize and warpAffine take the size as (width, height), but .shape is (height, width)." if swapped else ""
        return "Your picture is %d wide and %d tall, but I expected %d wide and %d tall.%s" % (got.shape[1], got.shape[0], want.shape[1], want.shape[0], extra)
    if kind == "mask" and not got.any() and want.any():
        return "Your mask is completely black. Nothing was selected. Check the range or the colour space."
    if kind == "mask" and got.max() <= 1 and got.any():
        return "Your mask uses 0 and 1, but OpenCV masks use 0 and 255 (white means selected)."
    if _metric(got, want, kind, tol):
        return None
    if o.get("bgr", True) and got.ndim == 3 and _same_picture(got[:, :, ::-1], want, kind, tol):
        return "The colours look swapped. OpenCV stores colours as BGR (blue, green, red), not RGB. Check the order of your channels and colour codes."
    if kind == "mask" and _metric(255 - got, want, kind, tol):
        return "Your mask is upside down: the selected pixels are black and the rest is white. Check the threshold type or the range."
    for expr, why in o.get("traps", []):
        try:
            alt = eval(expr, dict(trapenv))
            if isinstance(alt, np.ndarray) and alt.dtype == bool:
                alt = alt.astype(np.uint8) * 255
            if isinstance(alt, np.ndarray) and _same_picture(alt, got, kind, 0 if kind == "image" else 0.99):
                return why
        except Exception:
            pass
    return _describe_diff(got, want, kind, tol)

def _flat(x):
    return np.asarray(x, dtype=np.float64).ravel()

def compare(got, want, o, trapenv):
    """Return None when got matches want, or a friendly sentence about the difference."""
    kind = o.get("kind", "image")
    tol = o.get("tol", 0)
    if kind in ("none", "lines"):
        return None
    if kind in ("image", "mask"):
        return _compare_image(got, want, o, trapenv)
    if kind == "int":
        if isinstance(got, (bool, np.bool_)) or not _is_num(got):
            return "I expected a whole number, but your result is %s." % _text(got)[:60]
        if float(got) != int(float(got)) or int(got) != int(want):
            for expr, why in o.get("traps", []):
                try:
                    if int(eval(expr, dict(trapenv))) == int(got):
                        return why
                except Exception:
                    pass
            return "Your result is %s, but I expected %d." % (_text(got), int(want))
        return None
    if kind == "number":
        if isinstance(got, (bool, np.bool_)) or not _is_num(got):
            return "I expected a single number, but your result is %s." % _text(got)[:60]
        if abs(float(got) - float(want)) > max(tol, 1e-9):
            return "Your result is %s, but I expected %s." % (_text(got), _text(float(want)))
        return None
    # values: a list, tuple or array of numbers
    try:
        g = _flat(got)
    except Exception:
        return "I expected numbers (a tuple, list or array), but your result is %s." % _text(got)[:60]
    w = _flat(want)
    if len(g) != len(w):
        return "Your result has %d numbers, but I expected %d." % (len(g), len(w))
    if np.allclose(g, w, atol=tol, rtol=0):
        return None
    if o.get("bgr", False) and np.allclose(g[::-1], w, atol=tol, rtol=0):
        return "Those are the right numbers in the wrong order. OpenCV stores colours as BGR (blue, green, red), not RGB."
    for expr, why in o.get("traps", []):
        try:
            alt = eval(expr, dict(trapenv))
            if np.allclose(_flat(alt), g, atol=0):
                return why
        except Exception:
            pass
    return "Your result is %s, but I expected %s." % (_text(got)[:80], _text(want)[:80])

# ---------------------------------------------------------------- the mission check

def _plain(code):
    return re.sub(r"#.*", "", code)

GENERIC_FORBID = [
    (r"cv2\.imread\s*\(", "There are no image files here. Use the ready-made picture variable instead (it is listed under the picture)."),
    (r"cv2\.(imshow|waitKey|namedWindow|destroyAllWindows)\s*\(", "A window cannot open in the browser. Put your picture in result and I show it next to the original."),
    (r"cv2\.imwrite\s*\(", "There is no disk to write to here. Put your picture in result and I show it."),
]

def _vars_of(sc):
    return [_describe(k, x) for k, x in sc["vars"].items()]

def _inputs(sc):
    return [_tile(k, sc["vars"][k]) for k in sc["show"] if _is_image(sc["vars"][k])]

def run_check(req):
    code, solution, chk, scene = req["code"], req["solution"], req.get("check") or {}, req["scene"]
    out = {"passed": False, "message": "", "error": "", "output": "", "inputs": [], "got": None, "want": None, "text": None, "vars": []}
    plain = _plain(code)
    kind = chk.get("kind", "image")
    for pattern, why in GENERIC_FORBID + [tuple(x) for x in chk.get("forbid", [])]:
        if re.search(pattern, plain):
            out["message"] = why
            return out
    for variant in (0, 1):
        ns, orig, sc, printed, err = _run_code(code, scene, variant, True)
        if variant == 0:
            out["output"] = printed[:2000]
            out["inputs"] = _inputs(sc)
            out["vars"] = _vars_of(sc)
        if err:
            out["error"] = err if variant == 0 else "On a second picture of the same kind, your code crashed: " + err
            return out
        if "result" not in ns:
            out["message"] = "I could not find a variable called result. Finish your code with result = ... so I can look at your answer."
            return out
        got = ns["result"]
        rns, _, rsc, _, rerr = _run_code(solution, scene, variant)
        if rerr:
            out["message"] = "Mission bug: the example solution crashed. " + rerr
            return out
        want = rns["result"]
        if variant == 0:
            if kind == "lines" and got is not None:
                out["got"] = _tile("your lines", _draw_lines(sc["vars"][sc["show"][0]], got))
            elif _is_image(got):
                out["got"] = _tile("your result", got)
            else:
                out["text"] = _text(got)
            if kind in ("image", "mask") and _is_image(want):
                out["want"] = _tile("target", want)
        problem = None
        keep = chk.get("keep", [k for k, x in sc["vars"].items() if isinstance(x, np.ndarray)])
        for name in keep:
            if not np.array_equal(ns[name], orig[name]) or ns[name].dtype != orig[name].dtype or ns[name].shape != orig[name].shape:
                problem = "Your code changed %s itself. Drawing and other in-place changes modify the original array. Work on a copy: out = %s.copy()." % (name, name)
                break
        env = {"np": np, "cv2": cv2}
        env.update({k: (x.copy() if isinstance(x, np.ndarray) else x) for k, x in rsc["vars"].items()})
        env.update(rsc["truth"])
        if problem is None:
            problem = compare(got, want, chk, env)
        if problem is None and chk.get("extra"):
            try:
                exec(chk["extra"], {"got": got, "ns": ns, "ref": rns, "truth": sc["truth"], "orig": orig, "src": code, "variant": variant, "np": np, "cv2": cv2, "want": want})
            except AssertionError as e:
                problem = str(e) or "Not quite yet."
            except BaseException as e:
                problem = "My extra check crashed: %s: %s" % (type(e).__name__, e)
        if problem is not None:
            if variant == 0:
                out["message"] = problem
            else:
                out["message"] = "It works on the picture you can see, but not on a second picture of the same kind. Do not type in coordinates, sizes or numbers you read from the picture. Let OpenCV and NumPy find them. Detail: " + problem
            return out
    out["passed"] = True
    return out

def handle_json(req_json):
    try:
        req = json.loads(req_json)
        if req.get("op") == "peek":
            sc = build_scene(req["scene"], 0)
            return json.dumps({"inputs": _inputs(sc), "vars": _vars_of(sc)})
        return json.dumps(run_check(req))
    except BaseException as e:
        return json.dumps({"passed": False, "message": "", "error": "Internal error: %s: %s" % (type(e).__name__, e), "output": "", "inputs": [], "got": None, "want": None, "text": None, "vars": []})
`;

export type Tile = { name: string; png: string; w: number; h: number; note: string };

export type RunResult = {
    passed: boolean;
    message: string;
    error: string;
    output: string;
    inputs: Tile[];
    got: Tile | null;
    want: Tile | null;
    text: string | null;
    vars: string[];
};

export type PeekResult = { inputs: Tile[]; vars: string[] };

/** Options for comparing the player's `result` with the solution's. Everything but kind is optional. */
export type Check = {
    /**
     * image: a picture, tol = allowed mean pixel difference (0 = every pixel exact)
     * mask:  a black and white picture, tol = lowest overlap (IoU, default 0.95)
     * int / number / values: a whole number, a number (tol = allowed difference), or a list/tuple/array of numbers (tol each)
     * lines: no comparison, the extra check decides (the result is drawn on the picture)
     * none:  no comparison, the extra check decides
     */
    kind?: "image" | "mask" | "int" | "number" | "values" | "lines" | "none";
    tol?: number;
    /** Report swapped colours (BGR vs RGB) as a friendly message. Default true for pictures. Switch off when the swap is the goal. */
    bgr?: boolean;
    /** Scene variables that must be unchanged after the code ran. Default: every array of the scene. */
    keep?: string[];
    /** [regex, message]: the code must not match */
    forbid?: [string, string][];
    /** [python expression, message]: when the player's result equals this plausible wrong answer, say why. The expression sees the scene variables, np and cv2. */
    traps?: [string, string][];
    /** Python that asserts more things. It sees got, want, ns (player), ref (solution), truth, orig, src, variant, np, cv2 */
    extra?: string;
};
