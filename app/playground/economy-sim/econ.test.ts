// Checks Economy Sim: the models against independent truth (closed forms, brute force, numeric integration, worked
// examples from OpenStax), and every level: solvable, not solved at the start, wrong answers rejected, quiz valid.
// Run with: npm run test:econ
import { evaluate, isSolved } from "./engine";
import { CB_SCENARIOS, LEVELS, WORLDS, type Level } from "./levels";
import {
    TARGET, atPrice, avgCost, basketCost, breakEvenQty, buyersAt, centralBankGoal, chokePrice, cpiOf, costOfWheat, countryOutput, demandPrice, depositChain,
    discreteEquilibrium, equilibrium, externQty, externWelfare, gdp, growth, inflationRate, investmentAt, marginalCost, midpointElasticity, minAvgCostQty,
    monoMR, monoPrice, monoProfit, monopolyOutcome, moneyMultiplier, parityRate, pointElasticity, ppfButter, priceTakerQty, profitTaker, qd, qs, realValue,
    revenue, runCentralBank, sellersAt, spendingMultiplier, spendingRounds, supplyPrice, supplyStart, tariffOutcome, taylorPath, totalCost, totalSurplusAt,
    unemploymentRate, worldOutput, type Market,
} from "./models";

let failed = 0;
let checks = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    checks++;
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    checks++;
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};
const ok = (name: string, cond: boolean, msg = "failed") => {
    checks++;
    if (!cond) fail(name, msg);
};
/** Midpoint-rule integral, used as independent truth for areas. */
const integrate = (f: (x: number) => number, a: number, b: number, n = 20000) => {
    const h = (b - a) / n;
    let s = 0;
    for (let i = 0; i < n; i++) s += f(a + (i + 0.5) * h);
    return s * h;
};
// a small seeded generator for random markets
let seed = 12345;
const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
};

const CITY: Market = { da: 100, db: 10, sc: -20, sd: 10 };
const SHOP: Market = { da: 120, db: 20, sc: 0, sd: 1 };

// ---------- equilibrium: formula vs bisection on excess demand ----------
{
    const e = equilibrium(CITY);
    eq("city equilibrium price", e.p, 6);
    eq("city equilibrium quantity", e.q, 40);
    let tested = 0;
    for (let i = 0; i < 200; i++) {
        const m: Market = { da: 50 + rnd() * 150, db: 1 + rnd() * 20, sc: -rnd() * 60, sd: 1 + rnd() * 20 };
        if (equilibrium(m).q <= 1) continue;
        let lo = 0;
        let hi = 1000;
        for (let k = 0; k < 200; k++) {
            const mid = (lo + hi) / 2;
            if (qd(m, mid) > qs(m, mid)) lo = mid;
            else hi = mid;
        }
        const r = equilibrium(m);
        near("random market: price", r.p, lo, 1e-6);
        near("random market: both sides agree on the quantity", qd(m, r.p), qs(m, r.p), 1e-6);
        tested++;
    }
    ok("tested at least 150 random markets", tested >= 150);
}
// ---------- discrete buyers and sellers: against brute force over prices ----------
{
    const buyers = [9, 8, 7, 6, 5, 4, 3, 2];
    const sellers = [1, 2, 3, 4, 5, 6, 7, 8];
    const d = discreteEquilibrium(buyers, sellers);
    eq("discrete: trades", d.q, 5);
    eq("discrete: price", [d.low, d.high], [5, 5]);
    for (let t = 0; t < 300; t++) {
        const n = 3 + Math.floor(rnd() * 8);
        const m = 3 + Math.floor(rnd() * 8);
        const b = Array.from({ length: n }, () => Math.floor(rnd() * 20) + 1);
        const s = Array.from({ length: m }, () => Math.floor(rnd() * 20) + 1);
        const r = discreteEquilibrium(b, s);
        let best = 0;
        for (let p = 0; p <= 21; p += 0.5) best = Math.max(best, Math.min(buyersAt(b, p), sellersAt(s, p)));
        eq("discrete random: most trades over all prices", r.q, best);
        if (r.q > 0) {
            const p = (r.low + r.high) / 2;
            ok("discrete random: the price range is not empty", r.low <= r.high + 1e-9);
            ok("discrete random: at the mid price buyers can cover sellers", buyersAt(b, p) >= r.q && sellersAt(s, p) >= r.q);
        }
    }
}
// ---------- surplus areas against geometry and integration ----------
{
    const a = atPrice(CITY, 6);
    near("CS at equilibrium = triangle ½·40·(10−6)", a.cs, 80, 1e-9);
    near("PS at equilibrium = triangle ½·40·(6−2)", a.ps, 80, 1e-9);
    near("no deadweight loss at equilibrium", a.dwl, 0, 1e-9);
    near("total surplus = ½·40·(10−2)", a.total, 160, 1e-9);
    for (const p of [3, 4, 5, 7, 8, 9]) {
        const x = atPrice(CITY, p);
        const q = Math.min(qd(CITY, p), qs(CITY, p));
        const csInt = integrate((u) => demandPrice(CITY, u) - p, 0, q);
        const psInt = integrate((u) => p - supplyPrice(CITY, u), 0, q);
        near(`CS at price ${p} against integration`, x.cs, csInt, 0.01);
        near(`PS at price ${p} against integration`, x.ps, psInt, 0.01);
        near(`total surplus at ${p} = CS + PS`, x.total, x.cs + x.ps, 1e-9);
        ok(`total surplus at ${p} is no more than at equilibrium`, x.total <= 160 + 1e-9);
        near(`total surplus at ${p} against integration of D − S`, totalSurplusAt(CITY, q), integrate((u) => demandPrice(CITY, u) - supplyPrice(CITY, u), 0, q), 0.01);
    }
}
// ---------- ceilings and floors: shortage, surplus, deadweight loss ----------
{
    const c = atPrice(CITY, 6, 4);
    eq("ceiling $4: price", c.price, 4);
    eq("ceiling $4: demand and supply", [c.qd, c.qs], [60, 20]);
    eq("ceiling $4: shortage", c.shortage, 40);
    eq("ceiling $4: deadweight loss = ½·(40−20)·(8−4)", c.dwl, 40);
    const nb = atPrice(CITY, 6, 8);
    eq("a ceiling above equilibrium does nothing", [nb.price, nb.shortage, nb.dwl], [6, 0, 0]);
    const f = atPrice(CITY, 6, undefined, 8);
    eq("floor $8: demand and supply", [f.qd, f.qs], [20, 60]);
    eq("floor $8: surplus", f.excess, 40);
    eq("floor $8: deadweight loss = ½·(40−20)·(8−4)", f.dwl, 40);
    const nf = atPrice(CITY, 6, undefined, 4);
    eq("a floor below equilibrium does nothing", [nf.price, nf.excess, nf.dwl], [6, 0, 0]);
    for (const cap of [1, 2, 3, 4, 5]) {
        const x = atPrice(CITY, 6, cap);
        const q = qs(CITY, cap);
        const lost = integrate((u) => demandPrice(CITY, u) - supplyPrice(CITY, u), q, 40);
        near(`ceiling $${cap}: deadweight loss against integration of D − S`, x.dwl, lost, 0.02);
        if (cap >= 2) near(`ceiling $${cap}: shortage = 120 − 20P`, x.shortage, 120 - 20 * cap, 1e-9);
    }
    // a tighter ceiling means a bigger shortage and a bigger loss
    ok("tighter ceilings cost more", atPrice(CITY, 6, 3).dwl > atPrice(CITY, 6, 5).dwl && atPrice(CITY, 6, 3).shortage > atPrice(CITY, 6, 5).shortage);
}
// ---------- shifts vs movements ----------
{
    const shifted = { ...CITY, da: CITY.da + 30 };
    const a = equilibrium(CITY);
    const b = equilibrium(shifted);
    ok("demand shift right raises price and quantity", b.p > a.p && b.q > a.q);
    near("shifted equilibrium price", b.p, 7.5, 1e-12);
    const slide = qd(CITY, 8) < qd(CITY, 6);
    ok("a price rise only slides along the demand curve (quantity falls)", slide);
}
// ---------- elasticity: both methods ----------
{
    // OpenStax 5.1 worked examples (midpoint method)
    near("OpenStax demand A to B: 0.45", midpointElasticity(70, 2800, 60, 3000), 0.45, 0.01);
    near("OpenStax demand G to H: 1.47", midpointElasticity(120, 1800, 130, 1600), 1.47, 0.01);
    near("OpenStax supply: 3.53", midpointElasticity(650, 10000, 700, 13000), 3.53, 0.01);
    near("midpoint method is the same up or down", midpointElasticity(1, 100, 2, 80), midpointElasticity(2, 80, 1, 100), 1e-12);
    near("our worked level: |E| = 1/3", midpointElasticity(1, 100, 2, 80), 1 / 3, 1e-12);
    near("point elasticity at P=3 on Q=120−20P is 1", pointElasticity(SHOP, 3), 1, 1e-12);
    ok("elastic above the midpoint, inelastic below", pointElasticity(SHOP, 4) > 1 && pointElasticity(SHOP, 2) < 1);
    // numeric derivative gives the same point elasticity
    for (const p of [0.5, 1, 2, 3, 4, 5]) {
        const h = 1e-6;
        const dq = (qd(SHOP, p + h) - qd(SHOP, p - h)) / (2 * h);
        near(`point elasticity at ${p} against a numeric derivative`, pointElasticity(SHOP, p), Math.abs((dq * p) / qd(SHOP, p)), 1e-6);
    }
    // revenue: rises when inelastic, falls when elastic, peaks at |E| = 1
    let best = 0;
    let bestP = 0;
    for (let p = 0; p <= 6; p += 0.01) {
        const r = revenue(SHOP, p);
        if (r > best) {
            best = r;
            bestP = p;
        }
    }
    near("revenue peaks where |E| = 1 (brute force)", bestP, 3, 0.011);
    ok("a price rise below the peak raises revenue", revenue(SHOP, 2.2) > revenue(SHOP, 2));
    ok("a price rise above the peak lowers revenue", revenue(SHOP, 4.2) < revenue(SHOP, 4));
}
// ---------- costs, break-even, competition ----------
{
    const bakery = { F: 100, v: 2, d: 0.05 };
    near("MC is the slope of total cost", marginalCost(bakery, 30), (totalCost(bakery, 30.0001) - totalCost(bakery, 29.9999)) / 0.0002, 1e-5);
    let bestQ = 0;
    let bestA = Infinity;
    for (let q = 1; q <= 200; q += 0.01) {
        const a = avgCost(bakery, q);
        if (a < bestA) {
            bestA = a;
            bestQ = q;
        }
    }
    near("ATC is lowest where q = √(F/d) (brute force)", bestQ, minAvgCostQty(bakery), 0.02);
    near("ATC equals MC at its lowest point", avgCost(bakery, minAvgCostQty(bakery)), marginalCost(bakery, minAvgCostQty(bakery)), 1e-9);
    // break-even
    const shed = { F: 120, v: 4, d: 0 };
    eq("break-even formula", breakEvenQty(120, 10, 4), 20);
    let firstProfit = -1;
    for (let q = 0; q <= 100; q++) if (10 * q - totalCost(shed, q) >= 0) {
        firstProfit = q;
        break;
    }
    eq("break-even against brute force", firstProfit, 20);
    // price taker: P = MC against brute force over all output levels
    for (const p of [4, 6, 8, 10]) {
        let best = -Infinity;
        let at = 0;
        for (let q = 0; q <= 300; q += 0.01) {
            const pr = profitTaker(bakery, p, q);
            if (pr > best) {
                best = pr;
                at = q;
            }
        }
        near(`price taker at price ${p}: P = MC output`, priceTakerQty(bakery, p), at, 0.02);
        near(`price taker at price ${p}: MC equals price`, marginalCost(bakery, priceTakerQty(bakery, p)), p, 1e-9);
    }
}
// ---------- monopoly: MR = MC ----------
{
    const m = { a: 20, b: 0.5, c: 4 };
    const o = monopolyOutcome(m);
    eq("monopoly quantity", o.q, 16);
    eq("monopoly price", o.p, 12);
    eq("monopoly profit", o.profit, 128);
    near("MR = MC at the monopoly quantity", monoMR(m, o.q), m.c, 1e-12);
    eq("competitive output is where P = MC", [o.competitiveQ, o.competitiveP], [32, 4]);
    ok("monopoly makes less and charges more", o.q < o.competitiveQ && o.p > o.competitiveP);
    for (const q of [2, 8, 16, 24]) {
        const h = 1e-6;
        const rev = (x: number) => x * monoPrice(m, x);
        near(`MR at ${q} equals the slope of revenue`, monoMR(m, q), (rev(q + h) - rev(q - h)) / (2 * h), 1e-6);
        ok(`MR is below price at ${q}`, monoMR(m, q) < monoPrice(m, q));
    }
    let best = -Infinity;
    let at = 0;
    for (let q = 0; q <= 40; q += 0.01) {
        const pr = monoProfit(m, q);
        if (pr > best) {
            best = pr;
            at = q;
        }
    }
    near("profit is highest at the MR = MC quantity (brute force)", at, 16, 0.02);
}
// ---------- money and banks ----------
{
    near("deposit chain adds up to initial / r", depositChain(1000, 0.1, 500).reduce((a, b) => a + b, 0), 10000, 1e-6);
    near("multiplier is 1 / r", moneyMultiplier(0.2), 5, 1e-12);
    eq("first rounds of the chain", depositChain(1000, 0.1, 3).map((x) => Math.round(x)), [1000, 900, 810]);
    eq("investment at 7%", investmentAt([12, 10, 8, 6, 4, 2], 100, 7), 300);
    ok("a higher rate never raises investment", [0, 2, 4, 6, 8, 10, 12, 14].every((r, i, a) => i === 0 || investmentAt([12, 10, 8, 6, 4, 2], 100, r) <= investmentAt([12, 10, 8, 6, 4, 2], 100, a[i - 1])));
}
// ---------- macro ----------
{
    eq("GDP = C + I + G + X − M", gdp(600, 150, 200, 80, 110), 920);
    eq("GDP with a trade surplus", gdp(500, 100, 100, 150, 50), 800);
    near("real value 1100 at index 125", realValue(1100, 125), 880, 1e-9);
    eq("real value at index 100 is nominal", realValue(1234, 100), 1234);
    near("real growth is negative while nominal grows", growth(1000, realValue(1100, 125)), -12, 1e-9);
    const basket = [
        { name: "Bread", qty: 20, before: 2, after: 2.2 },
        { name: "Fuel", qty: 10, before: 3, after: 3.5 },
        { name: "Phone", qty: 1, before: 30, after: 30 },
    ];
    eq("basket cost before", basketCost(basket, "before"), 100);
    near("basket cost after", basketCost(basket, "after"), 109, 1e-9);
    near("CPI", cpiOf(basket), 109, 1e-9);
    near("inflation", inflationRate(basket), 9, 1e-9);
    near("unemployment rate uses the labour force", unemploymentRate(570, 30), 5, 1e-12);
    ok("dividing by the whole population gives the wrong answer", Math.abs(30 / 1000 * 100 - unemploymentRate(570, 30)) > 1);
    near("growth helper", growth(200, 210), 5, 1e-12);
}
// ---------- central bank model ----------
{
    const s = CB_SCENARIOS[0];
    const base = runCentralBank(s, Array(12).fill(4));
    const hike = runCentralBank(s, [8, ...Array(11).fill(4)]);
    eq("a hike changes nothing in the next quarter", [hike.y[1], hike.pi[1]], [base.y[1], base.pi[1]]);
    ok("output falls two quarters later, inflation has not moved yet", hike.y[2] < base.y[2] && hike.pi[2] === base.pi[2]);
    ok("inflation falls one quarter after that", hike.pi[3] < base.pi[3]);
    ok("a hike raises unemployment after the lag", hike.u[2] > base.u[2] && hike.u[1] === base.u[1]);
    let lowerInflation = true;
    let higherUnemployment = true;
    for (let r = 0; r < 10; r++) {
        const a = runCentralBank(s, Array(12).fill(r));
        const b = runCentralBank(s, Array(12).fill(r + 1));
        if (!(b.pi[12] < a.pi[12])) lowerInflation = false;
        if (!(b.u[12] > a.u[12])) higherUnemployment = false;
    }
    ok("raising the rate lowers final inflation at every level from 0 to 10", lowerInflation);
    ok("raising the rate raises final unemployment at every level from 0 to 10", higherUnemployment);
    const cut = runCentralBank(CB_SCENARIOS[1], [0, ...Array(11).fill(4)]);
    const keep = runCentralBank(CB_SCENARIOS[1], Array(12).fill(4));
    ok("cutting the rate in a slump raises output after the lag", cut.y[3] > keep.y[3]);
    near("steady state: inflation at target, no gap, neutral rate 4", runCentralBank({ ...s, pi0: 2, y0: 0, i0: 4 }, Array(12).fill(4)).pi[12], TARGET, 1e-9);
    for (const sc of CB_SCENARIOS) {
        const path = taylorPath(sc);
        ok(`Taylor-style path solves "${sc.name}"`, centralBankGoal(sc, path));
        ok(`holding the starting rate does not solve "${sc.name}"`, !centralBankGoal(sc, Array(12).fill(sc.i0)));
        ok(`a half-finished plan does not count in "${sc.name}"`, !centralBankGoal(sc, path.slice(0, 6)));
        ok(`rates stay in 0..10 in "${sc.name}"`, path.every((r) => r >= 0 && r <= 10));
    }
}
// ---------- fiscal ----------
{
    near("multiplier at MPC 0.6", spendingMultiplier(0.6), 2.5, 1e-12);
    near("multiplier at MPC 0.8", spendingMultiplier(0.8), 5, 1e-9);
    near("rounds of spending add up to k × ΔG", spendingRounds(40, 0.6, 400).reduce((a, b) => a + b, 0), 100, 1e-6);
    eq("the first rounds", spendingRounds(40, 0.6, 3).map((x) => Math.round(x * 100) / 100), [40, 24, 14.4]);
    ok("ppf: more tanks, fewer tractors", ppfButter(100, 60) < ppfButter(100, 50));
    near("ppf point (60, 80)", ppfButter(100, 60), 80, 1e-9);
    const c1 = ppfButter(100, 10) - ppfButter(100, 11);
    const c2 = ppfButter(100, 80) - ppfButter(100, 81);
    ok("opportunity cost rises along the frontier", c2 > c1);
}
// ---------- trade ----------
{
    const A = { wheat: 12, cloth: 6 };
    const B = { wheat: 4, cloth: 4 };
    eq("A's opportunity cost of wheat", costOfWheat(A), 0.5);
    eq("B's opportunity cost of wheat", costOfWheat(B), 1);
    ok("A has the comparative advantage in wheat, B in cloth", costOfWheat(A) < costOfWheat(B) && 1 / costOfWheat(B) < 1 / costOfWheat(A));
    ok("A is better at both in absolute terms", A.wheat > B.wheat && A.cloth > B.cloth);
    const auto = worldOutput(A, B, 0.5, 0.5);
    eq("50/50 output", auto, { wheat: 8, cloth: 5 });
    eq("country output", countryOutput(A, 0.25), { wheat: 3, cloth: 4.5 });
    // right way of specialising gives more cloth with the same wheat; wrong way loses both
    const good = worldOutput(A, B, 2 / 3, 0);
    near("specialising correctly: wheat unchanged", good.wheat, 8, 1e-9);
    near("specialising correctly: one more cloth", good.cloth, 6, 1e-9);
    const bad = worldOutput(A, B, 0, 1);
    ok("specialising the wrong way gives up 4 wheat for 1 cloth", bad.wheat === 4 && bad.cloth === 6);
    ok("the right way beats the wrong way in both goods or in value", good.wheat > bad.wheat && good.cloth >= bad.cloth);
    // brute force: no plan on the grid is outside the world frontier, and the best cloth for 8 wheat is 6
    let bestCloth = 0;
    for (let a = 0; a <= 100; a += 5) for (let b = 0; b <= 100; b += 5) {
        const w = worldOutput(A, B, a / 100, b / 100);
        if (w.wheat >= 8 - 1e-9) bestCloth = Math.max(bestCloth, w.cloth);
        ok("plans stay inside the world frontier", w.cloth <= (w.wheat <= 12 ? 10 - w.wheat / 2 : 4 - (w.wheat - 12)) + 1e-9);
    }
    near("most cloth possible with at least 8 wheat (grid search)", bestCloth, 5.9, 1e-9);
}
// ---------- tariffs ----------
{
    const free = tariffOutcome(CITY, 4, 0);
    eq("free trade: price, supply, demand, imports", [free.price, free.domesticSupply, free.demand, free.imports], [4, 20, 60, 40]);
    const t1 = tariffOutcome(CITY, 4, 1);
    eq("tariff $1: price and quantities", [t1.price, t1.domesticSupply, t1.demand, t1.imports], [5, 30, 50, 20]);
    eq("tariff $1: revenue", t1.revenue, 20);
    eq("tariff $1: deadweight loss", t1.dwl, 10);
    ok("a tariff raises the price, home output and lowers imports", t1.price > free.price && t1.domesticSupply > free.domesticSupply && t1.imports < free.imports);
    for (const t of [0.25, 0.5, 1, 1.5, 2, 3]) {
        const o = tariffOutcome(CITY, 4, t);
        near(`tariff ${t}: buyers' loss = producers' gain + revenue + deadweight loss`, o.csLost, o.psGain + o.revenue + o.dwl, 1e-9);
        // independent: integrate the demand and supply curves between the two prices
        const csInt = integrate((p) => qd(CITY, p), 4, o.price);
        const psInt = integrate((p) => qs(CITY, p), 4, o.price);
        near(`tariff ${t}: consumer surplus lost against integration`, o.csLost, csInt, 0.01);
        near(`tariff ${t}: producer gain against integration`, o.psGain, psInt, 0.01);
    }
    const huge = tariffOutcome(CITY, 4, 3);
    eq("a prohibitive tariff stops imports and the price stops at the autarky price", [huge.imports, huge.price, huge.revenue], [0, 6, 0]);
}
// ---------- exchange rates and externalities ----------
{
    eq("burger parity rate", parityRate(5, 4.5), 0.9);
    const X = { a: 20, b: 0.2, c: 4, m: 0.1, e: 3 };
    near("free market quantity", externQty(X, 0), 160 / 3, 1e-9);
    near("a tax equal to the harm gives the social optimum quantity", externQty(X, 3), 130 / 3, 1e-9);
    let bestTax = 0;
    let bestW = -Infinity;
    for (let t = 0; t <= 8; t += 0.01) {
        const w = externWelfare(X, externQty(X, t));
        if (w > bestW) {
            bestW = w;
            bestTax = t;
        }
    }
    near("the welfare-maximising tax equals the external harm (brute force)", bestTax, 3, 0.011);
    for (const q of [10, 30, 43.33, 60]) {
        const num = integrate((u) => X.a - X.b * u - (X.c + X.m * u) - X.e, 0, q);
        near(`welfare at ${q} against integration`, externWelfare(X, q), num, 0.01);
    }
    near("welfare loss with no tax = ½ × harm × excess units", externWelfare(X, externQty(X, 3)) - externWelfare(X, externQty(X, 0)), 0.5 * 3 * (160 / 3 - 130 / 3), 1e-6);
}

// ---------- levels ----------
const ids = new Set<string>();
let wrongCount = 0;
const solvedPositions = (l: Level) => {
    if (l.controls.length !== 1) return null;
    const ct = l.controls[0];
    if (!("min" in ct)) return null;
    let n = 0;
    let all = 0;
    for (let v = ct.min; v <= ct.max + 1e-9; v += ct.step) {
        all++;
        if (isSolved(l, { [ct.key]: v })) n++;
    }
    return { n, all };
};
for (const l of LEVELS) {
    const where = `level ${l.id}`;
    ok(where, !ids.has(l.id), "duplicate id");
    ids.add(l.id);
    ok(where, WORLDS.some((w) => w.id === l.world), "unknown world");
    ok(where, isSolved(l, l.solution), "its own solution does not solve it");
    ok(where, !isSolved(l, l.start), "solved at the start");
    ok(where, l.wrong.length >= 1, "no wrong answers listed");
    for (const w of l.wrong) {
        wrongCount++;
        ok(where, !isSolved(l, w), `wrong answer accepted: ${JSON.stringify(w).slice(0, 80)}`);
    }
    ok(where, new Set(l.quiz.options).size === 3 && l.quiz.options.every((o) => o.trim().length > 0), "quiz needs 3 different options");
    ok(where, [0, 1, 2].includes(l.quiz.answer), "quiz answer out of range");
    ok(where, l.story.length > 20 && l.goal.length > 10 && l.hint.length > 10 && l.learned.length > 20 && l.formulas.length >= 1, "missing text");
    // every control key exists in start and solution, and values lie inside the slider
    for (const ct of l.controls) {
        ok(where, ct.key in l.start && ct.key in l.solution, `control ${ct.key} missing in start or solution`);
        if ("min" in ct) {
            ok(where, l.solution[ct.key] >= ct.min - 1e-9 && l.solution[ct.key] <= ct.max + 1e-9, `solution for ${ct.key} outside the slider`);
            ok(where, l.start[ct.key] >= ct.min - 1e-9 && l.start[ct.key] <= ct.max + 1e-9, `start for ${ct.key} outside the slider`);
        }
    }
    const e = evaluate(l, l.solution);
    ok(where, e.readouts.length > 0, "no readouts");
    for (const p of e.plots) {
        const finite = p.type === "xy" ? p.items.every((it) => ("pts" in it ? it.pts.every((pt) => Number.isFinite(pt[0]) && Number.isFinite(pt[1])) : true)) : p.bars.every((b) => Number.isFinite(b.value));
        ok(where, finite, "chart has a non-finite number");
    }
    // single-slider levels must not be solved by most positions
    const pos = solvedPositions(l);
    if (pos) {
        ok(where, pos.n >= 1, "no slider position solves it");
        ok(where, pos.n <= Math.max(3, pos.all * 0.6), `${pos.n} of ${pos.all} slider positions solve it: too easy`);
    }
}
ok("level count", LEVELS.length >= 30, `only ${LEVELS.length} levels`);
ok("wrong answers", wrongCount >= 40, `only ${wrongCount} wrong answers`);
for (const w of WORLDS) ok(`world ${w.id}`, LEVELS.filter((l) => l.world === w.id).length >= 3, "fewer than 3 levels");
// the chart for the lemonade stand and a few key numbers through the engine
{
    const stand = LEVELS.find((l) => l.id === "lemonade-stand")!;
    const r = evaluate(stand, { price: 2.75 });
    eq("stand: profit readout", r.readouts.find((x) => x.label === "Profit")?.value, "$101.25");
    const sd = LEVELS.find((l) => l.id === "surplus-areas")!;
    const e = evaluate(sd, { price: 6 });
    eq("surplus level: totals through the engine", [e.readouts[1].value, e.readouts[2].value, e.readouts[3].value], ["$80.00", "$80.00", "$160.00"]);
    const xy = e.plots[0];
    ok("surplus chart has shaded areas", xy.type === "xy" && xy.items.filter((i) => i.t === "area").length === 2);
    // supply and demand chart anchors
    ok("chokePrice and supplyStart", chokePrice(CITY) === 10 && supplyStart(CITY) === 2);
    eq("a market with no trades at a price above every buyer", atPrice(CITY, 11).traded, 0);
}

console.log(
    failed
        ? `${failed} failure(s) in ${problems.size} place(s)`
        : `all good: ${checks} checks (models against brute force, integration and OpenStax examples), and ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable, none solved at the start, ${wrongCount} wrong answers rejected`,
);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
