// Economy Sim engine: turns a level plus the player's controls into numbers, a chart and a yes/no "goal reached".
import type { Controls, Level, Spec } from "./levels";
import {
    atPrice, avgCost, avgVarCost, breakEvenQty, buyersAt, centralBankGoal, chokePrice, demandPrice, depositChain, equilibrium,
    externQty, externWelfare, investmentAt, marginalCost, minAvgCostQty, monoMR, monoPrice, monoProfit, monopolyOutcome,
    pointElasticity, ppfButter, priceTakerQty, profitTaker, qd, qs, r2, revenue, runCentralBank, sellersAt, spendingMultiplier, spendingRounds, supplyPrice,
    supplyStart, tariffOutcome, totalCost, worldOutput, type CbScenario, type Market,
} from "./models";

export type Pt = [number, number];
export type Item =
    | { t: "line"; pts: Pt[]; color: string; label?: string; dash?: boolean; w?: number }
    | { t: "area"; pts: Pt[]; fill: string; label?: string }
    | { t: "dot"; x: number; y: number; color: string; label?: string }
    | { t: "vline"; v: number; color: string; label?: string }
    | { t: "hline"; v: number; color: string; label?: string };
export type XY = { type: "xy"; title?: string; xmax: number; ymax: number; xlabel: string; ylabel: string; items: Item[] };
export type Bars = { type: "bars"; title?: string; bars: { label: string; value: number; color: string }[]; unit?: string; max?: number };
export type Plot = XY | Bars;
export type Readout = { label: string; value: string; tone?: "good" | "bad" | "info" };
export type Eval = { solved: boolean; readouts: Readout[]; plots: Plot[]; table?: { head: string[]; rows: string[][] }; note?: string };

export const C = { demand: "#38bdf8", supply: "#f97316", cs: "#38bdf8", ps: "#4ade80", loss: "#f87171", money: "#fbbf24", grey: "#94a3b8", mc: "#f472b6", atc: "#a78bfa" };
const money = (x: number) => `$${r2(x).toFixed(2)}`;
const num = (x: number) => String(r2(x));
const EPS = 1e-9;

/** Demand and supply as two lines, clipped to the chart box. */
function curves(m: Market, xmax: number, ymax: number, supplyLabel = "Supply", demandLabel = "Demand"): Item[] {
    const dq = Math.min(xmax, m.da);
    const sq = Math.min(xmax, qs(m, ymax));
    return [
        { t: "line", pts: [[0, Math.min(ymax, chokePrice(m))], [dq, demandPrice(m, dq)]], color: C.demand, label: demandLabel },
        { t: "line", pts: [[0, supplyStart(m)], [sq, supplyPrice(m, sq)]], color: C.supply, label: supplyLabel },
    ];
}
function domain(m: Market) {
    const xmax = m.da;
    return { xmax, ymax: Math.ceil(Math.max(chokePrice(m), supplyPrice(m, xmax))) };
}
/** Consumer and producer surplus and the lost triangle for a market where `q` units trade at `price`. */
function surplusAreas(m: Market, price: number, q: number): Item[] {
    const eq = equilibrium(m);
    const top = chokePrice(m);
    const bot = supplyStart(m);
    const items: Item[] = [];
    if (q > 0) {
        items.push({ t: "area", fill: C.cs, label: "Consumer surplus", pts: [[0, top], [q, demandPrice(m, q)], [q, price], [0, price]] });
        items.push({ t: "area", fill: C.ps, label: "Producer surplus", pts: [[0, price], [q, price], [q, supplyPrice(m, q)], [0, bot]] });
    }
    if (q < eq.q - EPS) items.push({ t: "area", fill: C.loss, label: "Deadweight loss", pts: [[q, demandPrice(m, q)], [eq.q, eq.p], [q, supplyPrice(m, q)]] });
    return items;
}
const eqDot = (m: Market): Item => {
    const e = equilibrium(m);
    return { t: "dot", x: e.q, y: e.p, color: "#fff", label: `Equilibrium (${num(e.q)}, $${num(e.p)})` };
};
const range = (a: number, b: number, step = 1) => {
    const out: number[] = [];
    for (let x = a; x <= b + 1e-9; x += step) out.push(x);
    return out;
};

function evalLinear(spec: Extract<Spec, { kind: "linear" }>, c: Controls): Eval {
    const base = spec.m;
    const { xmax, ymax } = spec.mode === "shift" ? domain({ ...base, da: base.da + 60 }) : domain(base);
    const xy = (items: Item[]): XY => ({ type: "xy", xmax, ymax, xlabel: "Quantity", ylabel: "Price ($)", items });
    if (spec.mode === "shift") {
        const m: Market = { ...base, da: base.da + (c.shift ?? 0) };
        const e = equilibrium(m);
        const e0 = equilibrium(base);
        const oldD: Item = { t: "line", pts: [[0, chokePrice(base)], [base.da, 0]], color: C.grey, label: "Old demand", dash: true };
        return {
            solved: Math.abs(e.p - spec.need) < 0.01,
            readouts: [
                { label: "New price", value: money(e.p), tone: Math.abs(e.p - spec.need) < 0.01 ? "good" : "info" },
                { label: "New quantity", value: num(e.q) },
                { label: "Old price", value: money(e0.p) },
            ],
            plots: [xy([oldD, ...curves(m, xmax, ymax, "Supply", "Demand"), eqDot(m), { t: "hline", v: spec.need, color: "#e2e8f0", label: `Target $${num(spec.need)}` }])],
        };
    }
    const e = equilibrium(base);
    const price = c.price ?? c.ceiling ?? c.floor ?? e.p;
    if (spec.mode === "eq") {
        const a = atPrice(base, price);
        const state = a.shortage > EPS ? `Shortage of ${num(a.shortage)}` : a.excess > EPS ? `Surplus of ${num(a.excess)}` : "Balanced";
        const items: Item[] = [...curves(base, xmax, ymax)];
        if (a.shortage > EPS || a.excess > EPS) items.push({ t: "line", pts: [[Math.min(a.qd, a.qs), price], [Math.max(a.qd, a.qs), price]], color: "#facc15", w: 5, label: state });
        items.push({ t: "hline", v: price, color: "#e2e8f0", label: `Price $${num(price)}` });
        return {
            solved: Math.abs(price - e.p) < 0.01,
            readouts: [
                { label: "Buyers want", value: num(a.qd) },
                { label: "Sellers offer", value: num(a.qs) },
                { label: "Market", value: state, tone: a.shortage + a.excess < EPS ? "good" : "bad" },
            ],
            plots: [xy(items)],
        };
    }
    if (spec.mode === "surplus") {
        const a = atPrice(base, price);
        const best = atPrice(base, e.p).total;
        return {
            solved: a.total >= best - 0.01,
            readouts: [
                { label: "Units traded", value: num(a.traded) },
                { label: "Consumer surplus", value: money(a.cs) },
                { label: "Producer surplus", value: money(a.ps) },
                { label: "Total", value: money(a.total), tone: a.total >= best - 0.01 ? "good" : "info" },
            ],
            plots: [xy([...surplusAreas(base, price, a.traded), ...curves(base, xmax, ymax), eqDot(base), { t: "hline", v: price, color: "#e2e8f0", label: `Price $${num(price)}` }])],
        };
    }
    const isCeiling = spec.mode === "ceiling";
    const a = isCeiling ? atPrice(base, e.p, c.ceiling) : atPrice(base, e.p, undefined, c.floor);
    const gap = isCeiling ? a.shortage : a.excess;
    const items: Item[] = [...surplusAreas(base, a.price, a.traded), ...curves(base, xmax, ymax), eqDot(base)];
    if (gap > EPS) items.push({ t: "line", pts: [[Math.min(a.qd, a.qs), a.price], [Math.max(a.qd, a.qs), a.price]], color: "#facc15", w: 5, label: isCeiling ? "Shortage" : "Surplus" });
    items.push({ t: "hline", v: a.price, color: "#e2e8f0", label: `${isCeiling ? "Ceiling" : "Floor"} $${num(a.price)}` });
    return {
        solved: gap >= spec.need - EPS,
        readouts: [
            { label: isCeiling ? "Shortage" : "Unsold surplus", value: num(gap), tone: gap >= spec.need - EPS ? "good" : "info" },
            { label: "Units traded", value: num(a.traded) },
            { label: "Deadweight loss", value: money(a.dwl), tone: a.dwl > 0.005 ? "bad" : "info" },
        ],
        plots: [xy(items)],
    };
}

function evalStand(spec: Extract<Spec, { kind: "stand" }>, c: Controls): Eval {
    const p = c.price;
    const q = Math.max(0, spec.a - spec.b * p);
    const profit = (p - spec.cost) * q;
    const top = spec.a / spec.b;
    return {
        solved: profit >= spec.target - EPS,
        readouts: [
            { label: "Cups sold", value: num(q) },
            { label: "Revenue", value: money(p * q) },
            { label: "Cost", value: money(spec.cost * q) },
            { label: "Profit", value: money(profit), tone: profit >= spec.target - EPS ? "good" : "info" },
        ],
        plots: [
            {
                type: "xy", xmax: spec.a, ymax: Math.ceil(top), xlabel: "Cups per day", ylabel: "Price ($)",
                items: [
                    { t: "area", fill: "#94a3b8", label: "Cost", pts: [[0, 0], [q, 0], [q, spec.cost], [0, spec.cost]] },
                    { t: "area", fill: profit >= 0 ? C.ps : C.loss, label: "Profit", pts: [[0, spec.cost], [q, spec.cost], [q, p], [0, p]] },
                    { t: "line", pts: [[0, top], [spec.a, 0]], color: C.demand, label: "Demand" },
                    { t: "dot", x: q, y: p, color: "#fff", label: `${num(q)} cups at ${money(p)}` },
                ],
            },
        ],
    };
}

function evalMarket(spec: Extract<Spec, { kind: "market" }>, c: Controls): Eval {
    const p = c.price;
    const d = buyersAt(spec.buyers, p);
    const s = sellersAt(spec.sellers, p);
    const steps = (vals: number[]): Pt[] => {
        const pts: Pt[] = [[0, vals[0]]];
        vals.forEach((v, i) => {
            pts.push([i + 1, v]);
            if (i + 1 < vals.length) pts.push([i + 1, vals[i + 1]]);
        });
        return pts;
    };
    const dv = [...spec.buyers].sort((a, b) => b - a);
    const sv = [...spec.sellers].sort((a, b) => a - b);
    const state = d > s ? `Shortage of ${d - s}` : s > d ? `Surplus of ${s - d}` : "Balanced";
    return {
        solved: d === s && d > 0,
        readouts: [
            { label: "Buyers", value: String(d) },
            { label: "Sellers", value: String(s) },
            { label: "Market", value: state, tone: d === s ? "good" : "bad" },
        ],
        plots: [
            {
                type: "xy", xmax: spec.buyers.length, ymax: Math.max(...spec.buyers) + 1, xlabel: "Number of people", ylabel: "Price ($)",
                items: [
                    { t: "line", pts: steps(dv), color: C.demand, label: "Buyers' top prices" },
                    { t: "line", pts: steps(sv), color: C.supply, label: "Sellers' costs" },
                    { t: "hline", v: p, color: "#e2e8f0", label: `Price $${num(p)}` },
                ],
            },
        ],
    };
}

function evalElastic(spec: Extract<Spec, { kind: "elastic" }>, c: Controls): Eval {
    const m = spec.m;
    const p = c.price;
    const q = qd(m, p);
    const rev = revenue(m, p);
    const e = pointElasticity(m, p);
    const kind = Math.abs(e - 1) < 0.05 ? "unit elastic" : e > 1 ? "elastic" : "inelastic";
    return {
        solved: rev >= spec.need - EPS,
        readouts: [
            { label: "Units sold", value: num(q) },
            { label: "Revenue", value: money(rev), tone: rev >= spec.need - EPS ? "good" : "info" },
            { label: "|E| at this price", value: `${num(e)} (${kind})` },
        ],
        plots: [
            {
                type: "xy", xmax: m.da, ymax: Math.ceil(chokePrice(m)), xlabel: "Quantity", ylabel: "Price ($)",
                items: [
                    { t: "area", fill: C.money, label: "Revenue = P × Q", pts: [[0, 0], [q, 0], [q, p], [0, p]] },
                    { t: "line", pts: [[0, chokePrice(m)], [m.da, 0]], color: C.demand, label: "Demand" },
                    { t: "dot", x: q, y: p, color: "#fff" },
                ],
            },
        ],
    };
}

function evalCalc(spec: Extract<Spec, { kind: "calc" }>, c: Controls): Eval {
    const ans = c.ans;
    const ok = Math.abs(ans - spec.answer) <= spec.tol + EPS;
    const plots: Plot[] = [];
    if (spec.bars) plots.push({ type: "bars", bars: [...spec.bars, { label: "Your answer", value: ans, color: "#e2e8f0" }], unit: "" });
    if (spec.m && spec.points) {
        const m = spec.m;
        plots.push({
            type: "xy", xmax: m.da, ymax: Math.ceil(chokePrice(m)), xlabel: "Quantity", ylabel: "Price ($)",
            items: [
                { t: "line", pts: [[0, chokePrice(m)], [m.da, 0]], color: C.demand, label: "Demand" },
                ...spec.points.map((pt): Item => ({ t: "dot", x: pt.q, y: pt.p, color: "#fff", label: `${pt.label}: ${pt.q} at $${pt.p}` })),
            ],
        });
    }
    return {
        solved: ok,
        readouts: [{ label: "Your answer", value: `${spec.unit === "$" ? "$" : ""}${num(ans)}${spec.unit === "%" ? "%" : ""}`, tone: "info" }],
        plots,
        table: spec.table,
    };
}

function evalCost(spec: Extract<Spec, { kind: "cost" }>, c: Controls): Eval {
    const q = c.q;
    const cost = spec.c;
    if (spec.mode === "break") {
        const price = spec.price;
        const profit = price * q - totalCost(cost, q);
        const be = breakEvenQty(cost.F, price, cost.v);
        const slice = price - cost.v;
        return {
            solved: profit >= -EPS && profit < 2 * slice - EPS,
            readouts: [
                { label: "Revenue", value: money(price * q) },
                { label: "Total cost", value: money(totalCost(cost, q)) },
                { label: "Profit", value: money(profit), tone: profit >= -EPS && profit < 2 * slice - EPS ? "good" : profit < 0 ? "bad" : "info" },
            ],
            plots: [
                {
                    type: "xy", xmax: spec.qMax, ymax: price * spec.qMax, xlabel: "Scarves sold", ylabel: "Dollars",
                    items: [
                        { t: "line", pts: [[0, 0], [spec.qMax, price * spec.qMax]], color: C.ps, label: "Revenue" },
                        { t: "line", pts: [[0, cost.F], [spec.qMax, totalCost(cost, spec.qMax)]], color: C.loss, label: "Total cost" },
                        { t: "dot", x: be, y: price * be, color: "#fff", label: `Break-even ${num(be)}` },
                        { t: "vline", v: q, color: "#e2e8f0", label: `${q} sold` },
                    ],
                },
            ],
        };
    }
    const xs = range(spec.mode === "scale" ? 50 : 5, spec.qMax, spec.mode === "scale" ? 10 : 1);
    const ymax = spec.mode === "scale" ? 15 : 14;
    const keep = (pts: Pt[]) => pts.filter((p) => p[1] <= ymax);
    const atcL: Item = { t: "line", pts: keep(xs.map((x): Pt => [x, avgCost(cost, x)])), color: C.atc, label: "Average cost" };
    const mcL: Item = { t: "line", pts: keep(xs.map((x): Pt => [x, marginalCost(cost, x)])), color: C.mc, label: "Marginal cost" };
    if (spec.mode === "scale") {
        const a = avgCost(cost, q);
        return {
            solved: a <= 5 + EPS,
            readouts: [{ label: "Average cost", value: money(a), tone: a <= 5 + EPS ? "good" : "info" }, { label: "Total cost", value: money(totalCost(cost, q)) }],
            plots: [{ type: "xy", xmax: spec.qMax, ymax, xlabel: "Units per day", ylabel: "Cost per unit ($)", items: [atcL, { t: "hline", v: 5, color: "#e2e8f0", label: "Target $5" }, { t: "dot", x: q, y: a, color: "#fff" }] }],
        };
    }
    if (spec.mode === "atc") {
        const a = avgCost(cost, q);
        const best = avgCost(cost, Math.round(minAvgCostQty(cost)));
        return {
            solved: a <= best + 0.01 + EPS,
            readouts: [
                { label: "Total cost", value: money(totalCost(cost, q)) },
                { label: "Marginal cost", value: money(marginalCost(cost, q)) },
                { label: "Average cost", value: money(a), tone: a <= best + 0.01 + EPS ? "good" : "info" },
            ],
            plots: [
                {
                    type: "xy", xmax: spec.qMax, ymax, xlabel: "Loaves per day", ylabel: "Cost per loaf ($)",
                    items: [
                        { t: "line", pts: keep(xs.map((x): Pt => [x, avgVarCost(cost, x)])), color: C.grey, label: "Variable cost per loaf", dash: true },
                        atcL,
                        mcL,
                        { t: "dot", x: q, y: a, color: "#fff", label: "You are here" },
                    ],
                },
            ],
        };
    }
    // perfect competition
    const price = spec.price;
    const profit = profitTaker(cost, price, q);
    const best = profitTaker(cost, price, priceTakerQty(cost, price));
    const ok = profit >= best - 0.1 - EPS;
    return {
        solved: ok,
        readouts: [
            { label: "Marginal cost", value: money(marginalCost(cost, q)) },
            { label: "Market price", value: money(price) },
            { label: "Profit", value: money(profit), tone: ok ? "good" : profit < 0 ? "bad" : "info" },
        ],
        plots: [
            {
                type: "xy", xmax: spec.qMax, ymax, xlabel: "Loaves per day", ylabel: "Dollars per loaf",
                items: [atcL, mcL, { t: "hline", v: price, color: C.ps, label: `Price $${num(price)}` }, { t: "vline", v: q, color: "#e2e8f0", label: `${q} loaves` }],
            },
        ],
    };
}

function evalMonopoly(spec: Extract<Spec, { kind: "monopoly" }>, c: Controls): Eval {
    const m = spec.m;
    const q = c.q;
    const opt = monopolyOutcome(m);
    const price = monoPrice(m, q);
    const ok = Math.abs(q - opt.q) < 0.5;
    return {
        solved: ok,
        readouts: [
            { label: "Price", value: money(price) },
            { label: "Marginal revenue", value: money(monoMR(m, q)), tone: "info" },
            { label: "Marginal cost", value: money(m.c), tone: "info" },
            { label: "Profit", value: money(monoProfit(m, q)), tone: ok ? "good" : "info" },
        ],
        plots: [
            {
                type: "xy", xmax: 40, ymax: m.a, xlabel: "Quantity", ylabel: "Price ($)",
                items: [
                    { t: "area", fill: C.ps, label: "Profit", pts: [[0, m.c], [q, m.c], [q, price], [0, price]] },
                    { t: "line", pts: [[0, m.a], [m.a / m.b, 0]], color: C.demand, label: "Demand (price)" },
                    { t: "line", pts: [[0, m.a], [m.a / (2 * m.b), 0]], color: C.mc, label: "Marginal revenue" },
                    { t: "hline", v: m.c, color: C.supply, label: "Marginal cost" },
                    { t: "vline", v: q, color: "#e2e8f0", label: `Q = ${q}` },
                ],
            },
        ],
    };
}

function evalBank(spec: Extract<Spec, { kind: "bank" }>, c: Controls): Eval {
    const r = c.r / 100;
    const total = spec.deposit / r;
    const chain = depositChain(spec.deposit, r, 10);
    const ok = Math.abs(total - spec.target) <= spec.tol + EPS;
    return {
        solved: ok,
        readouts: [
            { label: "Multiplier", value: `${num(1 / r)}×` },
            { label: "Total deposits", value: `$${Math.round(total).toLocaleString("en-US")}`, tone: ok ? "good" : "info" },
            { label: "Bank keeps from the first deposit", value: `$${num(spec.deposit * r)}` },
        ],
        plots: [{ type: "bars", title: "New deposit in each round (first 10)", unit: "$", bars: chain.map((v, i) => ({ label: `${i + 1}`, value: Math.round(v), color: C.demand })) }],
    };
}

function evalInvest(spec: Extract<Spec, { kind: "invest" }>, c: Controls): Eval {
    const inv = investmentAt(spec.returns, spec.size, c.rate);
    return {
        solved: inv === spec.want,
        readouts: [
            { label: "Projects built", value: String(inv / spec.size) },
            { label: "Total borrowing", value: `$${inv}`, tone: inv === spec.want ? "good" : "info" },
        ],
        plots: [{ type: "bars", title: `Project returns (green = worth it at ${c.rate}%)`, unit: "%", bars: spec.returns.map((r, i) => ({ label: `P${i + 1}`, value: r, color: r >= c.rate ? "#4ade80" : "#475569" })) }],
    };
}

function evalCycle(spec: Extract<Spec, { kind: "cycle" }>, c: Controls): Eval {
    const low = spec.growth.indexOf(Math.min(...spec.growth));
    const k = c.quarter - 1;
    return {
        solved: k === low,
        readouts: [
            { label: `Quarter ${c.quarter} growth`, value: `${num(spec.growth[k])}%`, tone: k === low ? "good" : "info" },
        ],
        plots: [{ type: "bars", title: "GDP growth by quarter (%)", unit: "%", bars: spec.growth.map((g, i) => ({ label: `Q${i + 1}`, value: g, color: i === k ? "#e2e8f0" : g < 0 ? "#f87171" : "#4ade80" })) }],
    };
}

export const ratesOf = (s: CbScenario, c: Controls) => Array.from({ length: s.quarters }, (_, t) => c[`r${t}`] ?? s.i0);
function evalCb(spec: Extract<Spec, { kind: "cb" }>, c: Controls): Eval {
    const s = spec.s;
    const rates = ratesOf(s, c);
    const run = runCentralBank(s, rates);
    const ok = centralBankGoal(s, rates);
    const last = run.pi.length - 1;
    const pts = (arr: number[]): Pt[] => arr.map((v, i): Pt => [i, v]);
    const xmax = s.quarters;
    return {
        solved: ok,
        readouts: [
            { label: "Inflation now", value: `${num(run.pi[last])}%`, tone: Math.abs(run.pi[last] - 2) <= 0.5 ? "good" : "bad" },
            { label: "Unemployment now", value: `${num(run.u[last])}%`, tone: run.u[last] <= 5.6 ? "good" : "bad" },
            { label: "Rate in last quarter", value: `${num(rates[rates.length - 1])}%` },
        ],
        plots: [
            { type: "xy", title: "Inflation (%) and the 2% target", xmax, ymax: 6, xlabel: "Quarter", ylabel: "%", items: [{ t: "hline", v: 2, color: "#e2e8f0", label: "Target 2%" }, { t: "line", pts: pts(run.pi.map((v) => Math.max(0, Math.min(6, v)))), color: C.supply, label: "Inflation" }] },
            { type: "xy", title: "Unemployment (%)", xmax, ymax: 9, xlabel: "Quarter", ylabel: "%", items: [{ t: "hline", v: 5.6, color: "#e2e8f0", label: "Limit 5.6%" }, { t: "line", pts: pts(run.u.map((v) => Math.max(0, Math.min(9, v)))), color: C.demand, label: "Unemployment" }] },
            { type: "xy", title: "Policy rate you set (%)", xmax, ymax: 10, xlabel: "Quarter", ylabel: "%", items: [{ t: "line", pts: pts(run.i), color: C.ps, label: "Policy rate" }] },
        ],
    };
}

function evalFiscal(spec: Extract<Spec, { kind: "fiscal" }>, c: Controls): Eval {
    const k = spendingMultiplier(spec.mpc);
    const gain = k * c.dG;
    const ok = Math.abs(gain - spec.gap) <= spec.tol + EPS;
    return {
        solved: ok,
        readouts: [
            { label: "Multiplier", value: `${num(k)}×` },
            { label: "Change in GDP", value: `$${num(gain)} bn`, tone: ok ? "good" : "info" },
            { label: "Gap to close", value: `$${spec.gap} bn` },
        ],
        plots: [{ type: "bars", title: "New spending in each round ($ bn)", unit: "", bars: spendingRounds(c.dG, spec.mpc, 8).map((v, i) => ({ label: i === 0 ? "Gov" : `R${i}`, value: r2(v), color: i === 0 ? "#fbbf24" : "#38bdf8" })) }],
    };
}

function evalPpf(spec: Extract<Spec, { kind: "ppf" }>, c: Controls): Eval {
    const g = c.guns;
    const b = ppfButter(spec.R, g);
    const next = b - ppfButter(spec.R, g + 1);
    const ok = g >= spec.needGuns && b >= spec.needButter;
    const curve: Pt[] = range(0, spec.R, 2).map((x): Pt => [x, ppfButter(spec.R, x)]);
    return {
        solved: ok,
        readouts: [
            { label: "Tractors possible", value: num(b), tone: ok ? "good" : "info" },
            { label: "Cost of one more tank", value: `${num(next)} tractors` },
        ],
        plots: [
            {
                type: "xy", xmax: spec.R, ymax: spec.R, xlabel: "Tanks", ylabel: "Tractors",
                items: [
                    { t: "area", fill: C.ps, label: "Goal zone", pts: [[spec.needGuns, spec.needButter], [spec.R, spec.needButter], [spec.R, spec.R], [spec.needGuns, spec.R]] },
                    { t: "line", pts: curve, color: C.demand, label: "Frontier" },
                    { t: "dot", x: g, y: b, color: "#fff" },
                ],
            },
        ],
    };
}

function evalTrade(spec: Extract<Spec, { kind: "trade" }>, c: Controls): Eval {
    const w = worldOutput(spec.a, spec.b, c.a / 100, c.b / 100);
    const auto = worldOutput(spec.a, spec.b, 0.5, 0.5);
    const ok = w.wheat >= spec.needWheat - EPS && w.cloth >= spec.needCloth - EPS;
    const maxW = spec.a.wheat + spec.b.wheat;
    const maxC = spec.a.cloth + spec.b.cloth;
    // The world frontier: use the country with the lowest cost of wheat first.
    const frontier: Pt[] = [[0, maxC], [spec.a.wheat, spec.b.cloth], [maxW, 0]];
    return {
        solved: ok,
        readouts: [
            { label: "World wheat", value: num(w.wheat), tone: w.wheat >= spec.needWheat - EPS ? "good" : "bad" },
            { label: "World cloth", value: num(w.cloth), tone: w.cloth >= spec.needCloth - EPS ? "good" : "bad" },
            { label: "Time split 50/50 gave", value: `${num(auto.wheat)} wheat, ${num(auto.cloth)} cloth` },
        ],
        table: {
            head: ["", "Wheat a day", "Cloth a day", "Cost of 1 wheat"],
            rows: [
                ["Country A", String(spec.a.wheat), String(spec.a.cloth), `${num(spec.a.cloth / spec.a.wheat)} cloth`],
                ["Country B", String(spec.b.wheat), String(spec.b.cloth), `${num(spec.b.cloth / spec.b.wheat)} cloth`],
            ],
        },
        plots: [
            {
                type: "xy", title: "What both countries make together", xmax: maxW, ymax: maxC, xlabel: "Wheat", ylabel: "Cloth",
                items: [
                    { t: "area", fill: C.ps, label: "Goal zone", pts: [[spec.needWheat, spec.needCloth], [maxW, spec.needCloth], [maxW, maxC], [spec.needWheat, maxC]] },
                    { t: "line", pts: frontier, color: C.demand, label: "Most the world can make" },
                    { t: "dot", x: auto.wheat, y: auto.cloth, color: C.grey, label: "50/50 split" },
                    { t: "dot", x: w.wheat, y: w.cloth, color: "#fff", label: "Your plan" },
                ],
            },
        ],
    };
}

function evalTariff(spec: Extract<Spec, { kind: "tariff" }>, c: Controls): Eval {
    const m = spec.m;
    const o = tariffOutcome(m, spec.world, c.t);
    const ok = o.domesticSupply >= spec.needSupply - EPS && o.dwl <= spec.maxDwl + EPS;
    const s0 = qs(m, spec.world);
    const d0 = qd(m, spec.world);
    const pw = spec.world;
    const p = o.price;
    const { xmax, ymax } = domain(m);
    return {
        solved: ok,
        readouts: [
            { label: "Home price", value: money(o.price) },
            { label: "Home production", value: num(o.domesticSupply), tone: o.domesticSupply >= spec.needSupply - EPS ? "good" : "info" },
            { label: "Imports", value: num(o.imports) },
            { label: "Tariff revenue", value: money(o.revenue) },
            { label: "Deadweight loss", value: money(o.dwl), tone: o.dwl <= spec.maxDwl + EPS ? "info" : "bad" },
        ],
        plots: [
            {
                type: "xy", xmax, ymax, xlabel: "Quantity", ylabel: "Price ($)",
                items: [
                    { t: "area", fill: C.money, label: "Tariff revenue", pts: [[o.domesticSupply, pw], [o.demand, pw], [o.demand, p], [o.domesticSupply, p]] },
                    { t: "area", fill: C.loss, label: "Deadweight loss", pts: [[s0, pw], [o.domesticSupply, p], [o.domesticSupply, pw]] },
                    { t: "area", fill: C.loss, pts: [[o.demand, pw], [o.demand, p], [d0, pw]] },
                    ...curves(m, xmax, ymax, "Home supply", "Home demand"),
                    { t: "hline", v: pw, color: C.grey, label: `World price $${pw}`, },
                    { t: "hline", v: p, color: "#e2e8f0", label: `Home price $${num(p)}` },
                ],
            },
        ],
    };
}

function evalFx(spec: Extract<Spec, { kind: "fx" }>, c: Controls): Eval {
    const eurInUsd = spec.eur / c.rate;
    const ok = Math.abs(c.rate - spec.eur / spec.usd) < 0.011;
    return {
        solved: ok,
        readouts: [
            { label: "German burger in dollars", value: money(eurInUsd), tone: ok ? "good" : "info" },
            { label: "US burger", value: money(spec.usd) },
            { label: "Verdict", value: ok ? "Same price" : eurInUsd < spec.usd ? "German burger is cheaper" : "German burger is dearer", tone: ok ? "good" : "bad" },
        ],
        plots: [{ type: "bars", title: "A burger, priced in dollars", unit: "$", max: 8, bars: [{ label: "US", value: spec.usd, color: "#38bdf8" }, { label: "Germany", value: r2(eurInUsd), color: "#fbbf24" }] }],
    };
}

function evalExtern(spec: Extract<Spec, { kind: "extern" }>, c: Controls): Eval {
    const x = spec.x;
    const tax = c.tax;
    const q = externQty(x, tax);
    const bestQ = externQty(x, x.e);
    const w = externWelfare(x, q);
    const best = externWelfare(x, bestQ);
    const ok = w >= best - 0.1;
    const qmax = (x.a - x.c) / x.b;
    const mc = (add: number): Pt[] => [[0, x.c + add], [qmax, x.c + add + x.m * qmax]];
    const price = x.a - x.b * q;
    return {
        solved: ok,
        readouts: [
            { label: "Units made", value: num(q) },
            { label: "Social welfare", value: money(w), tone: ok ? "good" : "info" },
            { label: "Best possible", value: money(best) },
        ],
        plots: [
            {
                type: "xy", xmax: 100, ymax: 20, xlabel: "Quantity", ylabel: "Price ($)",
                items: [
                    { t: "line", pts: [[0, x.a], [x.a / x.b, 0]], color: C.demand, label: "Demand" },
                    { t: "line", pts: mc(0).filter((p) => p[0] <= 100), color: C.supply, label: "Factory's cost" },
                    { t: "line", pts: mc(x.e).filter((p) => p[0] <= 100), color: C.loss, label: "Cost to society", dash: true },
                    ...(tax > 0 ? [{ t: "line", pts: mc(tax), color: "#facc15", label: "Cost with tax", dash: true } as Item] : []),
                    { t: "dot", x: q, y: price, color: "#fff", label: `${num(q)} units` },
                    { t: "vline", v: bestQ, color: C.ps, label: "Best amount" },
                ],
            },
        ],
    };
}

function evalLighthouse(spec: Extract<Spec, { kind: "lighthouse" }>, c: Controls): Eval {
    const owners = spec.benefits.length;
    const collected = c.mode === 1 ? c.fee * owners : 0;
    const ok = c.mode === 1 && collected >= spec.cost - EPS && collected <= spec.cost * 1.15 + EPS;
    return {
        solved: ok,
        readouts: [
            { label: "Collected", value: `$${collected}`, tone: ok ? "good" : collected >= spec.cost ? "info" : "bad" },
            { label: "Cost", value: `$${spec.cost}` },
            { label: "Lighthouse", value: collected >= spec.cost ? "Built" : "Not built", tone: collected >= spec.cost ? "good" : "bad" },
            ...(c.mode === 0 ? [{ label: "Why", value: "Everyone waits for someone else to pay", tone: "info" as const }] : []),
        ],
        plots: [{ type: "bars", title: "What the lighthouse is worth to each owner ($)", unit: "$", bars: spec.benefits.map((b, i) => ({ label: `Owner ${i + 1}`, value: b, color: c.mode === 1 && c.fee > b ? "#f87171" : "#38bdf8" })) }],
    };
}

function evalChoice(spec: Extract<Spec, { kind: "choice" }>, c: Controls): Eval {
    const sel = c.pick;
    return {
        solved: sel === spec.correct,
        readouts: [{ label: "Your choice", value: sel >= 0 ? spec.options[sel] : "Nothing yet", tone: sel === spec.correct ? "good" : "info" }],
        plots: [],
        table: spec.table,
    };
}

export function evaluate(level: Level, c: Controls): Eval {
    const s = level.spec;
    switch (s.kind) {
        case "stand": return evalStand(s, c);
        case "market": return evalMarket(s, c);
        case "linear": return evalLinear(s, c);
        case "elastic": return evalElastic(s, c);
        case "calc": return evalCalc(s, c);
        case "cost": return evalCost(s, c);
        case "monopoly": return evalMonopoly(s, c);
        case "bank": return evalBank(s, c);
        case "invest": return evalInvest(s, c);
        case "cycle": return evalCycle(s, c);
        case "cb": return evalCb(s, c);
        case "fiscal": return evalFiscal(s, c);
        case "ppf": return evalPpf(s, c);
        case "trade": return evalTrade(s, c);
        case "tariff": return evalTariff(s, c);
        case "fx": return evalFx(s, c);
        case "extern": return evalExtern(s, c);
        case "lighthouse": return evalLighthouse(s, c);
        case "choice": return evalChoice(s, c);
    }
}
export const isSolved = (level: Level, c: Controls) => evaluate(level, c).solved;
