// Plays every Pandas Dojo mission with real pandas (Pyodide, the same build the browser uses) and the SAME harness text:
// the starter must fail without an error, the solution must pass, a copy of the answer typed in from the visible data
// must fail on the hidden data, and plausible wrong answers must be turned away. Alternative correct answers must pass.
// The first run downloads pandas from the Pyodide CDN (about 10 MB). Run with: npm run test:pandas
import { loadPyodide, type PyodideInterface } from "pyodide";
import { HARNESS, type RunResult } from "./harness";
import { TABLE_INFO } from "./data";
import { RANKS, WORLDS, missions, rankFor, worldStart } from "./missions";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// ---------- wrong answers: [mission id, why it is wrong, code] ----------
const WRONG: [string, string, string][] = [
    ["head", "only 3 rows", "result = sales.head(3)"],
    ["head", "the last rows", "result = sales.tail()"],
    ["shape", "typed in from the visible table", "result = (150, 8)"],
    ["shape", "rows only", "result = sales.shape[0]"],
    ["columns", "wrong column order", 'result = sales[["qty", "product", "price"]]'],
    ["sort", "right rows, wrong order", 'top = sales.sort_values(["price", "order_id"], ascending=[False, True])\nresult = top.head(5).iloc[::-1][["order_id", "product", "price"]]'],
    ["sort", "ties broken the wrong way", 'result = sales.sort_values(["price", "order_id"], ascending=[False, False]).head(5)[["order_id", "product", "price"]]'],
    ["value-counts", "the wrong column", 'result = sales["store"].value_counts()'],
    ["mask", "> instead of >=", 'result = sales[sales["qty"] > 3]'],
    ["mask", "a position typed in", 'result = sales[sales["order_id"] < 1050]'],
    ["and-or", "| instead of &", 'result = sales[(sales["category"] == "Coffee") | (sales["store"] == "North")]'],
    ["isin", "only one category", 'result = sales[sales["category"].isin(["Bakery"])]'],
    ["between", "the range is too small", 'result = sales[sales["price"].between(3, 3.5)]'],
    ["str-contains", "wrong capitals", 'result = customers[customers["name"].str.contains("Son")]'],
    ["revenue", "added instead of multiplied", 'result = sales.assign(revenue=sales["qty"] + sales["price"])'],
    ["np-where", "> instead of >=", 'result = sales.assign(order_size=np.where(sales["qty"] > 3, "big", "small"))'],
    ["map", "swapped zones", 'result = sales.assign(zone=sales["store"].map({"North": "C", "South": "B", "Central": "A"}))'],
    ["cut", "wrong bin edges", 'result = sales.assign(band=pd.cut(sales["price"], bins=[0, 3, 6, 100], labels=["cheap", "mid", "premium"]))'],
    ["astype", "customer_id as int", 'result = sales.astype({"customer_id": int, "qty": float})'],
    ["isna-sum", "a single total", "result = leads.isna().sum().sum()"],
    ["isna-sum", "counts the present values", "result = leads.notna().sum()"],
    ["fillna", "median typed in", 'result = leads.assign(city=leads["city"].fillna("Unknown"), age=leads["age"].fillna(35.0))'],
    ["fillna", "inplace", 'leads["city"].fillna("Unknown", inplace=True)\nresult = leads'],
    ["dropna-subset", "too many columns", 'result = leads.dropna(subset=["email", "city"])'],
    ["str-clean", "email not stripped", 'result = leads.assign(name=leads["name"].str.strip().str.title(), email=leads["email"].str.lower())'],
    ["dedupe", "keeps the first", 'clean = leads.assign(email=leads["email"].str.strip().str.lower())\nresult = clean.dropna(subset=["email"]).drop_duplicates(subset="email", keep="first")'],
    ["dedupe", "missing emails kept", 'clean = leads.assign(email=leads["email"].str.strip().str.lower())\nresult = clean.drop_duplicates(subset="email", keep="last")'],
    ["to-numeric", "gaps filled with 0", 'result = leads.assign(spend=pd.to_numeric(leads["spend"], errors="coerce").fillna(0))'],
    ["gb-sum", "the wrong column", 'result = sales.groupby("store")["price"].sum()'],
    ["gb-sum", "count instead of sum", 'result = sales.groupby("store")["qty"].count()'],
    ["named-agg", "no reset_index", 'result = sales.groupby("category").agg(orders=("order_id", "count"), total_qty=("qty", "sum"), avg_price=("price", "mean"))'],
    ["named-agg", "mean instead of sum", 'result = sales.groupby("category").agg(orders=("order_id", "count"), total_qty=("qty", "mean"), avg_price=("price", "mean")).reset_index()'],
    ["size-count", "count of the email column", 'result = leads.groupby("city")["email"].count()'],
    ["transform", "mean instead of sum", 'result = sales.assign(share=sales["qty"] / sales.groupby("store")["qty"].transform("mean"))'],
    ["gb-filter", "> instead of >=", 'result = sales.groupby("customer_id").filter(lambda g: len(g) > 15)'],
    ["gb-filter", "customers typed in", 'result = sales[sales["customer_id"].isin([1, 2, 5, 6, 7])]'],
    ["top-n", "top 3", 'totals = sales.groupby(["store", "product"], as_index=False)["qty"].sum()\ntotals = totals.sort_values(["store", "qty", "product"], ascending=[True, False, True])\nresult = totals.groupby("store").head(3)'],
    ["top-n", "worst first", 'totals = sales.groupby(["store", "product"], as_index=False)["qty"].sum()\ntotals = totals.sort_values(["store", "qty", "product"], ascending=[True, True, True])\nresult = totals.groupby("store").head(2)'],
    ["rank", "default tie rule", 'result = sales.assign(price_rank=sales.groupby("store")["price"].rank(ascending=False))'],
    ["rank", "dense ranks", 'result = sales.assign(price_rank=sales.groupby("store")["price"].rank(method="dense", ascending=False))'],
    ["merge-left", "inner join", 'result = sales.merge(customers[["customer_id", "name", "city"]], on="customer_id", how="inner")'],
    ["merge-left", "right join", 'result = sales.merge(customers[["customer_id", "name", "city"]], on="customer_id", how="right")'],
    ["indicator", "the matching rows instead", 'result = sales[sales["customer_id"].isin(customers["customer_id"])]'],
    ["concat", "no fresh index", "result = pd.concat([sales.head(3), sales.tail(3)])"],
    ["pivot", "mean instead of sum", 'result = sales.pivot_table(index="store", columns="category", values="qty", aggfunc="mean", fill_value=0)'],
    ["melt", "default names", 'wide = sales.pivot_table(index="store", columns="category", values="qty", aggfunc="sum", fill_value=0).reset_index()\nresult = wide.melt(id_vars="store")'],
    ["crosstab", "turned around", 'result = pd.crosstab(sales["category"], sales["store"])'],
    ["to-datetime", "weekday as a number", 'd = pd.to_datetime(sales["date"])\nresult = sales.assign(date=d, month=d.dt.month, weekday=d.dt.weekday)'],
    ["to-datetime", "date still text", 'd = pd.to_datetime(sales["date"])\nresult = sales.assign(month=d.dt.month, weekday=d.dt.day_name())'],
    ["resample", "month end instead of month start", 'daily = sales.assign(date=pd.to_datetime(sales["date"])).set_index("date")\nresult = daily["qty"].resample("M").sum()'],
    ["resample", "mean instead of sum", 'daily = sales.assign(date=pd.to_datetime(sales["date"])).set_index("date")\nresult = daily["qty"].resample("MS").mean()'],
    ["rolling", "window of 6", 'result = prices.assign(ma7=prices["close"].rolling(6).mean())'],
    ["rolling", "window of 8", 'result = prices.assign(ma7=prices["close"].rolling(8).mean())'],
    ["rolling", "gaps hidden by min_periods", 'result = prices.assign(ma7=prices["close"].rolling(7, min_periods=1).mean())'],
    ["shift-pct", "diff instead of pct_change", 'result = prices.assign(prev_close=prices["close"].shift(1), change=prices["close"].diff())'],
    ["cumsum", "one total for everybody", 'result = sales.assign(running_qty=sales["qty"].cumsum())'],
    ["cumsum", "grouped by category", 'result = sales.assign(running_qty=sales.groupby("category")["qty"].cumsum())'],
    ["vectorise", "iterrows", 'revenue = []\nfor _, row in sales.iterrows():\n    revenue.append(row["qty"] * row["price"])\nresult = sales.assign(revenue=revenue)'],
    ["vectorise", "apply", 'result = sales.assign(revenue=sales.apply(lambda r: r["qty"] * r["price"], axis=1))'],
    ["vectorise", "a loop over a list", 'result = sales.assign(revenue=[q * p for q, p in zip(sales["qty"], sales["price"])])'],
    ["vectorise", "wrong maths", 'result = sales.assign(revenue=sales["qty"] + sales["price"])'],
    ["str-vector", "apply", 'result = customers.assign(initial=customers["name"].apply(lambda s: s[0]))'],
    ["str-vector", "second letter", 'result = customers.assign(initial=customers["name"].str[1])'],
    ["loc-chained", "chained assignment", 'df = sales.copy()\ndf[df["product"] == "Espresso"]["price"] = df["price"] * 0.95\nresult = df'],
    ["loc-chained", "changes sales itself", 'sales.loc[sales["product"] == "Espresso", "price"] = sales["price"] * 0.95\nresult = sales'],
    ["loc-chained", "the wrong product", 'df = sales.copy()\ndf.loc[df["product"] == "Latte", "price"] = df["price"] * 0.95\nresult = df'],
    ["copy", "changes sales", 'sales["discount"] = 0.1\nresult = sales[sales["price"] < 3]'],
    ["copy", "wrong discount", 'cheap = sales[sales["price"] < 3].copy()\ncheap["discount"] = 1\nresult = cheap'],
    ["categorical", "every column", 'result = sales.astype("category")'],
    ["categorical", "only store", 'result = sales.astype({"store": "category"})'],
    ["explosion", "no validate", 'merged = sales.merge(stores.drop_duplicates("store", keep="last"), on="store", how="left")\nresult = merged["qty"].sum()'],
    ["explosion", "duplicates not removed", 'merged = sales.merge(stores, on="store", how="left", validate="m:1")\nresult = merged["qty"].sum()'],
    ["explosion", "the old, inflated total", 'merged = sales.merge(stores, on="store", how="left")\nresult = merged["qty"].sum()'],
    ["gb-sum", "the index is lost", 'result = sales.groupby("store")["qty"].sum().reset_index(drop=True)'],
];

// ---------- alternative correct answers: [mission id, what is different, code] ----------
const ALSO_RIGHT: [string, string, string][] = [
    ["mask", "query", 'result = sales.query("qty >= 3")'],
    ["and-or", "query", 'result = sales.query(\'category == "Coffee" and store == "North"\')'],
    ["and-or", "loc", 'result = sales.loc[(sales.category == "Coffee") & (sales.store == "North")]'],
    ["isin", "| instead of isin", 'result = sales[(sales["category"] == "Bakery") | (sales["category"] == "Tea")]'],
    ["between", "two comparisons", 'result = sales[(sales["price"] > 3) & (sales["price"] < 5)]'],
    ["sort", "by=", 'result = sales.sort_values(by=["price", "order_id"], ascending=[False, True])[["order_id", "product", "price"]].head(5)'],
    ["value-counts", "groupby size", 'result = sales.groupby("product").size().sort_values(ascending=False)'],
    ["isna-sum", "isnull", "result = leads.isnull().sum()"],
    ["gb-sum", "agg", 'result = sales.groupby("store")["qty"].agg("sum")'],
    ["gb-sum", "attribute access", 'result = sales.groupby("store").qty.sum()'],
    ["size-count", "value_counts", 'result = leads["city"].value_counts()'],
    ["transform", "map", 'result = sales.assign(share=sales["qty"] / sales["store"].map(sales.groupby("store")["qty"].sum()))'],
    ["gb-filter", "transform size", 'result = sales[sales.groupby("customer_id")["order_id"].transform("size") >= 15]'],
    ["indicator", "isin", 'result = sales[~sales["customer_id"].isin(customers["customer_id"])]'],
    ["pivot", "groupby unstack", 'result = sales.groupby(["store", "category"])["qty"].sum().unstack(fill_value=0)'],
    ["crosstab", "keywords", 'result = pd.crosstab(index=sales["store"], columns=sales["category"])'],
    ["rolling", "window=", 'result = prices.assign(ma7=prices["close"].rolling(window=7).mean())'],
    ["vectorise", "attribute access", "result = sales.assign(revenue=sales.qty * sales.price)"],
    ["copy", "copy made late", 'cheap = sales[sales["price"] < 3]\ncheap = cheap.assign(discount=0.1)\nresult = cheap'],
    ["loc-chained", "*=", 'df = sales.copy()\ndf.loc[df["product"] == "Espresso", "price"] *= 0.95\nresult = df'],
    ["revenue", "adding the column directly", 'df = sales.copy()\ndf["revenue"] = df["qty"] * df["price"]\nresult = df'],
    ["fillna", "assignment with fillna", 'df = leads.copy()\ndf["city"] = df["city"].fillna("Unknown")\ndf["age"] = df["age"].fillna(df["age"].median())\nresult = df'],
];

let py: PyodideInterface;
const call = (req: object): RunResult => {
    py.globals.set("_req", JSON.stringify(req));
    return JSON.parse(py.runPython("handle_json(_req)")) as RunResult;
};
const byId = (id: string) => {
    const m = missions.find((x) => x.id === id);
    if (!m) throw new Error("no mission " + id);
    return m;
};
const play = (id: string, code: string) => call({ code, solution: byId(id).solution, check: byId(id).check });
/** Code that returns the answer as it is on the visible data (a snapshot), like a player who types in what they read */
const snapshotRun = (id: string) => {
    py.globals.set("_sol", byId(id).solution);
    py.runPython("import builtins\nbuiltins._snap = _run_code(_sol, 0)[0]['result']");
    return play(id, "result = _snap.copy() if hasattr(_snap, 'copy') else _snap");
};

/** How many things the harness gets wrong (solutions refused, bad answers accepted). 0 for the real harness. */
function battery(firstOnly = false): number {
    let bad = 0;
    const miss = (accepted: boolean) => {
        if (accepted) bad++;
        return firstOnly && bad > 0;
    };
    for (const [id, , code] of WRONG) if (miss(play(id, code).passed)) return bad;
    for (const m of missions) {
        if (miss(!play(m.id, m.solution).passed)) return bad;
        if (miss(play(m.id, m.starter).passed)) return bad;
        if (miss(snapshotRun(m.id).passed)) return bad;
    }
    return bad;
}

async function main() {
    const t0 = Date.now();
    py = await loadPyodide();
    await py.loadPackage("pandas");
    const loaded = Date.now() - t0;
    py.runPython(HARNESS);

    // ---------- the missions as data ----------
    const ids = missions.map((m) => m.id);
    eq("ids are unique", new Set(ids).size, ids.length);
    eq("worlds", WORLDS.length, 8);
    for (let w = 0; w < WORLDS.length; w++) {
        const n = missions.filter((m) => m.world === w).length;
        if (n < 5) fail(`world ${w + 1} has only ${n} missions`);
        eq(`world ${w + 1} starts at its first mission`, missions[worldStart(w)].world, w);
    }
    eq("missions are in world order", missions.every((m, i) => i === 0 || m.world >= missions[i - 1].world), true);
    for (const m of missions) {
        const all = [m.id, m.title, m.story, m.goal, m.hint, m.learned, m.starter, m.solution, m.quiz.question, ...m.quiz.options].join("\n");
        if (new Set(m.quiz.options).size !== 3) fail(`${m.id}: the quiz needs 3 different options`);
        if (!(m.quiz.answer >= 0 && m.quiz.answer < 3)) fail(`${m.id}: the quiz answer is not an option`);
        if (!/result\s*=/.test(m.solution)) fail(`${m.id}: the solution never sets result`);
        if (!m.hint || !m.story || !m.goal || !m.learned || !m.icon) fail(`${m.id}: a text is empty`);
        if (all.includes("—") || all.includes("\r")) fail(`${m.id}: has an em-dash or a CR`);
        if (m.starter.includes("\t")) fail(`${m.id}: tab in the starter`);
    }
    eq("rank at 0", rankFor(0, missions.length).title, "Newbie");
    eq("rank at the end", rankFor(missions.length, missions.length).title, "Pandas Black Belt");
    const starts = WORLDS.map((_, w) => worldStart(w));
    for (const r of RANKS) if (r.from > 0 && !starts.includes(r.from)) fail(`rank ${r.title} does not start at a world`);

    // ---------- the data (checked in Python, against what the missions rely on) ----------
    py.globals.set("_info", JSON.stringify(TABLE_INFO));
    const facts = JSON.parse(
        py.runPython(`
d0, d1 = build_data(0), build_data(1)
d0b = build_data(0)
f = {}
f["deterministic"] = all(d0[k].equals(d0b[k]) for k in d0)
f["variants differ"] = all(not d0[k].equals(d1[k]) for k in d0)
f["same columns"] = all(list(d0[k].columns) == list(d1[k].columns) for k in d0)
f["table info matches the columns"] = [[t["name"], [c[0] for c in t["columns"]]] for t in json.loads(_info)] == [[k, list(d0[k].columns)] for k in d0]
for v, d in ((0, d0), (1, d1)):
    S, C, L, P, ST, PR = d["sales"], d["customers"], d["leads"], d["products"], d["stores"], d["prices"]
    f["v%d size" % v] = 30 <= len(S) <= 400 and 10 <= len(C) <= 400 and 20 <= len(L) <= 400 and len(PR) >= 30
    f["v%d order ids unique" % v] = bool(S["order_id"].is_unique)
    f["v%d guests exist" % v] = int((~S["customer_id"].isin(C["customer_id"])).sum()) >= 3
    f["v%d customers without orders" % v] = int((~C["customer_id"].isin(S["customer_id"])).sum()) >= 2
    f["v%d an unsold product" % v] = len(set(P["product"]) - set(S["product"])) >= 1
    f["v%d leads have gaps" % v] = all(int(L[c].isna().sum()) >= 2 for c in ("email", "city", "age"))
    f["v%d leads have exact duplicates" % v] = int(L.duplicated().sum()) >= 2
    clean = L.assign(email=L["email"].str.strip().str.lower()).dropna(subset=["email"])
    f["v%d leads share emails after cleaning" % v] = int(clean["email"].duplicated().sum()) >= 2
    f["v%d keep first and last differ" % v] = not clean.drop_duplicates("email", keep="first").equals(clean.drop_duplicates("email", keep="last"))
    f["v%d spend has text" % v] = int(pd.to_numeric(L["spend"], errors="coerce").isna().sum()) >= 3
    f["v%d stores has a duplicate" % v] = bool(ST["store"].duplicated().sum() == 1)
    f["v%d 'son' names" % v] = int(C["name"].str.contains("son", case=False).sum()) >= 2
    f["v%d regulars" % v] = 1 <= int((S.groupby("customer_id").size() >= 15).sum()) <= 6
    f["v%d dates parse and stay in 3+ months" % v] = pd.to_datetime(S["date"]).dt.to_period("M").nunique() >= 3
    f["v%d prices are daily" % v] = bool((PR["date"].diff().dropna() == pd.Timedelta(days=1)).all()) and str(PR["date"].dtype).startswith("datetime64")
    f["v%d sales types" % v] = [str(t) for t in S.dtypes] == ["int64", "object", "int64", "object", "object", "int64", "float64", "object"]
f["category matches product"] = bool((d0["sales"].merge(d0["products"], on="product")["category_x"] == d0["sales"].merge(d0["products"], on="product")["category_y"]).all())
json.dumps(f)
`),
    ) as Record<string, unknown>;
    for (const [k, v] of Object.entries(facts)) if (v !== true) fail(`data: ${k}`);
    const factCount = Object.keys(facts).length;

    // ---------- the comparison, on its own ----------
    const cmp = JSON.parse(
        py.runPython(`
bad = []
count = [0]
def ck(name, cond):
    count[0] += 1
    if not cond:
        bad.append(name)
DF = lambda **k: pd.DataFrame(k)
base = DF(a=[1, 2, 3], b=["x", "y", "z"])
ck("same", compare(base.copy(), base, {}) is None)
ck("rows reordered, order matters", compare(base.iloc[::-1], base, {}) is not None)
ck("rows reordered, order does not matter", compare(base.iloc[::-1], base, {"ordered": False}) is None)
ck("float noise", compare(DF(a=[0.1 + 0.2]), DF(a=[0.3]), {}) is None)
ck("a real float difference", compare(DF(a=[0.31]), DF(a=[0.3]), {}) is not None)
ck("NaN equals NaN", compare(DF(a=[1.0, np.nan]), DF(a=[1.0, np.nan]), {}) is None)
ck("NaN is not a number", compare(DF(a=[1.0, np.nan]), DF(a=[1.0, 2.0]), {}) is not None)
ck("None equals NaN", compare(DF(a=["x", None]), DF(a=["x", np.nan]), {}) is None)
m = compare(DF(a=[1, 2, 3], c=["x", "y", "z"]), base, {})
ck("column names", m is not None and "columns" in m and "'c'" not in m or (m is not None and "c" in m))
ck("column names can be ignored", compare(DF(p=[1, 2, 3], q=["x", "y", "z"]), base, {"names": False}) is None)
ck("column order", "order" in (compare(DF(b=["x", "y", "z"], a=[1, 2, 3]), base, {}) or ""))
ck("row count", "3 rows" in (compare(base.head(2), base, {}) or "") or "2 rows" in (compare(base.head(2), base, {}) or ""))
ck("series for a table", "Series" in (compare(base["a"], base, {}) or ""))
ck("table for a series", "DataFrame" in (compare(base, base["a"], {}) or ""))
ck("scalar for a series", compare(5, base["a"], {}) is not None)
ck("series for a scalar", compare(base["a"], 5, {}) is not None)
ck("scalar equal", compare(np.int64(5), 5.0, {}) is None)
ck("scalar different", compare(5, 6, {}) is not None)
ck("bool is not a number", compare(True, 1, {}) is not None)
ck("tuple", compare((150, 8), (150, 8), {}) is None and compare((150, 9), (150, 8), {}) is not None)
ck("loose dtype: int and float", compare(DF(a=[1.0, 2.0, 3.0]), DF(a=[1, 2, 3]), {"dtype": "loose"}) is None)
ck("loose dtype: text and numbers", "text" in (compare(DF(a=["1", "2", "3"]), DF(a=[1, 2, 3]), {}) or ""))
ck("exact dtype: int and float", compare(DF(a=[1.0, 2.0, 3.0]), DF(a=[1, 2, 3]), {"dtype": "exact"}) is not None)
ck("no dtype check", compare(DF(a=[1.0, 2.0, 3.0]), DF(a=[1, 2, 3]), {"dtype": "none"}) is None)
ck("category is text", compare(DF(a=pd.Categorical(["x", "y", "z"])), DF(a=["x", "y", "z"]), {}) is None)
ck("exact dtype: category vs text", compare(DF(a=pd.Categorical(["x", "y", "z"])), DF(a=["x", "y", "z"]), {"dtype": "exact"}) is not None)
s1 = pd.Series([1, 2], index=["p", "q"], name="n")
ck("series index is compared", compare(pd.Series([1, 2], index=["q", "p"], name="n"), s1, {}) is not None)
ck("series index can be ignored", compare(pd.Series([1, 2], index=["q", "p"], name="n"), s1, {"index": False}) is None)
ck("series name", compare(pd.Series([1, 2], index=["p", "q"], name="m"), s1, {}) is not None)
ck("series name can be ignored", compare(pd.Series([1, 2], index=["p", "q"], name="m"), s1, {"names": False}) is None)
ck("row numbers are ignored by default", compare(base.set_index(pd.Index([5, 6, 7])), base, {}) is None)
ck("row numbers compared when asked", compare(base.set_index(pd.Index([5, 6, 7])), base, {"index": True}) is not None)
ck("unordered: a missing row is named", "(" in (compare(DF(a=[1, 2, 9], b=["x", "y", "z"]), base, {"ordered": False}) or ""))
ck("the first difference is located", "row 1" in (compare(DF(a=[1, 9, 3], b=["x", "y", "z"]), base, {}) or ""))
ck("dates", compare(DF(d=pd.to_datetime(["2024-01-01"])), DF(d=pd.to_datetime(["2024-01-02"])), {}) is not None)
json.dumps([bad, count[0]])
`),
    ) as [string[], number];
    for (const b of cmp[0]) fail(`compare: ${b}`);
    const cmpCount = cmp[1];

    // ---------- every mission ----------
    for (const m of missions) {
        const s = play(m.id, m.starter);
        if (s.passed) fail(`${m.id}: the starter already passes`);
        else if (s.error) fail(`${m.id}: the starter crashes: ${s.error}`);
        else if (!s.message) fail(`${m.id}: the starter fails without a message`);
        if (s.shown === null) fail(`${m.id}: the starter result is not shown`);

        const r = play(m.id, m.solution);
        if (!r.passed) fail(`${m.id}: the solution fails: ${r.error || r.message}`);
        if (!r.shown) fail(`${m.id}: the solution result is not shown`);

        const h = snapshotRun(m.id);
        if (h.passed) fail(`${m.id}: an answer copied from the visible data passes`);
        else if (!h.message.startsWith("It works on the data you can see")) fail(`${m.id}: the copied answer should work on the visible data and fail on the hidden data, but got: ${h.error || h.message}`);
    }

    // ---------- wrong answers and alternatives ----------
    for (const [id, why, code] of WRONG) {
        const r = play(id, code);
        if (r.passed) fail(`${id}: this wrong answer passes (${why})`);
        else if (!r.error && !r.message) fail(`${id}: the wrong answer (${why}) is rejected without a word`);
    }
    for (const [id, why, code] of ALSO_RIGHT) {
        const r = play(id, code);
        if (!r.passed) fail(`${id}: a correct answer (${why}) is refused: ${r.error || r.message}`);
    }

    // ---------- the messages ----------
    let msgCount = 0;
    const eqm = (name: string, got: unknown, want: unknown) => {
        msgCount++;
        if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    };
    const msg = (id: string, code: string) => {
        const r = play(id, code);
        return r.error + r.message;
    };
    eqm("a typo in a column name is explained", /line 1: KeyError: 'prise'/.test(msg("shape", 'result = sales["prise"]')), true);
    eqm("the line number of an error", /^line 3:/.test(play("head", "x = 1\ny = 2\nresult = sales.nope()").error), true);
    eqm("a syntax error", /^line 1: SyntaxError/.test(play("head", "result = sales.head(").error), true);
    eqm("forgetting result", /variable called result/.test(msg("head", "x = sales.head()")), true);
    eqm("print output is returned", play("head", 'print("hello")\nresult = sales.head()').output, "hello\n");
    eqm("the visible table is returned", (play("head", "result = sales.head()").shown as { total: number } | null)?.total, 5);
    eqm("a Series is shown as a table", play("gb-sum", 'result = sales.groupby("store")["qty"].sum()').shown?.kind, "table");
    eqm("a number is shown as text", play("shape", "result = sales.shape").shown, { kind: "value", text: "(150, 8)" });
    eqm("only 50 rows are shown", ((play("head", "result = sales").shown as { rows: unknown[] }).rows ?? []).length, 50);
    eqm("the real total is kept", (play("head", "result = sales").shown as { total: number }).total, 150);
    eqm("a crash on the hidden data is reported", /second set of data/.test(play("head", "result = sales.head() if len(sales) == 150 else sales.nope()").error), true);
    eqm("hidden data message", /second set of data/.test(snapshotRun("head").message), true);
    eqm("a crashing infinite-free import is ok", play("head", "import math\nresult = sales.head()").passed, true);
    eqm("pandas is imported by the player", play("head", "import pandas as pd2\nresult = pd2.DataFrame(sales.head())").passed, true);
    eqm("inplace message", /inplace/.test(msg("fillna", 'leads["city"].fillna("Unknown", inplace=True)\nresult = leads')), true);
    eqm("loop message", /slow/.test(msg("vectorise", byId("vectorise").starter)), true);
    eqm("keep message", /changed the sales table/.test(msg("copy", byId("copy").starter)), true);
    eqm("require message", /practise/.test(msg("explosion", 'merged = sales.merge(stores.drop_duplicates("store", keep="last"), on="store", how="left")\nresult = merged["qty"].sum()')), true);
    eqm("a comment containing a banned word is fine", play("vectorise", '# no iterrows(), no for loops\nresult = sales.assign(revenue=sales["qty"] * sales["price"])').passed, true);
    eqm("peek", (JSON.parse(py.runPython(`handle_json('{"op": "peek", "table": "leads"}')`)).shown as { rows: unknown[]; columns: string[] }).rows.length, 8);
    eqm("peek of an unknown table", JSON.parse(py.runPython(`handle_json('{"op": "peek", "table": "nope"}')`)).shown, null);

    // ---------- the tests themselves must be able to fail: break the harness and see the battery notice ----------
    eq("the battery is clean on the real harness", battery(), 0);
    const mutants: [string, string, string][] = [
        ["every value is the same", "def _same(a, b, tol):\n", "def _same(a, b, tol):\n    return True\n"],
        ["only the visible data is tried", "for variant in (0, 1):", "for variant in (0,):"],
        ["compare accepts everything", 'def compare(got, want, o):\n    """Return None', 'def compare(got, want, o):\n    return None\n    """Return None'],
        ["row order is ignored", 'if not o.get("ordered", True):', "if True:"],
        ["the index is ignored", "    # column types\n", "    use_index = False\n    # column types\n"],
        ["changes to a kept table are ignored", "if not ns[name].equals(orig[name]):", "if False:"],
        ["forbidden code is allowed", "if re.search(pattern, plain):", "if False:"],
        ["required code is optional", "if not re.search(pattern, plain):", "if False:"],
        ["the exact dtype is not checked", 'if str(g.dtype) != str(w.dtype):', "if False:"],
        ["the tolerance is huge", "<= tol * max(1.0, abs(float(b)))", "<= 1000"],
    ];
    let killed = 0;
    for (const [what, from, to] of mutants) {
        if (!HARNESS.includes(from)) {
            fail(`mutant "${what}": the text to break was not found`);
            continue;
        }
        py.runPython(HARNESS.replace(from, to));
        const bad = battery(true);
        if (bad === 0) fail(`mutant "${what}": the battery did not notice`);
        else killed++;
    }
    py.runPython(HARNESS);
    eq("the battery is clean again after the mutants", battery(), 0);

    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    if (failed) {
        console.log(`${failed} check(s) failed (${secs} s)`);
        process.exit(1);
    }
    console.log(
        `all good: ${missions.length} missions in ${WORLDS.length} worlds: every starter fails without an error, every solution passes on the visible and hidden data, ` +
            `${missions.length} answers copied from the visible data are caught on the hidden data, ${WRONG.length} wrong answers rejected, ${ALSO_RIGHT.length} alternative answers accepted, ` +
            `${factCount} data facts, ${cmpCount} comparison checks, ${msgCount} message checks, ${killed}/${mutants.length} harness mutants caught (pandas loaded in ${(loaded / 1000).toFixed(1)} s, total ${secs} s)`,
    );
}

main().catch((e) => {
    console.log(`✗ the test crashed: ${e instanceof Error ? e.stack : e}`);
    process.exit(1);
});
