// The Python that runs a Pandas Dojo mission. The same text runs in the browser (Pyodide, in a Web Worker) and in the tests.
//
// A run builds fresh tables for a "variant": 0 is the data the player sees, 1 is hidden data with the same columns but
// different rows and values. The player's code and the mission's solution both run on both variants, and the variable
// `result` is compared. An answer that only works on the visible data (hard-coded numbers, row positions) fails on variant 1.

export const HARNESS = String.raw`
import warnings
warnings.filterwarnings("ignore")

import builtins, contextlib, io, json, math, numbers, re, traceback
from datetime import date, timedelta
import numpy as np
import pandas as pd

# ---------------------------------------------------------------- the data

class _Rng:
    """A tiny deterministic random generator, so every run builds the same tables."""
    def __init__(self, seed):
        self.s = seed
    def next(self, n):
        self.s = (self.s * 1103515245 + 12345) & 0x7FFFFFFF
        return (self.s >> 12) % n

_PRODUCTS = [
    ("Espresso", "Coffee", 2.50, 0.60), ("Latte", "Coffee", 3.50, 0.90), ("Cappuccino", "Coffee", 3.60, 0.95),
    ("Green Tea", "Tea", 2.80, 0.40), ("Chai", "Tea", 3.20, 0.55),
    ("Croissant", "Bakery", 2.20, 0.80), ("Muffin", "Bakery", 2.60, 0.85), ("Bagel", "Bakery", 2.90, 0.70),
    ("Sandwich", "Food", 5.50, 2.10), ("Salad", "Food", 6.50, 2.60),
]
_BUMP = [0.0, 0.2, 0.0, 0.1, 0.3, 0.0, 0.2, 0.1, 0.5, 0.0]
_FIRST = ["Ava", "Ben", "Cara", "Dan", "Eve", "Finn", "Gina", "Hugo", "Isla", "Jack", "Kim", "Leo",
          "Mia", "Noah", "Olive", "Pete", "Quinn", "Rosa", "Sam", "Tara", "Uma", "Vic", "Wendy", "Zed"]
_LAST = ["Smith", "Johnson", "Anderson", "Wilson", "Thompson", "Brown", "Taylor", "Davies", "Evans", "Walker", "Wright", "Green"]
_CITIES = ["Leeds", "Bath", "York", "Bristol"]
_STORES = ["North", "South", "Central"]

def _day(base, k):
    return (base + timedelta(days=k)).isoformat()

def build_data(variant=0):
    v = 1 if variant else 0
    r = _Rng(11 if v == 0 else 9021)

    # products (variant 1 has new prices and a product nobody buys)
    plist = [(n, c, round(p + (_BUMP[i] if v else 0.0), 2), cost) for i, (n, c, p, cost) in enumerate(_PRODUCTS)]
    if v:
        plist.append(("Brownie", "Bakery", 3.10, 1.00))
    products = pd.DataFrame(plist, columns=["product", "category", "price", "cost"])
    unsold = {"Salad"} if v == 0 else {"Bagel", "Salad", "Brownie"}
    sellable = [p for p in plist if p[0] not in unsold]

    # customers
    nc = 18 if v == 0 else 22
    crow = []
    for i in range(nc):
        name = _FIRST[(i * 5 + (3 if v else 0)) % len(_FIRST)] + " " + _LAST[(i * 7 + (2 if v else 0)) % len(_LAST)]
        crow.append((i + 1, name, _CITIES[(i + r.next(3)) % 4], _day(date(2023, 1, 1), i * 17 + r.next(9)), (i % 4 == 0) or r.next(6) == 0))
    customers = pd.DataFrame(crow, columns=["customer_id", "name", "city", "signup_date", "vip"])

    # sales: the last 3 customers never buy, and some orders come from guests (customer_id 99, not in customers)
    n = 150 if v == 0 else 190
    span = 90 if v == 0 else 100
    base = date(2024, 1, 1) if v == 0 else date(2024, 2, 5)
    active = nc - 3
    srow = []
    for i in range(n):
        d = _day(base, (i * span) // n + r.next(2))
        cust = 99 if r.next(14) == 0 else 1 + min(r.next(active), r.next(active))
        p = sellable[min(r.next(len(sellable)), r.next(len(sellable)))]
        qty = 1 + r.next(4) if r.next(12) else 6
        srow.append((1000 + i, d, cust, p[0], p[1], qty, p[2], _STORES[r.next(3)]))
    sales = pd.DataFrame(srow, columns=["order_id", "date", "customer_id", "product", "category", "qty", "price", "store"])

    # a daily price series
    days = 60 if v == 0 else 75
    x = 100.0 if v == 0 else 80.0
    closes, vols = [], []
    for i in range(days):
        x += (r.next(9) - 4) * 0.5 + 0.1
        closes.append(round(x, 2))
        vols.append(1000 + r.next(500) * 10)
    prices = pd.DataFrame({
        "date": pd.date_range("2024-01-01" if v == 0 else "2024-03-01", periods=days, freq="D"),
        "close": closes,
        "volume": vols,
    })

    # leads: messy sign-ups with gaps, odd spacing and capitals, text numbers and duplicates
    nl = 28 if v == 0 else 34
    lrow = []
    for i in range(nl):
        fn = _FIRST[(i * 3 + 1 + (5 if v else 0)) % len(_FIRST)]
        ln = _LAST[(i * 5 + 2) % len(_LAST)]
        name = [fn + " " + ln, "  " + fn.lower() + " " + ln.lower() + " ", fn.upper() + " " + ln.upper(), fn + " " + ln + "  "][r.next(4)]
        mail = fn.lower() + "." + ln.lower() + "@mail.com"
        email = None if r.next(7) == 0 else [mail, "  " + fn + "." + ln + "@Mail.com ", mail.upper(), mail][r.next(4)]
        city = None if r.next(5) == 0 else (_CITIES + ["Hull"])[r.next(5)]
        age = None if r.next(5) == 0 else float(18 + r.next(50))
        k = r.next(8)
        spend = "n/a" if k == 0 else ("" if k == 1 else "%.2f" % (5 + r.next(900) / 10))
        lrow.append([i + 1, name, email, city, age, spend, _day(date(2023, 6, 1), i * 3 + r.next(3))])
    nxt = nl + 1
    for k in (2, 5, 9):  # exact duplicate rows
        lrow.insert(k + 3, list(lrow[k]))
    extra = 0
    for k in range(len(lrow)):
        if extra < 2 and k > 3 and lrow[k][2] is not None and k % 3 == 1:
            row = list(lrow[k])
            row[0] = nxt
            row[2] = " " + str(row[2]).strip().upper() + " "
            row[5] = "%.2f" % (10 + r.next(500) / 10)
            lrow.append(row)
            nxt += 1
            extra += 1
    leads = pd.DataFrame(lrow, columns=["lead_id", "name", "email", "city", "age", "spend", "signup"])

    # one row per manager, but one store has two (a hand-over), which is a trap for merges
    if v == 0:
        stores = pd.DataFrame([("North", "Ana"), ("South", "Ben"), ("Central", "Cy"), ("North", "Dee")], columns=["store", "manager"])
    else:
        stores = pd.DataFrame([("North", "Eli"), ("South", "Fay"), ("Central", "Gus"), ("Central", "Hal")], columns=["store", "manager"])

    return {"sales": sales, "customers": customers, "products": products, "prices": prices, "leads": leads, "stores": stores}

# ---------------------------------------------------------------- running code

def _where(e):
    mine = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == "<your code>"]
    line = mine[-1].lineno if mine else getattr(e, "lineno", None)
    if isinstance(e, SyntaxError):
        text = "SyntaxError: " + (e.msg or "invalid syntax")
    else:
        text = "".join(traceback.format_exception_only(type(e), e)).strip().splitlines()
        text = text[-1] if text else type(e).__name__
    if isinstance(e, KeyError):
        text += "  (there is no column or label with that name. Check the Data tab for the exact names.)"
    return ("line %d: " % line if line else "") + text

def _run_code(code, variant):
    data = build_data(variant)
    orig = {k: v.copy() for k, v in data.items()}
    ns = {"__name__": "__main__", "pd": pd, "np": np}
    ns.update(data)
    buf = io.StringIO()
    err = ""
    with contextlib.redirect_stdout(buf):
        try:
            exec(compile(code, "<your code>", "exec"), ns)
        except BaseException as e:
            err = _where(e)
    return ns, orig, buf.getvalue(), err

# ---------------------------------------------------------------- comparing

def _isnull(v):
    if v is None or v is pd.NaT or v is pd.NA:
        return True
    return bool(isinstance(v, (float, np.floating)) and v != v)

def _isbool(v):
    return isinstance(v, (bool, np.bool_))

def _same(a, b, tol):
    na, nb = _isnull(a), _isnull(b)
    if na or nb:
        return na and nb
    if _isbool(a) or _isbool(b):
        return _isbool(a) and _isbool(b) and bool(a) == bool(b)
    if isinstance(a, numbers.Number) and isinstance(b, numbers.Number):
        return abs(float(a) - float(b)) <= tol * max(1.0, abs(float(b)))
    if isinstance(a, (tuple, list)) and isinstance(b, (tuple, list)):
        return len(a) == len(b) and all(_same(x, y, tol) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return list(a) == list(b) and all(_same(a[k], b[k], tol) for k in a)
    try:
        return bool(a == b)
    except Exception:
        return False

def _key(v):
    if _isnull(v):
        return "~null"
    if _isbool(v):
        return "b" + str(bool(v))
    if isinstance(v, numbers.Number):
        return "n%.5f" % float(v)
    return "s" + str(v)

def _show(v):
    if _isnull(v):
        return "missing"
    if isinstance(v, (float, np.floating)):
        return str(round(float(v), 4))
    if isinstance(v, str):
        return repr(v if len(v) <= 30 else v[:30] + "...")
    return str(v)

def _kind(dt):
    if isinstance(dt, pd.CategoricalDtype):
        dt = dt.categories.dtype
    k = getattr(dt, "kind", "O")
    if k in "iuf":
        return "numbers"
    if k == "b":
        return "True/False values"
    if k == "M":
        return "dates"
    if k == "m":
        return "time gaps"
    return "text"

def _names(cols):
    cols = [str(c) for c in cols]
    return "[" + ", ".join(cols[:8]) + (", ..." if len(cols) > 8 else "") + "]"

def _kind_of(x):
    if isinstance(x, pd.DataFrame):
        return "a table (DataFrame)"
    if isinstance(x, pd.Series):
        return "one column (a Series)"
    if isinstance(x, (bool, np.bool_)):
        return "a True/False value"
    if isinstance(x, numbers.Number):
        return "a single number"
    return "a " + type(x).__name__

def _columns_of(x):
    if isinstance(x, pd.DataFrame):
        return list(x.columns), [x.iloc[:, j] for j in range(x.shape[1])]
    return [x.name], [x]

def compare(got, want, o):
    """Return None when got matches want, or a friendly sentence about the first difference."""
    tol = o.get("tol", 1e-6)
    wt = isinstance(want, (pd.DataFrame, pd.Series))
    gt = isinstance(got, (pd.DataFrame, pd.Series))
    if not wt:
        if gt:
            return "I expected %s, but your result is %s. Pick out the single value you need." % (_kind_of(want), _kind_of(got))
        if _isbool(want) != _isbool(got) and not (isinstance(got, numbers.Number) and isinstance(want, numbers.Number) and not _isbool(want)):
            return "I expected %s, but your result is %s." % (_kind_of(want), _kind_of(got))
        if not _same(got, want, tol):
            return "Your result is %s, but I expected %s." % (_show(got), _show(want))
        return None
    if isinstance(want, pd.DataFrame) and not isinstance(got, pd.DataFrame):
        extra = " Use double brackets, like df[[\"a\", \"b\"]], to keep a table." if isinstance(got, pd.Series) else ""
        return "I expected a table (DataFrame) with the columns %s, but your result is %s.%s" % (_names(want.columns), _kind_of(got), extra)
    if isinstance(want, pd.Series) and not isinstance(got, pd.Series):
        return "I expected one column (a Series), but your result is %s." % _kind_of(got)

    wname, wcols = _columns_of(want)
    gname, gcols = _columns_of(got)
    is_series = isinstance(want, pd.Series)
    names_on = o.get("names", True)
    if is_series:
        if names_on and wname != gname:
            return "The column is called %s, but I expected %s." % (_show(gname), _show(wname))
    elif names_on:
        if list(gname) != list(wname):
            if sorted(map(str, gname)) == sorted(map(str, wname)):
                return "The columns are right but in a different order. Yours: %s. Expected: %s." % (_names(gname), _names(wname))
            missing = [c for c in wname if c not in gname]
            more = [c for c in gname if c not in wname]
            bits = []
            if missing:
                bits.append("missing " + _names(missing))
            if more:
                bits.append("extra " + _names(more))
            return "The columns are different (%s). Yours: %s. Expected: %s." % (", ".join(bits) or "different order", _names(gname), _names(wname))
    elif len(gname) != len(wname):
        return "Your table has %d columns, but I expected %d." % (len(gname), len(wname))

    if len(got) != len(want):
        return "Your result has %d rows, but I expected %d." % (len(got), len(want))

    use_index = o.get("index", "auto")
    if use_index == "auto":
        use_index = not (isinstance(want.index, pd.RangeIndex) or (not isinstance(want.index, pd.MultiIndex) and pd.api.types.is_integer_dtype(want.index)))

    # column types
    mode = o.get("dtype", "loose")
    if mode != "none":
        for j, (g, w) in enumerate(zip(gcols, wcols)):
            label = "The column %s" % _show(wname[j]) if not is_series else "The values"
            if mode == "exact":
                if str(g.dtype) != str(w.dtype):
                    return "%s has the type %s, but I expected %s. Try astype()." % (label, g.dtype, w.dtype)
            elif _kind(g.dtype) != _kind(w.dtype):
                return "%s holds %s, but I expected %s." % (label, _kind(g.dtype), _kind(w.dtype))

    n = len(want)
    gl = [list(c) for c in gcols]
    wl = [list(c) for c in wcols]
    if use_index:
        gl.insert(0, list(got.index))
        wl.insert(0, list(want.index))
        labels = ["the index"] + [_show(c) for c in wname]
    else:
        labels = [_show(c) for c in wname]
    if is_series:
        labels = ["the index", "the values"] if use_index else ["the values"]
    grows = [tuple(_key(c[i]) for c in gl) for i in range(n)]
    wrows = [tuple(_key(c[i]) for c in wl) for i in range(n)]

    if not o.get("ordered", True):
        gi = sorted(range(n), key=lambda i: grows[i])
        wi = sorted(range(n), key=lambda i: wrows[i])
        left = {}
        for k in grows:
            left[k] = left.get(k, 0) + 1
        for i in wi:
            k = wrows[i]
            if left.get(k, 0) == 0:
                shown = ", ".join("%s=%s" % (labels[c], _show(wl[c][i])) for c in range(len(wl)))
                return "I expected a row like (%s), but I could not find it in your result. (The order of the rows does not matter here.)" % shown
            left[k] -= 1
        gl = [[c[i] for i in gi] for c in gl]
        wl = [[c[i] for i in wi] for c in wl]

    for c in range(len(wl)):
        for i in range(n):
            if not _same(gl[c][i], wl[c][i], tol):
                where = "row %d (counting from 0)" % i if o.get("ordered", True) else "the sorted rows"
                return "The first difference is in %s, %s: you have %s, I expected %s." % (where, labels[c], _show(gl[c][i]), _show(wl[c][i]))
    return None

# ---------------------------------------------------------------- showing the player's result

def _cell(v):
    if _isnull(v):
        return None
    if _isbool(v):
        return bool(v)
    if isinstance(v, (int, np.integer)):
        return int(v)
    if isinstance(v, (float, np.floating)):
        return str(float(v)) if math.isinf(float(v)) else round(float(v), 4)
    if isinstance(v, pd.Timestamp):
        s = v.isoformat(sep=" ")
        return s[:-9] if s.endswith(" 00:00:00") else s
    return str(v)

def _table(x):
    if isinstance(x, pd.Series):
        x = x.to_frame(name="value" if x.name is None else x.name)
    if isinstance(x, pd.DataFrame):
        head = x.head(50)
        return {
            "kind": "table",
            "columns": [str(c) for c in x.columns],
            "dtypes": [str(t) for t in x.dtypes],
            "index": [_cell(i) if not isinstance(i, tuple) else ", ".join(str(p) for p in i) for i in head.index],
            "indexName": None if x.index.name is None else str(x.index.name),
            "defaultIndex": bool(isinstance(x.index, pd.RangeIndex)),
            "rows": [[_cell(v) for v in row] for row in head.itertuples(index=False, name=None)],
            "total": int(len(x)),
        }
    return {"kind": "value", "text": ("%s" % (_show(x) if isinstance(x, (numbers.Number, str)) else repr(x)))[:400]}

# ---------------------------------------------------------------- the mission check

def _plain(code):
    return re.sub(r"#.*", "", code)

def run_check(req):
    code, solution, chk = req["code"], req["solution"], req.get("check") or {}
    out = {"passed": False, "message": "", "error": "", "output": "", "shown": None}
    plain = _plain(code)
    for variant in (0, 1):
        ns, orig, printed, err = _run_code(code, variant)
        if variant == 0:
            out["output"] = printed[:2000]
        if err:
            out["error"] = err if variant == 0 else "On a second set of data with the same columns, your code crashed: " + err
            return out
        if "result" not in ns:
            out["message"] = "I could not find a variable called result. Finish your code with result = ... so I can look at your answer."
            return out
        if variant == 0:
            out["shown"] = _table(ns["result"])
            for pattern, why in chk.get("forbid", []):
                if re.search(pattern, plain):
                    out["message"] = why
                    return out
        rns, rorig, _, rerr = _run_code(solution, variant)
        if rerr:
            out["message"] = "Mission bug: the example solution crashed. " + rerr
            return out
        problem = None
        for name in chk.get("keep", []):
            if not ns[name].equals(orig[name]):
                problem = "Your code changed the %s table. Work on a copy: use .copy() or assign(), so the original stays as it is." % name
        if problem is None:
            problem = compare(ns["result"], rns["result"], chk)
        if problem is None and chk.get("extra"):
            try:
                exec(chk["extra"], {"ns": ns, "ref": rns, "orig": orig, "src": code, "pd": pd, "np": np, "variant": variant})
            except AssertionError as e:
                problem = str(e) or "Not quite yet."
            except BaseException as e:
                problem = "My extra check crashed: %s: %s" % (type(e).__name__, e)
        if problem is not None:
            if variant == 0:
                out["message"] = problem
            else:
                out["message"] = "It works on the data you can see, but not on a second set of data with the same columns. Do not type in numbers or row positions you read from the table. Let pandas find them. Detail: " + problem
            return out
    for pattern, why in chk.get("require", []):
        if not re.search(pattern, plain):
            out["message"] = "The answer is right, but this mission asks you to practise something: " + why
            return out
    out["passed"] = True
    return out

def handle_json(req_json):
    try:
        req = json.loads(req_json)
        if req.get("op") == "peek":
            data = build_data(0)
            name = req["table"]
            return json.dumps({"shown": _table(data[name].head(8)) if name in data else None})
        return json.dumps(run_check(req))
    except BaseException as e:
        return json.dumps({"passed": False, "message": "", "error": "Internal error: %s: %s" % (type(e).__name__, e), "output": "", "shown": None})
`;

export type Shown =
    | { kind: "table"; columns: string[]; dtypes: string[]; index: (string | number | null)[]; indexName: string | null; defaultIndex: boolean; rows: (string | number | boolean | null)[][]; total: number }
    | { kind: "value"; text: string };

export type RunResult = { passed: boolean; message: string; error: string; output: string; shown: Shown | null };

/** Options for comparing the player's `result` with the solution's. Everything is optional. */
export type Check = {
    /** Row order matters (default true) */
    ordered?: boolean;
    /** Compare the index: true, false, or "auto" (default: only when it is not plain row numbers) */
    index?: boolean | "auto";
    /** Column names (or the Series name) must match (default true) */
    names?: boolean;
    /** "loose" = numbers/text/dates/booleans, "exact" = the exact dtype, "none" */
    dtype?: "loose" | "exact" | "none";
    tol?: number;
    /** Tables that must be unchanged after the code ran */
    keep?: string[];
    /** [regex, message]: the code must not match */
    forbid?: [string, string][];
    /** [regex, message]: the code must match */
    require?: [string, string][];
    /** Python that asserts more things. It sees ns (player), ref (solution), orig, src, pd, np, variant */
    extra?: string;
};
