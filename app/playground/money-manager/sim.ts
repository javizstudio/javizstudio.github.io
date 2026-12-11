// Money Manager: the month-by-month life simulation. Pure and deterministic for a given seed and plans.
// All money is in cents. Tax is one flat, made-up rate for teaching. It is not real tax advice.
import { mulberry32, normal, roundC, monthlyFromApy, type Cents } from "./finance";

export type EventKind = "car" | "medical" | "bonus" | "raise" | "layoff" | "disaster";
/** amount: cents for car, medical, bonus and disaster. For raise it is a fraction (0.1 = 10%). For layoff it is a number of months. */
export type LifeEvent = { kind: EventKind; amount: number };

export type Plan = {
    wants: Cents; // fun spending
    save: Cents; // into the savings account
    invest: Cents; // into the index fund. A negative number sells.
    extraDebt: Cents; // on top of the minimum payments
    extraTo: "card" | "loan";
    insured: boolean;
};
export const DEFAULT_PLAN: Plan = { wants: 130000, save: 0, invest: 0, extraDebt: 0, extraTo: "card", insured: false };

export type Scenario = {
    gross: Cents; // monthly pay before tax
    taxRate: number;
    needs: Cents; // rent, food, transport, bills
    premium: Cents; // monthly insurance cost if the player buys it
    startCash: Cents;
    startSavings: Cents;
    startInvest: Cents;
    card: { balance: Cents; apr: number };
    loan: { balance: Cents; apr: number; payment: Cents };
    savingsApy: number;
    match: { rate: number; cap: number }; // employer match
    months: number;
    seed: number;
    randomEvents: boolean;
    forced: Record<number, LifeEvent[]>;
    market?: number[]; // fixed monthly index fund returns (otherwise seeded)
};
export const BASE: Scenario = {
    gross: 350000,
    taxRate: 0.2,
    needs: 140000,
    premium: 6000,
    startCash: 0,
    startSavings: 0,
    startInvest: 0,
    card: { balance: 0, apr: 0.24 },
    loan: { balance: 0, apr: 0.06, payment: 0 },
    savingsApy: 0.04,
    match: { rate: 0, cap: 0 },
    months: 6,
    seed: 1,
    randomEvents: false,
    forced: {},
};

export type MonthRecord = {
    month: number;
    events: LifeEvent[];
    employed: boolean;
    income: Cents;
    bonus: Cents;
    needs: Cents;
    wants: Cents;
    premium: Cents;
    oneOff: Cents; // surprise costs after insurance
    deposit: Cents; // into savings
    buy: Cents; // into the index fund
    sold: Cents; // taken out of the index fund
    match: Cents;
    cardInterest: Cents;
    loanInterest: Cents;
    cardPay: Cents;
    loanPay: Cents;
    savingsInterest: Cents;
    investReturn: Cents;
    borrowed: Cents; // new card debt because cash ran out
    fromSavings: Cents; // pulled from savings because cash ran out
    cash: Cents;
    savings: Cents;
    invested: Cents;
    card: Cents;
    loan: Cents;
    netWorth: Cents;
};

export const MIN_CARD_PAYMENT = 2500;
export const INSURED_SHARE = 0.1; // the insured person pays 10% of a covered bill

const hashSeed = (seed: number, m: number) => (seed ^ Math.imul(m + 1, 0x9e3779b1)) >>> 0;

/** The random life events of one month. The same seed and month always give the same events. */
export function eventsFor(seed: number, m: number): LifeEvent[] {
    const r = mulberry32(hashSeed(seed, m));
    const draws = [r(), r(), r(), r(), r(), r(), r(), r()];
    const out: LifeEvent[] = [];
    if (draws[0] < 0.08) out.push({ kind: "car", amount: 100 * (400 + Math.floor(draws[1] * 800)) });
    if (draws[2] < 0.06) out.push({ kind: "medical", amount: 100 * (300 + Math.floor(draws[3] * 900)) });
    if (draws[4] < 0.05) out.push({ kind: "bonus", amount: 100 * (500 + Math.floor(draws[5] * 1000)) });
    if (draws[6] < 0.03) out.push({ kind: "raise", amount: 0.08 });
    else if (draws[7] < 0.015) out.push({ kind: "layoff", amount: 2 });
    return out;
}
/** The index fund return of one month. */
export function marketReturn(seed: number, m: number, fixed?: number[]): number {
    if (fixed) return fixed[m] ?? 0.005;
    const r = mulberry32(hashSeed(seed + 7777, m));
    return 0.006 + 0.04 * normal(r);
}

export function netWorthOf(s: { cash: Cents; savings: Cents; invested: Cents; card: Cents; loan: Cents }): Cents {
    return s.cash + s.savings + s.invested - s.card - s.loan;
}
export function startRecord(sc: Scenario): MonthRecord {
    const s = { cash: sc.startCash, savings: sc.startSavings, invested: sc.startInvest, card: sc.card.balance, loan: sc.loan.balance };
    return { month: -1, events: [], employed: true, income: 0, bonus: 0, needs: 0, wants: 0, premium: 0, oneOff: 0, deposit: 0, buy: 0, sold: 0, match: 0, cardInterest: 0, loanInterest: 0, cardPay: 0, loanPay: 0, savingsInterest: 0, investReturn: 0, borrowed: 0, fromSavings: 0, ...s, netWorth: netWorthOf(s) };
}

const clamp0 = (x: number) => Math.max(0, Math.round(x));

/** Run the plans month by month. Month m uses plans[m], or the last plan if there are fewer plans than months. */
export function simulate(sc: Scenario, plans: Plan[], upTo = sc.months): MonthRecord[] {
    let cash = sc.startCash;
    let savings = sc.startSavings;
    let invested = sc.startInvest;
    let card = sc.card.balance;
    let loan = sc.loan.balance;
    let gross = sc.gross;
    let jobLeft = 0;
    const sRate = monthlyFromApy(sc.savingsApy);
    const out: MonthRecord[] = [];
    const count = Math.min(upTo, sc.months);
    for (let m = 0; m < count; m++) {
        const plan = plans[m] ?? plans[plans.length - 1] ?? DEFAULT_PLAN;
        const events = sc.forced[m] ?? (sc.randomEvents ? eventsFor(sc.seed, m) : []);
        const insured = plan.insured && sc.premium > 0;
        let bonus = 0;
        let oneOff = 0;
        for (const e of events) {
            if (e.kind === "raise") gross = roundC(gross * (1 + e.amount));
            else if (e.kind === "layoff") jobLeft = e.amount;
            else if (e.kind === "bonus") bonus += e.amount;
            else if (e.kind === "car") oneOff += e.amount;
            else oneOff += insured ? roundC(e.amount * INSURED_SHARE) : e.amount;
        }
        const employed = jobLeft === 0;
        if (!employed) jobLeft--;
        const income = employed ? roundC(gross * (1 - sc.taxRate)) : 0;

        const cardBefore = card;
        const cardInterest = roundC((card * sc.card.apr) / 12);
        card += cardInterest;
        const loanInterest = roundC((loan * sc.loan.apr) / 12);
        loan += loanInterest;
        const investReturn = roundC(invested * marketReturn(sc.seed, m, sc.market));
        invested += investReturn;
        const savingsInterest = roundC(savings * sRate);
        savings += savingsInterest;

        const loanPay = Math.min(loan, sc.loan.payment);
        const cardMin = card > 0 ? Math.min(card, Math.max(MIN_CARD_PAYMENT, cardInterest + roundC(cardBefore * 0.01))) : 0;
        let cardPay = cardMin;
        let extra = clamp0(plan.extraDebt);
        if (plan.extraTo === "card") {
            const x = Math.min(extra, card - cardPay);
            cardPay += x;
        } else {
            const x = Math.min(extra, loan - loanPay);
            extra = x;
        }
        const loanPaid = loanPay + (plan.extraTo === "loan" ? extra : 0);

        const wants = clamp0(plan.wants);
        const premium = insured ? sc.premium : 0;
        const deposit = clamp0(plan.save);
        const buy = plan.invest > 0 ? Math.round(plan.invest) : 0;
        const sold = plan.invest < 0 ? Math.min(Math.round(-plan.invest), invested) : 0;
        const match = employed && buy > 0 ? roundC(Math.min(buy, roundC(gross * sc.match.cap)) * sc.match.rate) : 0;
        invested += buy + match - sold;
        savings += deposit;
        card -= cardPay;
        loan -= loanPaid;

        cash += income + bonus + sold - sc.needs - wants - premium - oneOff - deposit - buy - cardPay - loanPaid;
        let fromSavings = 0;
        let borrowed = 0;
        if (cash < 0) {
            fromSavings = Math.min(savings, -cash);
            savings -= fromSavings;
            cash += fromSavings;
            if (cash < 0) {
                borrowed = -cash;
                card += borrowed;
                cash = 0;
            }
        }
        const s = { cash, savings, invested, card, loan };
        out.push({ month: m, events, employed, income, bonus, needs: sc.needs, wants, premium, oneOff, deposit, buy, sold, match, cardInterest, loanInterest, cardPay, loanPay: loanPaid, savingsInterest, investReturn, borrowed, fromSavings, ...s, netWorth: netWorthOf(s) });
    }
    return out;
}

// ---------- helpers used by level checks ----------
export const sum = (h: MonthRecord[], f: (r: MonthRecord) => number): number => h.reduce((a, r) => a + f(r), 0);
export const last = (h: MonthRecord[]): MonthRecord => h[h.length - 1];
export const netIncome = (sc: Scenario): Cents => roundC(sc.gross * (1 - sc.taxRate));
/** What a month costs when nothing special happens. */
export const essentials = (sc: Scenario): Cents => sc.needs;
