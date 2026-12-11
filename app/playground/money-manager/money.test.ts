// Checks Money Manager: the finance formulas against hand-worked and known values, avalanche against snowball (and a
// brute force over every payoff order), the rule of 72 error table, fee drag, the seeded monthly simulation (same seed,
// same life, and money is conserved), and every level: solvable, not solved at the start, wrong answers rejected with a reason.
// Run with: npm run test:money
import { CURRENCIES, RENT_BUY, aprFromApy, apyFromApr, compound, dca, depositForGoal, doubleExact, fvAnnuity, fvMonthly, matchAmount, money, mulberry32, payment, payoff, payoffPlan, realValue, rentVsBuy, retirementTarget, roundC, rule72, rule72Error, schedule, shortLoanApr, afterFees, type Debt } from "./finance";
import { mixReturns, stdev, stockWorld } from "./invest";
import { LEVELS, WORLDS, checkAsk, checkLab, checkPick, runLife, startVerdict } from "./levels";
import { BASE, DEFAULT_PLAN, eventsFor, simulate, startRecord, type MonthRecord, type Plan, type Scenario } from "./sim";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};
let checks = 0;

// ---------- loan payments (known values) ----------
{
    eq("10,000 at 6% for 5 years", payment(1000000, 0.06, 60), 19333);
    eq("200,000 at 6% for 30 years", payment(20000000, 0.06, 360), 119910);
    eq("20,000 at 4% for 5 years", payment(2000000, 0.04, 60), 36833);
    eq("100,000 at 5% for 15 years", payment(10000000, 0.05, 180), 79079);
    eq("0% loan is just principal / months", payment(120000, 0, 12), 10000);
    checks += 5;
}
// ---------- amortisation ----------
{
    const loans: [number, number, number][] = [[1000000, 0.06, 60], [20000000, 0.06, 360], [2000000, 0.04, 60], [10000000, 0.05, 180], [123457, 0.1999, 17], [500000, 0.21, 24], [99999, 0.0725, 7]];
    for (const [P, apr, n] of loans) {
        const rows = schedule(P, apr, n);
        const tag = `${P}/${apr}/${n}`;
        eq(`principal repaid adds up to the loan ${tag}`, rows.reduce((s, r) => s + r.principal, 0), P);
        eq(`payments = loan + interest ${tag}`, rows.reduce((s, r) => s + r.payment, 0), P + rows.reduce((s, r) => s + r.interest, 0));
        eq(`ends at zero ${tag}`, rows[rows.length - 1].balance, 0);
        eq(`has ${n} rows ${tag}`, rows.length, n);
        // independent: the balance each month in floating point stays within a few cents
        let bal = P;
        const m = payment(P, apr, n);
        for (const r of rows.slice(0, -1)) {
            bal = bal * (1 + apr / 12) - m;
            if (Math.abs(bal - r.balance) > 3 + r.month) fail(`balance drifts from float maths ${tag}`, `month ${r.month}: ${bal} vs ${r.balance}`);
        }
        checks += 4;
    }
    const rows = schedule(20000000, 0.06, 360);
    eq("month 1 interest on 200,000 at 6% is 1,000.00", rows[0].interest, 100000);
    eq("month 1 repays 199.10", rows[0].principal, 19910);
    near("interest over 30 years (known ≈ 231,676)", rows.reduce((s, r) => s + r.interest, 0) / 100, 231676.38, 1);
    checks += 3;
}
// ---------- APR and APY ----------
{
    near("24% APR monthly is 26.8242% APY", apyFromApr(0.24, 12) * 100, 26.8242, 0.0001);
    near("12% APR monthly is 12.6825% APY", apyFromApr(0.12, 12) * 100, 12.6825, 0.0001);
    near("5% APR daily is 5.1267% APY", apyFromApr(0.05, 365) * 100, 5.1267, 0.0001);
    near("one period a year: APY = APR", apyFromApr(0.07, 1), 0.07, 1e-12);
    for (const apr of [0.01, 0.05, 0.24, 0.5]) near(`APR -> APY -> APR ${apr}`, aprFromApy(apyFromApr(apr, 12), 12), apr, 1e-12);
    near("payday: 15 per 100 for 14 days is 391.07% APR", shortLoanApr(15, 14) * 100, 391.0714, 0.001);
    checks += 10;
}
// ---------- compound interest and annuities ----------
{
    eq("1,000 at 5% yearly for 10 years", compound(100000, 0.05, 1, 10), 162889);
    eq("5,000 at 6% monthly for 10 years", compound(500000, 0.06, 12, 10), 909698);
    eq("100 a month at 1% a month for 12 months (known 1,268.25)", fvAnnuity(10000, 0.01, 12), 126825);
    eq("0% rate: just the deposits", fvAnnuity(10000, 0, 12), 120000);
    for (const [pmt, i, n] of [[30000, 0.005, 480], [10000, 0.01, 12], [5000, 0.0025, 200], [53000, 0.04 / 12, 36]] as const) {
        const a = fvAnnuity(pmt, i, n);
        const b = fvMonthly(0, pmt, i, n).final;
        near(`formula equals month-by-month ${pmt}/${i}/${n}`, a, b, n);
    }
    for (const [goal, i, n] of [[2000000, 0.04 / 12, 36], [5000000, 0.005, 120], [100000, 0.001, 10]] as const) {
        const d = depositForGoal(goal, i, n);
        eq(`the deposit reaches the goal ${goal}`, fvAnnuity(d, i, n) >= goal - 1, true);
        eq(`one cent less is not enough ${goal}`, fvAnnuity(d - 2, i, n) < goal, true);
    }
    eq("20,000 in 36 months at 4% needs 523.82 a month", depositForGoal(2000000, 0.04 / 12, 36), 52382);
    near("inflation: 10,000 at 3% for 20 years buys 5,536.76", realValue(1000000, 0.03, 20) / 100, 5536.76, 0.01);
    checks += 14;
}
// ---------- rule of 72 ----------
{
    const table: [number, number][] = [[1, 69.6607], [2, 35.0028], [4, 17.673], [6, 11.8957], [8, 9.0065], [10, 7.2725], [12, 6.1163], [18, 4.1878], [24, 3.2223]];
    for (const [r, exact] of table) {
        near(`exact doubling time at ${r}%`, doubleExact(r), exact, 0.0001);
        near(`rule of 72 error at ${r}%`, rule72Error(r), 72 / r - exact, 0.0001);
        near(`money really doubles after the exact time at ${r}%`, Math.pow(1 + r / 100, doubleExact(r)), 2, 1e-9);
    }
    let best = 1;
    for (let r = 2; r <= 20; r++) if (Math.abs(rule72(r) - doubleExact(r)) < Math.abs(rule72(best) - doubleExact(best))) best = r;
    eq("the rule of 72 is most accurate at 8% (whole numbers 1 to 20)", best, 8);
    eq("it overestimates at low rates and underestimates at high rates", [rule72Error(2) > 0, rule72Error(18) < 0], [true, true]);
    checks += 29;
}
// ---------- fees ----------
{
    eq("1% fee over 30 years: 10,000 becomes 57,434.91", afterFees(1000000, 0.07, 0.01, 30), 5743491);
    eq("0.1% fee over 30 years: 10,000 becomes 74,016.95", afterFees(1000000, 0.07, 0.001, 30), 7401695);
    eq("the 1% fee costs 16,582.04", afterFees(1000000, 0.07, 0.001, 30) - afterFees(1000000, 0.07, 0.01, 30), 1658204);
    const prev = [0, 0.001, 0.005, 0.01, 0.02].map((f) => afterFees(1000000, 0.07, f, 30));
    eq("more fee, less money", prev.every((v, i) => i === 0 || v < prev[i - 1]), true);
    checks += 4;
}
// ---------- dollar-cost averaging ----------
{
    const r = dca(10000, [10, 5, 8, 10, 5, 8]);
    near("85 shares", r.shares, 85, 1e-9);
    near("average cost 600 / 85", r.avgCost, 600 / 85, 1e-9);
    const rng = mulberry32(5);
    let ok = true;
    for (let t = 0; t < 500; t++) {
        const prices = Array.from({ length: 6 }, () => 1 + Math.floor(rng() * 50));
        const x = dca(10000, prices);
        if (x.avgCost > x.avgPrice + 1e-9) ok = false;
    }
    eq("average cost is never above the average price (500 random price paths)", ok, true);
    checks += 3;
}
// ---------- avalanche against snowball ----------
{
    const rng = mulberry32(2024);
    let worse = 0;
    let strictlyBetter = 0;
    const sets = 400;
    for (let t = 0; t < sets; t++) {
        const k = 2 + Math.floor(rng() * 3);
        const debts: Debt[] = Array.from({ length: k }, (_, i) => {
            const balance = 20000 + Math.floor(rng() * 800000);
            return { name: `d${i}`, balance, apr: 0.03 + Math.floor(rng() * 28) / 100, min: Math.max(2500, Math.round(balance * 0.03)) };
        });
        const mins = debts.reduce((s, d) => s + d.min, 0);
        const budget = mins + Math.floor(rng() * 60000);
        const a = payoffPlan(debts, budget, "avalanche");
        const s = payoffPlan(debts, budget, "snowball");
        if (a.interest > s.interest + 3 * a.months) worse++;
        if (a.interest < s.interest) strictlyBetter++;
        if (a.interest > s.interest) fail(`avalanche paid ${a.interest - s.interest} cents more than snowball`, `set ${t}`);
        checks++;
    }
    eq("avalanche never pays more interest than snowball (400 random sets)", worse, 0);
    eq("avalanche is strictly cheaper in many of them", strictlyBetter > 100, true);
    // brute force: try every order of attacking the debts in float maths, avalanche must match the best
    const debts: Debt[] = [{ name: "a", balance: 80000, apr: 0.09, min: 2500 }, { name: "b", balance: 600000, apr: 0.22, min: 15000 }, { name: "c", balance: 250000, apr: 0.15, min: 7000 }, { name: "d", balance: 40000, apr: 0.28, min: 2500 }];
    const perms = (xs: number[]): number[][] => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
    const budget = 70000;
    const floatInterest = (order: number[]) => {
        const bal = debts.map((d) => d.balance);
        let interest = 0;
        for (let m = 0; m < 1200 && bal.some((b) => b > 1e-9); m++) {
            debts.forEach((d, i) => {
                const x = (bal[i] * d.apr) / 12;
                bal[i] += x;
                interest += x;
            });
            let left = budget;
            debts.forEach((d, i) => {
                const p = Math.min(d.min, bal[i]);
                bal[i] -= p;
                left -= p;
            });
            for (const i of order) {
                const p = Math.min(left, bal[i]);
                bal[i] -= p;
                left -= p;
            }
        }
        return interest;
    };
    const all = perms([0, 1, 2, 3]).map(floatInterest);
    const best = Math.min(...all);
    const worst = Math.max(...all);
    const av = payoffPlan(debts, budget, "avalanche").interest;
    near("avalanche equals the best of all 24 payoff orders (brute force)", av, best, 30);
    eq("the orders really differ", worst - best > 1000, true);
    checks += 3;
}
// ---------- simulation: determinism, events and conserved money ----------
const randomScenario = (seed: number): Scenario => ({ ...BASE, seed, months: 36, randomEvents: true, startCash: 50000, startSavings: 200000, startInvest: 300000, card: { balance: 150000, apr: 0.24 }, loan: { balance: 800000, apr: 0.06, payment: 25000 }, match: { rate: 0.5, cap: 0.06 } });
const randomPlan = (rng: () => number): Plan => ({ wants: Math.floor(rng() * 200000), save: Math.floor(rng() * 80000), invest: Math.floor(rng() * 120000) - 30000, extraDebt: Math.floor(rng() * 60000), extraTo: rng() < 0.5 ? "card" : "loan", insured: rng() < 0.5 });
function identities(sc: Scenario, h: MonthRecord[], tag: string) {
    let prev = startRecord(sc);
    for (const r of h) {
        const cashIn = r.income + r.bonus + r.sold + r.borrowed + r.fromSavings;
        const cashOut = r.needs + r.wants + r.premium + r.oneOff + r.deposit + r.buy + r.cardPay + r.loanPay;
        if (cashIn !== cashOut + (r.cash - prev.cash)) fail(`cash does not balance ${tag}`, `month ${r.month}: in ${cashIn}, out ${cashOut}, change ${r.cash - prev.cash}`);
        const dNet = r.netWorth - prev.netWorth;
        const earned = r.income + r.bonus + r.match + r.savingsInterest + r.investReturn - r.needs - r.wants - r.premium - r.oneOff - r.cardInterest - r.loanInterest;
        if (dNet !== earned) fail(`net worth change is not income minus spending ${tag}`, `month ${r.month}: ${dNet} vs ${earned}`);
        const pieces = r.cash + r.savings + r.invested - r.card - r.loan;
        if (pieces !== r.netWorth) fail(`net worth is the sum of its parts ${tag}`, `month ${r.month}`);
        if (r.cash < 0 || r.savings < 0 || r.invested < 0 || r.card < 0 || r.loan < 0) fail(`a balance went negative ${tag}`, `month ${r.month}: ${JSON.stringify({ cash: r.cash, sav: r.savings, inv: r.invested, card: r.card, loan: r.loan })}`);
        prev = r;
        checks += 4;
    }
}
let simMonths = 0;
{
    for (let seed = 1; seed <= 40; seed++) {
        const sc = randomScenario(seed);
        const rng = mulberry32(seed * 31);
        const plans = Array.from({ length: sc.months }, () => randomPlan(rng));
        const a = simulate(sc, plans);
        const b = simulate(sc, plans);
        eq(`same seed and plans give the same life (seed ${seed})`, a, b);
        identities(sc, a, `seed ${seed}`);
        simMonths += a.length;
    }
    const sc = randomScenario(3);
    const plans = Array.from({ length: 36 }, () => DEFAULT_PLAN);
    eq("a different seed gives a different life", JSON.stringify(simulate(sc, plans)) === JSON.stringify(simulate({ ...sc, seed: 4 }, plans)), false);
    eq("events do not depend on the player's choices", JSON.stringify(simulate(sc, plans).map((r) => r.events)), JSON.stringify(simulate(sc, plans.map((p) => ({ ...p, wants: 0, save: 5000 }))).map((r) => r.events)));
    eq("playing 5 months then 12 matches the first 5 of 12", simulate(sc, plans, 5), simulate(sc, plans, 12).slice(0, 5));
    // frequencies of random events over many months
    const n = 20000;
    const c = { car: 0, medical: 0, bonus: 0, raise: 0, layoff: 0, disaster: 0 };
    for (let m = 0; m < n; m++) for (const e of eventsFor(99, m)) c[e.kind]++;
    near("car repairs happen in about 8% of months", c.car / n, 0.08, 0.01);
    near("medical bills about 6%", c.medical / n, 0.06, 0.01);
    near("bonuses about 5%", c.bonus / n, 0.05, 0.01);
    near("raises about 3%", c.raise / n, 0.03, 0.01);
    near("layoffs about 1.5%", c.layoff / n, 0.015 * 0.97, 0.007);
    checks += 8;
}
// hand-worked month: income 2,800 - needs 1,400 - fun 800 - saving 600 = 0; savings earn the monthly rate of 4% APY
{
    const sc: Scenario = { ...BASE, months: 1, startSavings: 100000 };
    const [r] = simulate(sc, [{ ...DEFAULT_PLAN, wants: 80000, save: 60000 }]);
    eq("take-home is 2,800", r.income, 280000);
    eq("cash is 0 after a planned month", r.cash, 0);
    eq("savings: 1,000 + interest + 600 deposit", r.savings, 100000 + Math.round(100000 * (Math.pow(1.04, 1 / 12) - 1)) + 60000);
    // overspend: 100 short, no savings, so it goes on the card
    const [o] = simulate({ ...BASE, months: 1 }, [{ ...DEFAULT_PLAN, wants: 150000 }]);
    eq("overspending 100 puts 100 on the card", [o.borrowed, o.card], [10000, 10000]);
    // a layoff stops pay for exactly two months
    const l = simulate({ ...BASE, months: 5, startSavings: 1000000, forced: { 1: [{ kind: "layoff", amount: 2 }] } }, [{ ...DEFAULT_PLAN, wants: 0 }]);
    eq("layoff: pay stops for two months", l.map((x) => x.income), [280000, 0, 0, 280000, 280000]);
    // insurance pays 90% of a medical bill
    const ins = simulate({ ...BASE, months: 1, startCash: 1000000, forced: { 0: [{ kind: "medical", amount: 600000 }] } }, [{ ...DEFAULT_PLAN, insured: true }, { ...DEFAULT_PLAN, insured: true }]);
    const un = simulate({ ...BASE, months: 1, startCash: 1000000, forced: { 0: [{ kind: "medical", amount: 600000 }] } }, [DEFAULT_PLAN]);
    eq("insured: the bill is 600 plus the premium", [ins[0].oneOff, ins[0].premium], [60000, 6000]);
    eq("not insured: the whole 6,000", un[0].oneOff, 600000);
    // employer match: 50% of what you put in, up to 6% of 3,500 = 210
    const mt = (invest: number) => simulate({ ...BASE, months: 1, match: { rate: 0.5, cap: 0.06 } }, [{ ...DEFAULT_PLAN, wants: 50000, invest }])[0].match;
    eq("match on 100 is 50", mt(10000), 5000);
    eq("match on 210 is 105", mt(21000), 10500);
    eq("no extra match above the cap", mt(50000), 10500);
    eq("matchAmount agrees", matchAmount(350000, 21000, 0.5, 0.06), 10500);
    // the card minimum: at least 25, or 1% plus the interest
    const [c1] = simulate({ ...BASE, months: 1, card: { balance: 400000, apr: 0.24 } }, [{ ...DEFAULT_PLAN, wants: 0 }]);
    eq("card minimum on 4,000 at 24% is 8,000 interest + 4,000 = 120.00", c1.cardPay, 12000);
    checks += 12;
}
// ---------- rent or buy ----------
{
    const a = { ...RENT_BUY, rent: 170000 };
    const rows = schedule(24000000, 0.065, 360);
    eq("first month interest on 240,000 at 6.5%", rows[0].interest, 130000);
    const y1 = rentVsBuy(a, 1);
    eq("year 1 mortgage interest is the sum of the first 12 rows", y1.interest, rows.slice(0, 12).reduce((s, r) => s + r.interest, 0));
    eq("year 1 rent: 1,700 x 12", y1.rentCost, 2040000);
    eq("year 1 home value gain: 3% of 300,000", y1.gain, 900000);
    eq("year 1 upkeep: 2% of 300,000", y1.upkeep, 600000);
    eq("year 1 selling cost: 6% of 309,000", y1.selling, 1854000);
    eq("year 1: buying costs more than renting", y1.buyWins, false);
    let breakeven = 0;
    for (let y = 1; y <= 30; y++) if (rentVsBuy(a, y).buyWins) { breakeven = y; break; }
    eq("there is a break-even between 3 and 10 years", breakeven >= 3 && breakeven <= 10, true);
    let stays = true;
    for (let y = breakeven; y <= 30; y++) if (!rentVsBuy(a, y).buyWins) stays = false;
    eq("once buying wins it keeps winning to year 30", stays, true);
    checks += 9;
}
// ---------- stock world ----------
{
    const w = stockWorld();
    eq("the stock world is seeded", JSON.stringify(stockWorld()), JSON.stringify(w));
    const sd = [1, 2, 5, 10, 20].map((n) => stdev(mixReturns(w, n)));
    eq("20 stocks swing less than 1", sd[4] < sd[0], true);
    // theory: sd of the mix ~ sqrt(0.12^2 + 0.25^2 / n); check over many seeds that the average follows it
    let sum1 = 0;
    let sum20 = 0;
    const seeds = 200;
    for (let s = 1; s <= seeds; s++) {
        const x = stockWorld(s, 20, 60);
        sum1 += stdev(mixReturns(x, 1));
        sum20 += stdev(mixReturns(x, 20));
    }
    near("one stock swings about 28% (theory sqrt(.12²+.25²))", sum1 / seeds, Math.sqrt(0.12 ** 2 + 0.25 ** 2), 0.02);
    near("20 stocks swing about 13.3% (theory sqrt(.12²+.25²/20))", sum20 / seeds, Math.sqrt(0.12 ** 2 + 0.25 ** 2 / 20), 0.02);
    checks += 4;
}
// ---------- display ----------
{
    eq("money format", money(123456789), "$1,234,567.89");
    eq("negative money", money(-5), "-$0.05");
    eq("other currency", money(100000, "£"), "£1,000.00");
    eq("rounding half away from zero", [roundC(2.5), roundC(-2.5), roundC(0.4)], [3, -3, 0]);
    eq("currencies are display symbols only", CURRENCIES.length >= 4, true);
    eq("retirement target 36,000 at 4% is 900,000", retirementTarget(3600000, 0.04), 90000000);
    checks += 6;
}

// ---------- levels ----------
let wrongRejected = 0;
const kinds: Record<string, number> = { ask: 0, pick: 0, lab: 0, life: 0 };
{
    const ids = new Set<string>();
    for (const l of LEVELS) {
        if (ids.has(l.id)) fail("duplicate id", l.id);
        ids.add(l.id);
        kinds[l.kind]++;
        if (!WORLDS.some((w) => w.id === l.world)) fail(`${l.id}: unknown world`, String(l.world));
        for (const f of ["title", "story", "goal", "hint", "learned"] as const) if (!l[f] || l[f].length < 10) fail(`${l.id}: missing ${f}`, "");
        if (/\u2014/.test(l.story + l.goal + l.hint + l.learned)) fail(`${l.id}: em-dash in the text`, "");
        const s = startVerdict(l);
        if (s.ok) fail(`${l.id}: solved at the start`, s.why);
        checks += 3;
        if (l.kind === "ask") {
            if (!checkAsk(l, l.answer).ok) fail(`${l.id}: the right answer is rejected`, "");
            if (l.steps.length < 2) fail(`${l.id}: no worked steps`, "");
            if (l.wrongs.length < 2) fail(`${l.id}: too few wrong answers`, "");
            for (const w of l.wrongs) {
                const v = checkAsk(l, w.value);
                if (v.ok) fail(`${l.id}: wrong answer ${w.value} accepted`, "");
                else if (v.why !== w.why) fail(`${l.id}: wrong answer ${w.value} has no explanation`, v.why);
                else wrongRejected++;
            }
            // typing something near but off by 1% must be rejected too (except for the loose APR level)
            if (l.tol < 1 && !checkAsk(l, l.answer * 1.01 + 0.5).ok === false) fail(`${l.id}: a clearly wrong number was accepted`, "");
            if (!checkAsk(l, NaN).why) fail(`${l.id}: NaN gives no message`, "");
            checks += 4 + l.wrongs.length;
        } else if (l.kind === "pick") {
            if (new Set(l.options).size !== 3) fail(`${l.id}: needs 3 distinct options`, "");
            if (l.correct < 0 || l.correct > 2) fail(`${l.id}: bad answer index`, "");
            if (l.whys.length !== 3 || l.whys.some((w) => w.length < 10)) fail(`${l.id}: every option needs an explanation`, "");
            l.options.forEach((_, i) => {
                const v = checkPick(l, i);
                if (v.ok !== (i === l.correct)) fail(`${l.id}: option ${i} judged wrong`, "");
                else if (!v.ok) wrongRejected++;
            });
            checks += 4;
        } else if (l.kind === "lab") {
            const v = checkLab(l, l.solution);
            if (!v.ok) fail(`${l.id}: the solution fails`, v.why);
            const inRange = (p: Record<string, number>, what: string) => {
                for (const c of l.controls) {
                    const x = p[c.key];
                    if (x === undefined) fail(`${l.id}: ${what} lacks ${c.key}`, "");
                    else if (c.options) {
                        if (!c.options.some((o) => o.value === x)) fail(`${l.id}: ${what} ${c.key}=${x} is not an option`, "");
                    } else {
                        const steps = ((x - c.min!) / c.step!);
                        if (x < c.min! || x > c.max! || Math.abs(steps - Math.round(steps)) > 1e-9) fail(`${l.id}: ${what} ${c.key}=${x} is off the slider`, "");
                    }
                }
            };
            inRange(l.start, "start");
            inRange(l.solution, "solution");
            if (l.wrongs.length < 1) fail(`${l.id}: no wrong settings`, "");
            for (const w of l.wrongs) {
                inRange(w, "a wrong setting");
                const r = checkLab(l, w);
                if (r.ok) fail(`${l.id}: wrong setting ${JSON.stringify(w)} accepted`, "");
                else if (r.why.length < 15) fail(`${l.id}: wrong setting ${JSON.stringify(w)} has no explanation`, r.why);
                else wrongRejected++;
            }
            const shown = l.show(l.solution, "$");
            if (shown.rows.length < 2 || shown.steps.length < 1) fail(`${l.id}: the readout is empty`, "");
            for (const row of shown.rows) if (/NaN|undefined|Infinity/.test(row.value)) fail(`${l.id}: bad readout "${row.value}"`, "");
            const sh0 = l.show(l.start, "$");
            for (const row of sh0.rows) if (/NaN|undefined/.test(row.value)) fail(`${l.id}: bad start readout "${row.value}"`, "");
            checks += 6 + l.wrongs.length;
        } else {
            const { history, verdict } = runLife(l, l.solution);
            if (history.length !== l.scenario.months) fail(`${l.id}: the solution does not play all months`, `${history.length}`);
            if (!verdict.ok) fail(`${l.id}: the solution fails`, verdict.why);
            identities(l.scenario, history, l.id);
            if (!l.check([]).why) fail(`${l.id}: no message for an unplayed game`, "");
            if (l.check(simulate(l.scenario, l.solution, 1)).ok) fail(`${l.id}: passes after only one month`, "");
            if (l.wrongs.length < 2) fail(`${l.id}: too few wrong plans`, "");
            for (const w of l.wrongs) {
                const r = runLife(l, w);
                if (r.verdict.ok) fail(`${l.id}: a wrong plan passes`, JSON.stringify(w[0]));
                else if (r.verdict.why.length < 20) fail(`${l.id}: a wrong plan has no explanation`, r.verdict.why);
                else wrongRejected++;
                identities(l.scenario, r.history, `${l.id} wrong`);
            }
            const uses = l.uses.length;
            if (uses < 1) fail(`${l.id}: no controls`, "");
            checks += 6 + l.wrongs.length;
        }
    }
    if (LEVELS.length < 30) fail("at least 30 levels", String(LEVELS.length));
    for (const w of WORLDS) if (LEVELS.filter((l) => l.world === w.id).length < 3) fail(`world ${w.title} has fewer than 3 levels`, "");
    if (wrongRejected < 40) fail("at least 40 wrong decisions rejected", String(wrongRejected));
}
// ---------- specific level truths (hand-worked, independent of the engine) ----------
{
    const get = (id: string) => LEVELS.find((l) => l.id === id)!;
    const ans = (id: string) => {
        const l = get(id);
        return l.kind === "ask" ? l.answer : NaN;
    };
    eq("take-home 3,500 x 0.8", ans("take-home"), 2800);
    eq("3 months of 1,900", ans("fund-size"), 5700);
    eq("APY of 24% APR", ans("apr-apy"), 26.82);
    eq("flat 75 on 3,000 at 24%: 82 months (checked with a plain loop)", ans("min-pay"), 82);
    eq("payday APR", ans("payday"), 391.07);
    eq("5,000 for 10 years at 6% monthly", ans("compound"), 9096.98);
    eq("average cost per share", ans("dca"), 7.06);
    eq("mortgage payment", ans("mortgage-pay"), 1199.1);
    eq("principal in the first payment", ans("mortgage-first"), 199.1);
    eq("4% rule of thumb", ans("retire-target"), 900000);
    const av = get("snow-vs-avalanche");
    if (av.kind === "ask") {
        const debts: Debt[] = [{ name: "Store card", balance: 80000, apr: 0.09, min: 2500 }, { name: "Credit card", balance: 600000, apr: 0.22, min: 15000 }, { name: "Personal loan", balance: 250000, apr: 0.15, min: 7000 }];
        const d = (payoffPlan(debts, 60000, "snowball").interest - payoffPlan(debts, 60000, "avalanche").interest) / 100;
        eq("interest saved by avalanche", av.answer, d);
        eq("and it is positive", d > 0, true);
    }
    // the interest rate wrongly read as a payoff
    eq("paying only the interest never ends", payoff(300000, 0.24, 6000).never, true);
    eq("paying 75 on 3,000 at 24% pays back more than 3,000", payoff(300000, 0.24, 7500).total > 300000 * 2, true);
    checks += 14;
}

console.log(`${failed ? "\n" : ""}${[...problems].map(([w, m]) => `✗ ${w}${m ? ": " + m : ""}`).join("\n")}`);
if (failed) {
    console.log(`\n${failed} problem${failed === 1 ? "" : "s"}`);
    process.exit(1);
}
console.log(`all good: ${LEVELS.length} levels in ${WORLDS.length} worlds (${kinds.ask} ask, ${kinds.pick} pick, ${kinds.lab} lab, ${kinds.life} life) are solvable and none is solved at the start, ${wrongRejected} wrong answers and plans rejected with a reason, ${simMonths} random months conserve money exactly, ${checks} checks`);
