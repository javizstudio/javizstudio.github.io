// Money Manager: the finance maths. Pure functions, no React.
// Money is kept in whole cents (integers). Rates are plain fractions (0.06 = 6%).
// Educational only, not financial advice.
//
// Checked against (public pages used to check the definitions):
//   https://www.investor.gov/introduction-investing/investing-basics/glossary/dollar-cost-averaging
//     (equal amounts at regular intervals buy more when the price is low and less when it is high)
//   https://www.investor.gov/financial-tools-calculators/calculators/compound-interest-calculator
//     (initial amount, monthly contribution, rate, compounding frequency)
// The CFPB, MoneyHelper and SEC pages blocked automated fetches (HTTP 403/404), so the APR/APY, emergency fund and
// fee definitions below follow the standard textbook formulas and were NOT checked against those pages:
//   https://www.consumerfinance.gov/ask-cfpb/what-is-the-difference-between-a-loans-interest-rate-and-the-apr-en-27/
//   https://www.moneyhelper.org.uk/en/savings/how-to-save/how-much-emergency-savings-should-you-have

export type Cents = number;

/** Round to the nearest cent, halves away from zero. */
export const roundC = (x: number): Cents => (x < 0 ? -Math.round(-x) : Math.round(x));
export const toCents = (dollars: number): Cents => roundC(dollars * 100);

/** Seeded random numbers (mulberry32). */
export function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
/** A normal draw (Box-Muller). */
export function normal(rng: () => number): number {
    const u = Math.max(rng(), 1e-12);
    const v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ---------- interest ----------
/** A = P (1 + r/n)^(n t) */
export const compound = (P: Cents, rate: number, n: number, years: number): Cents => roundC(P * Math.pow(1 + rate / n, n * years));
/** APY = (1 + APR/n)^n - 1 */
export const apyFromApr = (apr: number, n = 12): number => Math.pow(1 + apr / n, n) - 1;
/** APR = n ((1 + APY)^(1/n) - 1) */
export const aprFromApy = (apy: number, n = 12): number => n * (Math.pow(1 + apy, 1 / n) - 1);
/** The monthly rate that grows to a given APY after 12 months. */
export const monthlyFromApy = (apy: number): number => Math.pow(1 + apy, 1 / 12) - 1;

/** Short loan: fee per 100 borrowed over a number of days. The simple annual rate is fee/100 x 365/days. */
export const shortLoanApr = (feePer100: number, days: number): number => (feePer100 / 100) * (365 / days);
export const shortLoanApy = (feePer100: number, days: number): number => Math.pow(1 + feePer100 / 100, 365 / days) - 1;

// ---------- loans ----------
/** Monthly payment: M = P r / (1 - (1 + r)^-n), r = APR/12. Rounded to the nearest cent. */
export function payment(P: Cents, apr: number, months: number): Cents {
    const r = apr / 12;
    if (r === 0) return roundC(P / months);
    return roundC((P * r) / (1 - Math.pow(1 + r, -months)));
}
export type Row = { month: number; payment: Cents; interest: Cents; principal: Cents; balance: Cents };
/** Amortisation table. The last payment is adjusted so the balance ends at exactly 0. */
export function schedule(P: Cents, apr: number, months: number, pay: Cents = payment(P, apr, months)): Row[] {
    const rows: Row[] = [];
    let bal = P;
    for (let m = 1; m <= months && bal > 0; m++) {
        const interest = roundC((bal * apr) / 12);
        let p = pay;
        if (m === months || p >= bal + interest) p = bal + interest;
        const principal = p - interest;
        bal -= principal;
        rows.push({ month: m, payment: p, interest, principal, balance: bal });
    }
    return rows;
}
export type Payoff = { months: number; interest: Cents; total: Cents; balances: Cents[]; never: boolean };
const PAYOFF_CAP = 1200;
/** Pay a fixed amount every month on a balance. `never` is true if the payment does not even cover the interest. */
export function payoff(P: Cents, apr: number, pay: Cents): Payoff {
    let bal = P;
    let interest = 0;
    let total = 0;
    const balances = [P];
    let m = 0;
    while (bal > 0 && m < PAYOFF_CAP) {
        m++;
        const i = roundC((bal * apr) / 12);
        if (m === 1 && pay <= i) return { months: PAYOFF_CAP, interest: Infinity, total: Infinity, balances, never: true };
        interest += i;
        const p = Math.min(pay, bal + i);
        bal = bal + i - p;
        total += p;
        balances.push(bal);
    }
    return { months: m, interest, total, balances, never: bal > 0 };
}

export type Debt = { name: string; balance: Cents; apr: number; min: Cents };
export type Method = "avalanche" | "snowball";
export type PlanResult = { months: number; interest: Cents; paid: Cents; series: Cents[]; order: string[] };
/**
 * Pay every minimum, then put all the rest of a fixed monthly budget on one debt.
 * Avalanche: highest rate first. Snowball: smallest balance first.
 */
export function payoffPlan(debts: Debt[], budget: Cents, method: Method): PlanResult {
    const bal = debts.map((d) => d.balance);
    const order: string[] = [];
    const series: Cents[] = [bal.reduce((a, b) => a + b, 0)];
    let interest = 0;
    let paid = 0;
    let months = 0;
    while (bal.some((b) => b > 0) && months < PAYOFF_CAP) {
        months++;
        debts.forEach((d, i) => {
            if (bal[i] > 0) {
                const x = roundC((bal[i] * d.apr) / 12);
                bal[i] += x;
                interest += x;
            }
        });
        let left = budget;
        debts.forEach((d, i) => {
            if (bal[i] > 0) {
                const p = Math.min(d.min, bal[i]);
                bal[i] -= p;
                left -= p;
                paid += p;
            }
        });
        const active = debts.map((_, i) => i).filter((i) => bal[i] > 0);
        active.sort((a, b) => (method === "avalanche" ? debts[b].apr - debts[a].apr || bal[a] - bal[b] : bal[a] - bal[b] || debts[b].apr - debts[a].apr));
        for (const i of active) {
            const p = Math.min(left, bal[i]);
            bal[i] -= p;
            left -= p;
            paid += p;
        }
        debts.forEach((d, i) => {
            if (bal[i] === 0 && !order.includes(d.name)) order.push(d.name);
        });
        series.push(bal.reduce((a, b) => a + b, 0));
    }
    return { months, interest, paid, series, order };
}

// ---------- saving and investing ----------
/** Future value of equal deposits at the end of each month: F = pmt ((1 + i)^n - 1) / i. */
export function fvAnnuity(pmt: Cents, i: number, n: number): Cents {
    if (i === 0) return pmt * n;
    return roundC((pmt * (Math.pow(1 + i, n) - 1)) / i);
}
/** Month by month version (rounds every month). Used to cross-check the formula. */
export function fvMonthly(start: Cents, pmt: Cents, i: number, n: number): { final: Cents; path: Cents[] } {
    let b = start;
    const path = [b];
    for (let m = 0; m < n; m++) {
        b = roundC(b * (1 + i)) + pmt;
        path.push(b);
    }
    return { final: b, path };
}
/** The monthly deposit needed to reach a goal: pmt = F i / ((1 + i)^n - 1), rounded up to a cent. */
export function depositForGoal(goal: Cents, i: number, n: number): Cents {
    if (i === 0) return Math.ceil(goal / n);
    return Math.ceil((goal * i) / (Math.pow(1 + i, n) - 1));
}
/** Rule of 72: years to double = 72 / rate in percent. */
export const rule72 = (ratePct: number): number => 72 / ratePct;
/** Exact: years to double = ln 2 / ln(1 + r). */
export const doubleExact = (ratePct: number): number => Math.log(2) / Math.log(1 + ratePct / 100);
export const rule72Error = (ratePct: number): number => rule72(ratePct) - doubleExact(ratePct);
/** What money is worth in today's terms after some years of inflation. */
export const realValue = (nominal: Cents, inflation: number, years: number): Cents => roundC(nominal / Math.pow(1 + inflation, years));
/** Lump sum that grows at (gross return - yearly fee). */
export const afterFees = (P: Cents, grossReturn: number, fee: number, years: number): Cents => roundC(P * Math.pow(1 + grossReturn - fee, years));
/** Dollar-cost averaging: buy the same amount each month at the given prices. */
export function dca(amount: Cents, prices: number[]): { shares: number; spent: Cents; avgCost: number; avgPrice: number } {
    const shares = prices.reduce((s, p) => s + amount / 100 / p, 0);
    const spent = amount * prices.length;
    return { shares, spent, avgCost: spent / 100 / shares, avgPrice: prices.reduce((a, b) => a + b, 0) / prices.length };
}

// ---------- goals and retirement ----------
/** Rule of thumb only: savings needed = yearly spending / withdrawal rate (4% means 25 times). */
export const retirementTarget = (annualSpend: Cents, withdrawalRate: number): Cents => roundC(annualSpend / withdrawalRate);
/** Employer match: employer adds `rate` of what you put in, up to `cap` of your gross pay. */
export const matchAmount = (grossMonthly: Cents, contribution: Cents, rate: number, cap: number): Cents => roundC(Math.min(contribution, roundC(grossMonthly * cap)) * rate);

// ---------- rent or buy (simplified) ----------
export type RentBuy = {
    price: Cents;
    downPct: number;
    apr: number;
    termYears: number;
    upkeepPct: number; // property tax, repairs and insurance per year, as a share of the home value
    growth: number; // home price growth per year
    sellPct: number; // selling costs
    rent: Cents; // monthly rent in year 1
    rentGrowth: number;
    invest: number; // what the down payment could earn if you rented instead
};
export const RENT_BUY: RentBuy = { price: 30000000, downPct: 0.2, apr: 0.065, termYears: 30, upkeepPct: 0.02, growth: 0.03, sellPct: 0.06, rent: 170000, rentGrowth: 0.03, invest: 0.05 };
export type RentBuyResult = { buyCost: Cents; rentCost: Cents; interest: Cents; upkeep: Cents; selling: Cents; gain: Cents; lost: Cents; buyWins: boolean };
/**
 * Money that is gone for good after `years`.
 * Buying: mortgage interest + upkeep + selling costs + what the down payment could have earned - the rise in the home value.
 * Renting: all the rent. The part of each mortgage payment that repays the loan is not a cost, you own it.
 */
export function rentVsBuy(a: RentBuy, years: number): RentBuyResult {
    const down = roundC(a.price * a.downPct);
    const loan = a.price - down;
    const rows = schedule(loan, a.apr, a.termYears * 12);
    const interest = rows.slice(0, years * 12).reduce((s, r) => s + r.interest, 0);
    let upkeep = 0;
    for (let y = 0; y < years; y++) upkeep += roundC(a.price * Math.pow(1 + a.growth, y) * a.upkeepPct);
    const value = roundC(a.price * Math.pow(1 + a.growth, years));
    const selling = roundC(value * a.sellPct);
    const gain = value - a.price;
    const lost = roundC(down * (Math.pow(1 + a.invest, years) - 1));
    const buyCost = interest + upkeep + selling + lost - gain;
    let rentCost = 0;
    for (let y = 0; y < years; y++) rentCost += roundC(a.rent * 12 * Math.pow(1 + a.rentGrowth, y));
    return { buyCost, rentCost, interest, upkeep, selling, gain, lost, buyWins: buyCost < rentCost };
}

// ---------- display ----------
export const CURRENCIES = ["$", "£", "€", "¥", "₹"] as const;
export function money(c: Cents, sym = "$", cents = true): string {
    const neg = c < 0;
    const a = Math.abs(c);
    const whole = Math.floor(a / 100)
        .toString()
        .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const tail = cents ? "." + String(a % 100).padStart(2, "0") : "";
    return `${neg ? "-" : ""}${sym}${whole}${tail}`;
}
export const pct = (x: number, d = 2): string => `${(x * 100).toFixed(d)}%`;
