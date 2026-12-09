// Economy Sim: the textbook models, as plain functions (no React).
//
// Checked against (fetched and read while building):
//   - OpenStax, Principles of Economics 3e, "Price elasticity of demand and price elasticity of supply"
//     https://openstax.org/books/principles-economics-3e/pages/5-1-price-elasticity-of-demand-and-price-elasticity-of-supply
//     (midpoint method: % change = (Q2 - Q1) / ((Q2 + Q1) / 2); elastic > 1, unitary = 1, inelastic < 1)
//   - Federal Reserve Board, "Reserve Requirements"
//     https://www.federalreserve.gov/monetarypolicy/reservereq.htm
//     (reserve requirement ratios were set to zero on 26 March 2020, so the money multiplier is a teaching model)
//   - Bank of England, "Inflation and the 2% target"
//     https://www.bankofengland.co.uk/monetary-policy/inflation
//     (2% CPI target, CPI is measured from a shopping basket of about 700 items)
// The rest (linear supply and demand, surplus triangles, deadweight loss, MR = MC, GDP = C + I + G + NX,
// 1 / (1 - MPC), comparative advantage, tariffs, Pigouvian taxes) is standard textbook material (OpenStax chapters
// on demand and supply, costs, monopoly, GDP, the expenditure multiplier, trade). Those OpenStax pages could not
// be fetched by their guessed URLs, so those formulas were checked by hand and by the independent tests only.
//
// Where the game simplifies: straight-line curves, one good per market, no taxes or imports in the simple
// multiplier, reserve banking with no cash drain and no reserve requirement in real life, a three-equation
// central bank model with made-up coefficients (a teaching model, not a forecast).

export const r2 = (x: number) => Math.round(x * 100) / 100;

// ---------- linear markets: Qd = da - db * P,  Qs = sc + sd * P ----------
export type Market = { da: number; db: number; sc: number; sd: number };
export const qd = (m: Market, p: number) => Math.max(0, m.da - m.db * p);
export const qs = (m: Market, p: number) => Math.max(0, m.sc + m.sd * p);
/** Inverse demand: the highest price buyers pay for the q-th unit. */
export const demandPrice = (m: Market, q: number) => (m.da - q) / m.db;
/** Inverse supply: the lowest price sellers accept for the q-th unit. */
export const supplyPrice = (m: Market, q: number) => (q - m.sc) / m.sd;
export function equilibrium(m: Market) {
    const p = (m.da - m.sc) / (m.db + m.sd);
    return { p, q: m.da - m.db * p };
}
/** Price where the demand curve hits zero quantity (the top of the curve). */
export const chokePrice = (m: Market) => m.da / m.db;
/** Price where the supply curve starts (quantity zero). */
export const supplyStart = (m: Market) => Math.max(0, -m.sc / m.sd);

export type Controlled = { price: number; qd: number; qs: number; traded: number; shortage: number; excess: number; cs: number; ps: number; total: number; dwl: number };
/**
 * What happens at a price, optionally under a ceiling (a price cap) or a floor (a minimum price).
 * Trade is the short side of the market. Surplus assumes the units go to the buyers who value them most
 * (the best case, which is how textbooks draw the triangle).
 */
export function atPrice(m: Market, ask: number, ceiling?: number, floor?: number): Controlled {
    const eq = equilibrium(m);
    let price = ask;
    if (ceiling !== undefined && ceiling < eq.p) price = ceiling;
    if (floor !== undefined && floor > eq.p) price = floor;
    const d = qd(m, price);
    const s = qs(m, price);
    const traded = Math.min(d, s);
    const top = chokePrice(m);
    const dTop = demandPrice(m, traded);
    const sBottom = supplyStart(m);
    const sTop = traded > 0 ? supplyPrice(m, Math.max(traded, m.sc)) : sBottom;
    const cs = traded * ((top + dTop) / 2 - price);
    const ps = traded * (price - (sBottom + sTop) / 2);
    const best = equilibrium(m);
    const total = traded * ((top + dTop) / 2 - (sBottom + sTop) / 2);
    const eqTotal = totalSurplusAt(m, best.q);
    return { price, qd: d, qs: s, traded, shortage: Math.max(0, d - s), excess: Math.max(0, s - d), cs, ps, total, dwl: eqTotal - total };
}
/** Total surplus when q units trade: the area between the demand and supply curves from 0 to q. */
export function totalSurplusAt(m: Market, q: number) {
    const top = chokePrice(m);
    const bottom = supplyStart(m);
    return q * ((top + demandPrice(m, q)) / 2 - (bottom + (q > 0 ? supplyPrice(m, Math.max(q, m.sc)) : bottom)) / 2);
}

// ---------- many buyers and sellers, each with a reservation price ----------
export const buyersAt = (values: number[], p: number) => values.filter((v) => v >= p).length;
export const sellersAt = (costs: number[], p: number) => costs.filter((c) => c <= p).length;
/** Sort-and-pair method: trade while the next buyer values the good at least as much as the next seller's cost. */
export function discreteEquilibrium(values: number[], costs: number[]) {
    const v = [...values].sort((a, b) => b - a);
    const c = [...costs].sort((a, b) => a - b);
    let k = 0;
    while (k < v.length && k < c.length && v[k] >= c[k]) k++;
    if (k === 0) return { q: 0, low: 0, high: 0 };
    const low = Math.max(c[k - 1], k < v.length ? v[k] : 0);
    const high = Math.min(v[k - 1], k < c.length ? c[k] : Infinity);
    return { q: k, low, high };
}

// ---------- elasticity and revenue ----------
export const revenue = (m: Market, p: number) => p * qd(m, p);
/** Elasticity at one point of the demand curve, as a positive number: (dQ/dP) * (P / Q). */
export const pointElasticity = (m: Market, p: number) => (qd(m, p) > 0 ? (m.db * p) / qd(m, p) : Infinity);
/** Midpoint (arc) method, as in OpenStax. Positive number. */
export function midpointElasticity(p1: number, q1: number, p2: number, q2: number) {
    const dq = (q2 - q1) / ((q1 + q2) / 2);
    const dp = (p2 - p1) / ((p1 + p2) / 2);
    return Math.abs(dq / dp);
}

// ---------- costs: TC(q) = F + v q + d q^2 ----------
export type Costs = { F: number; v: number; d: number };
export const totalCost = (c: Costs, q: number) => c.F + c.v * q + c.d * q * q;
export const marginalCost = (c: Costs, q: number) => c.v + 2 * c.d * q;
export const avgCost = (c: Costs, q: number) => totalCost(c, q) / q;
export const avgVarCost = (c: Costs, q: number) => c.v + c.d * q;
/** With d > 0, average total cost is lowest where it meets marginal cost: q = sqrt(F / d). */
export const minAvgCostQty = (c: Costs) => Math.sqrt(c.F / c.d);
/** Break-even quantity when each unit sells for p and costs v to make: F / (p - v). */
export const breakEvenQty = (F: number, p: number, v: number) => F / (p - v);
export const profitTaker = (c: Costs, p: number, q: number) => p * q - totalCost(c, q);
/** A price taker sells where P = MC: q = (p - v) / (2d). */
export const priceTakerQty = (c: Costs, p: number) => Math.max(0, (p - c.v) / (2 * c.d));

// ---------- monopoly: inverse demand P = a - bQ, constant marginal cost c ----------
export type Monopoly = { a: number; b: number; c: number };
export const monoPrice = (m: Monopoly, q: number) => m.a - m.b * q;
/** Marginal revenue for linear demand falls twice as fast as the price: MR = a - 2bQ. */
export const monoMR = (m: Monopoly, q: number) => m.a - 2 * m.b * q;
export const monoProfit = (m: Monopoly, q: number) => (monoPrice(m, q) - m.c) * q;
export function monopolyOutcome(m: Monopoly) {
    const q = (m.a - m.c) / (2 * m.b);
    return { q, p: monoPrice(m, q), profit: monoProfit(m, q), competitiveQ: (m.a - m.c) / m.b, competitiveP: m.c };
}

// ---------- money and banks ----------
/** Each round the bank keeps r of the deposit and lends the rest, which comes back as a new deposit. */
export function depositChain(initial: number, r: number, rounds: number) {
    const out: number[] = [];
    let d = initial;
    for (let i = 0; i < rounds; i++) {
        out.push(d);
        d *= 1 - r;
    }
    return out;
}
export const moneyMultiplier = (r: number) => 1 / r;
/** Investment demand: a firm builds every project that earns at least the interest rate it pays. */
export const investmentAt = (returns: number[], size: number, rate: number) => size * returns.filter((x) => x >= rate).length;

// ---------- macro ----------
export const gdp = (c: number, i: number, g: number, x: number, m: number) => c + i + g + (x - m);
export const realValue = (nominal: number, priceIndex: number) => nominal / (priceIndex / 100);
export type BasketItem = { name: string; qty: number; before: number; after: number };
export const basketCost = (items: BasketItem[], year: "before" | "after") => items.reduce((s, it) => s + it.qty * it[year], 0);
export const cpiOf = (items: BasketItem[]) => (basketCost(items, "after") / basketCost(items, "before")) * 100;
export const inflationRate = (items: BasketItem[]) => cpiOf(items) - 100;
export const unemploymentRate = (employed: number, unemployed: number) => (unemployed / (employed + unemployed)) * 100;
export const growth = (from: number, to: number) => ((to - from) / from) * 100;

// ---------- the simplified central bank model (a teaching model) ----------
// Quarterly. y = output gap (% of potential), pi = inflation (%), i = policy rate (%).
//   y(t+1)  = 0.7 y(t) - 0.25 (i(t-1) - pi(t-1) - R_STAR) + demand shock
//   pi(t+1) = 0.6 pi(t) + 0.4 TARGET + 0.2 y(t) + price shock
//   u(t)    = U_NATURAL - 0.5 y(t)            (an Okun-style link)
// The policy rate reaches output after two quarters and inflation after three.
export const TARGET = 2;
export const R_STAR = 2;
export const U_NATURAL = 5;
export type CbScenario = { name: string; pi0: number; y0: number; i0: number; quarters: number; demandShocks: number[]; priceShocks: number[] };
export type CbRun = { y: number[]; pi: number[]; u: number[]; i: number[] };
export const unemploymentFromGap = (y: number) => U_NATURAL - 0.5 * y;
/** Run the model for the rates chosen so far. State arrays have one more entry than there are rates. */
export function runCentralBank(s: CbScenario, rates: number[]): CbRun {
    const y = [s.y0];
    const pi = [s.pi0];
    for (let t = 0; t < rates.length; t++) {
        const prevRate = t === 0 ? s.i0 : rates[t - 1];
        const prevPi = t === 0 ? s.pi0 : pi[t - 1];
        y.push(0.7 * y[t] - 0.25 * (prevRate - prevPi - R_STAR) + (s.demandShocks[t] ?? 0));
        pi.push(0.6 * pi[t] + 0.4 * TARGET + 0.2 * y[t] + (s.priceShocks[t] ?? 0));
    }
    return { y, pi, u: y.map(unemploymentFromGap), i: [s.i0, ...rates] };
}
/** Goal: in the last four quarters inflation is within 0.5 points of 2% and unemployment is at most 5.6%. */
export function centralBankGoal(s: CbScenario, rates: number[]) {
    if (rates.length < s.quarters) return false;
    const run = runCentralBank(s, rates.slice(0, s.quarters));
    const last = run.pi.length;
    for (let k = last - 4; k < last; k++) if (Math.abs(run.pi[k] - TARGET) > 0.5 || run.u[k] > 5.6) return false;
    return true;
}
/** A simplified Taylor-style rule: i = r* + pi + 0.5 (pi - target) + 0.5 y. Clamped to 0..10. */
export const taylorRate = (pi: number, y: number) => Math.min(10, Math.max(0, R_STAR + pi + 0.5 * (pi - TARGET) + 0.5 * y));
export function taylorPath(s: CbScenario) {
    const rates: number[] = [];
    for (let t = 0; t < s.quarters; t++) {
        const run = runCentralBank(s, rates);
        rates.push(Math.round(taylorRate(run.pi[t], run.y[t]) * 2) / 2);
    }
    return rates;
}

// ---------- fiscal policy (simplified) ----------
/** Spending multiplier with no taxes or imports: 1 / (1 - MPC). */
export const spendingMultiplier = (mpc: number) => 1 / (1 - mpc);
export const spendingRounds = (dG: number, mpc: number, rounds: number) => Array.from({ length: rounds }, (_, i) => dG * mpc ** i);

// ---------- trade-offs and trade ----------
/** A bowed-out production possibilities frontier: guns^2 + butter^2 = R^2. */
export const ppfButter = (R: number, guns: number) => Math.sqrt(Math.max(0, R * R - guns * guns));
export type Country = { wheat: number; cloth: number };
/** Output when a share `wheatShare` (0..1) of the country's time goes to wheat. */
export const countryOutput = (c: Country, wheatShare: number) => ({ wheat: c.wheat * wheatShare, cloth: c.cloth * (1 - wheatShare) });
/** Opportunity cost of one unit of wheat, in cloth. */
export const costOfWheat = (c: Country) => c.cloth / c.wheat;
export const worldOutput = (a: Country, b: Country, shareA: number, shareB: number) => {
    const x = countryOutput(a, shareA);
    const y = countryOutput(b, shareB);
    return { wheat: x.wheat + y.wheat, cloth: x.cloth + y.cloth };
};
export function tariffOutcome(m: Market, worldPrice: number, tariff: number) {
    const eq = equilibrium(m);
    const price = Math.min(worldPrice + tariff, Math.max(worldPrice, eq.p));
    const t = price - worldPrice;
    const d = qd(m, price);
    const s = qs(m, price);
    const d0 = qd(m, worldPrice);
    const s0 = qs(m, worldPrice);
    const imports = Math.max(0, d - s);
    return {
        price,
        domesticSupply: s,
        demand: d,
        imports,
        revenue: t * imports,
        dwl: 0.5 * t * (s - s0) + 0.5 * t * (d0 - d),
        csLost: ((d0 + d) / 2) * t,
        psGain: ((s0 + s) / 2) * t,
    };
}
/** Euros per dollar at which a burger costs the same on both sides (purchasing power parity). */
export const parityRate = (usd: number, eur: number) => eur / usd;

// ---------- externalities ----------
// Inverse demand P = a - bQ, private marginal cost P = c + mQ, a harm of e per unit that nobody pays for.
export type Extern = { a: number; b: number; c: number; m: number; e: number };
export const externQty = (x: Extern, tax: number) => Math.max(0, (x.a - x.c - tax) / (x.b + x.m));
/** Social welfare = value to buyers - private cost - harm. */
export const externWelfare = (x: Extern, q: number) => (x.a - x.c - x.e) * q - ((x.b + x.m) * q * q) / 2;
