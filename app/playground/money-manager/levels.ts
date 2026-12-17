// Money Manager: the worlds and levels. Every goal is a pure function, so the tests can check each one.
// Educational only, not financial advice. Tax is one flat, made-up rate. Rates and prices are examples.
import {
    RENT_BUY, apyFromApr, compound, dca, depositForGoal, doubleExact, fvAnnuity, money, payment, payoff, payoffPlan, pct, realValue, rentVsBuy, retirementTarget, roundC, rule72, rule72Error, schedule, shortLoanApr, shortLoanApy, toCents,
    type Cents, type Debt,
} from "./finance";
import { CRASH_MARKET, mixReturns, stdev, stockWorld, valuePath } from "./invest";
import { BASE, DEFAULT_PLAN, last, netIncome, simulate, sum, type MonthRecord, type Plan, type Scenario } from "./sim";

export type Verdict = { ok: boolean; why: string };
export type Unit = "$" | "%" | "yrs" | "mo" | "n" | "age";
export type Control = { key: string; label: string; min?: number; max?: number; step?: number; unit?: Unit; options?: { value: number; label: string }[] };
export type Params = Record<string, number>;
export type ChartSpec = { title: string; xLabel: string; money: boolean; series: { name: string; color: string; values: number[]; dashed?: boolean }[] };
export type LabShow = { rows: { label: string; value: string; tone?: "good" | "bad" }[]; steps: string[]; chart?: ChartSpec; table?: { head: string[]; rows: string[][] } };

type Base = { id: string; world: number; title: string; story: string; goal: string; hint: string; learned: string };
export type AskUnit = "money" | "pct" | "months" | "number";
export type AskLevel = Base & { kind: "ask"; prompt: string; unit: AskUnit; answer: number; tol: number; wrongs: { value: number; why: string }[]; steps: string[]; table?: { head: string[]; rows: string[][] } };
export type PickLevel = Base & { kind: "pick"; prompt: string; options: string[]; correct: number; whys: string[] };
export type LabLevel = Base & { kind: "lab"; controls: Control[]; start: Params; solution: Params; wrongs: Params[]; show: (p: Params, sym: string) => LabShow; check: (p: Params) => Verdict };
export type LifeUse = "save" | "invest" | "debt" | "insure";
export type LifeLevel = Base & { kind: "life"; scenario: Scenario; uses: LifeUse[]; solution: Plan[]; wrongs: Plan[][]; check: (h: MonthRecord[]) => Verdict };
export type Level = AskLevel | PickLevel | LabLevel | LifeLevel;

export type World = { id: number; icon: string; title: string; blurb: string };
export const WORLDS: World[] = [
    { id: 1, icon: "🧾", title: "Budgeting", blurb: "Take-home pay, the 50/30/20 rule of thumb and a zero-based budget." },
    { id: 2, icon: "🛟", title: "Emergency fund", blurb: "Build 3 to 6 months of expenses and survive a surprise bill." },
    { id: 3, icon: "💳", title: "Debt", blurb: "APR and APY, minimum payments, avalanche or snowball, and payday loans." },
    { id: 4, icon: "🌱", title: "Saving and compounding", blurb: "Compound interest, the rule of 72, starting early and inflation." },
    { id: 5, icon: "📈", title: "Investing basics", blurb: "Risk, diversification, fees, dollar-cost averaging and staying calm." },
    { id: 6, icon: "🏠", title: "Big decisions", blurb: "Mortgages, car loans, rent or buy, and insurance." },
    { id: 7, icon: "🎯", title: "Goals and retirement", blurb: "Targets, the 4% rule of thumb, employer match and saving for a goal." },
];

// ---------- small helpers ----------
const dollars = (c: Cents) => c / 100;
const plan = (o: Partial<Plan> = {}): Plan => ({ ...DEFAULT_PLAN, ...o });
const GREEN = "#22c55e";
const AMBER = "#f59e0b";
const BLUE = "#3b82f6";
const RED = "#ef4444";
const NET = netIncome(BASE); // 2,800.00 a month
const scn = (o: Partial<Scenario>): Scenario => ({ ...BASE, ...o });
const need = (h: MonthRecord[], months: number): Verdict | null => (h.length < months ? { ok: false, why: "Play all the months to the end first." } : null);
const verdict = (ok: boolean, good: string, bad: string): Verdict => ({ ok, why: ok ? good : bad });
const borrowedTotal = (h: MonthRecord[]) => sum(h, (r) => r.borrowed);

// ---------- ask levels: a number to work out ----------
const AVALANCHE_DEBTS: Debt[] = [
    { name: "Store card", balance: 80000, apr: 0.09, min: 2500 },
    { name: "Credit card", balance: 600000, apr: 0.22, min: 15000 },
    { name: "Personal loan", balance: 250000, apr: 0.15, min: 7000 },
];
export const DEBT_BUDGET = 60000;
export function compareMethods(): { avalanche: ReturnType<typeof payoffPlan>; snowball: ReturnType<typeof payoffPlan> } {
    return { avalanche: payoffPlan(AVALANCHE_DEBTS, DEBT_BUDGET, "avalanche"), snowball: payoffPlan(AVALANCHE_DEBTS, DEBT_BUDGET, "snowball") };
}
export { AVALANCHE_DEBTS };

const DCA_PRICES = [10, 5, 8, 10, 5, 8];
const dcaResult = dca(10000, DCA_PRICES);
const MORTGAGE = { P: 20000000, apr: 0.06, months: 360 };
const mortgagePay = payment(MORTGAGE.P, MORTGAGE.apr, MORTGAGE.months);
const mortgageRows = schedule(MORTGAGE.P, MORTGAGE.apr, MORTGAGE.months);
const cmp = compareMethods();

const ASK: AskLevel[] = [
    {
        id: "take-home", world: 1, kind: "ask", title: "Take-home pay",
        story: "Alex has a first job. The pay slip says 3,500 a month, but the bank shows less.",
        goal: "Work out what Alex keeps each month.",
        hint: "Tax comes off first. 20% of 3,500 is 3,500 x 0.20.",
        learned: "Gross pay is before tax. Take-home (net) pay is what you can really budget with. Here tax is one flat, made-up 20% for teaching. It is not real tax advice.",
        prompt: "Alex earns 3,500 a month before tax. A flat 20% goes to tax. What is the take-home pay each month?",
        unit: "money", answer: dollars(NET), tol: 0.01,
        wrongs: [
            { value: 3500, why: "That is the pay before tax. The question asks what is left after tax." },
            { value: 700, why: "700 is the tax itself. Take-home is what is left: 3,500 - 700." },
            { value: 3430, why: "That takes off 2% (70), not 20%." },
        ],
        steps: ["Tax = 3,500 x 0.20 = 700", "Take-home = 3,500 - 700 = 2,800"],
    },
    {
        id: "fund-size", world: 2, kind: "ask", title: "How big is big enough?",
        story: "Sam wants a safety cushion. A common guideline is 3 to 6 months of essential costs.",
        goal: "Find the low end of the guideline for Sam.",
        hint: "Essentials are rent, food, transport and bills, not fun spending. Multiply by 3.",
        learned: "An emergency fund covers essentials, not your whole lifestyle. Three to six months is a common guideline. Your own number depends on how steady your job is.",
        prompt: "Sam's essential costs are 1,900 a month. How much is a 3-month emergency fund?",
        unit: "money", answer: 5700, tol: 0.01,
        wrongs: [
            { value: 1900, why: "That is one month. Three months means 3 x 1,900." },
            { value: 3800, why: "That is two months of essentials." },
            { value: 11400, why: "That is six months, the top of the 3 to 6 range. The question asks for three." },
        ],
        steps: ["3 months x 1,900 = 5,700", "For 6 months: 6 x 1,900 = 11,400"],
    },
    {
        id: "apr-apy", world: 3, kind: "ask", title: "APR is not APY",
        story: "A credit card says 24% APR. Interest is added every month.",
        goal: "Find the true yearly rate once the monthly compounding is counted (APY).",
        hint: "Monthly rate = 24% / 12 = 2%. APY = (1 + 0.02)^12 - 1.",
        learned: "APR is the yearly rate before compounding. APY includes it: APY = (1 + APR/n)^n - 1. On a debt, APY is what you really pay if you carry the balance for a year.",
        prompt: "A card charges 24% APR, compounded monthly. What is the APY, in percent? (two decimals)",
        unit: "pct", answer: Math.round(apyFromApr(0.24, 12) * 10000) / 100, tol: 0.01,
        wrongs: [
            { value: 24, why: "24% is the APR. APY adds the effect of interest on interest." },
            { value: 26, why: "Close, but it is not a guess. (1.02)^12 - 1 = 0.2682, so 26.82%." },
            { value: 2, why: "2% is the monthly rate (24% / 12), not the yearly rate." },
        ],
        steps: ["Monthly rate = 0.24 / 12 = 0.02", "APY = (1 + 0.02)^12 - 1 = 0.26824", "APY = 26.82%"],
    },
    {
        id: "min-pay", world: 3, kind: "ask", title: "The slow trap",
        story: "Jo owes 3,000 on a 24% APR card and pays a flat 75 a month.",
        goal: "Find how many months it takes to be debt-free.",
        hint: "Each month interest is 2% of what is owed, then 75 comes off. Try the formula n = -ln(1 - B r / M) / ln(1 + r).",
        learned: "Small payments mostly feed interest. Jo pays back far more than 3,000. Use the loan formula to see the real time, and pay more than the minimum when you can.",
        prompt: "Jo owes 3,000 at 24% APR and pays 75 every month, nothing else. How many months until the balance is zero?",
        unit: "months", answer: payoff(300000, 0.24, 7500).months, tol: 0,
        wrongs: [
            { value: 40, why: "3,000 / 75 = 40 ignores interest. Interest of 60 in month 1 eats most of the 75." },
            { value: 24, why: "That is the APR number, not a time. Run the balance down month by month." },
            { value: 100, why: "Too long. n = -ln(1 - 3000 x 0.02 / 75) / ln(1.02) is about 81.3, so it ends in month 82." },
        ],
        steps: ["Monthly rate r = 0.24 / 12 = 0.02", "Month 1: interest = 60, so only 15 repays the debt", "n = -ln(1 - 3000 x 0.02 / 75) / ln(1.02) = 81.3, so 82 payments"],
    },
    {
        id: "snow-vs-avalanche", world: 3, kind: "ask", title: "How much does the best order save?",
        story: "Three debts, one monthly budget of 600. The order you attack them in changes the interest you pay.",
        goal: "Work out how much interest avalanche saves compared with snowball.",
        hint: "Use the comparison lab first. Interest saved = snowball interest - avalanche interest.",
        learned: "Avalanche pays the highest rate first and never pays more interest than any other order. Snowball pays the smallest balance first, which can keep you motivated. Both beat only paying minimums.",
        prompt: "Debts: store card 800 at 9%, credit card 6,000 at 22%, personal loan 2,500 at 15%. You pay 600 a month in total. How much less interest do you pay with avalanche than with snowball?",
        unit: "money", answer: dollars(cmp.snowball.interest - cmp.avalanche.interest), tol: 0.01,
        wrongs: [
            { value: 0, why: "They are not the same. The order changes where the extra money goes, so the interest differs." },
            { value: dollars(cmp.snowball.interest), why: "That is the total interest of snowball, not the difference." },
            { value: dollars(cmp.avalanche.interest), why: "That is the total interest of avalanche, not the difference." },
        ],
        steps: [`Avalanche interest: ${money(cmp.avalanche.interest)} in ${cmp.avalanche.months} months`, `Snowball interest: ${money(cmp.snowball.interest)} in ${cmp.snowball.months} months`, `Difference: ${money(cmp.snowball.interest - cmp.avalanche.interest)}`],
    },
    {
        id: "payday", world: 3, kind: "ask", title: "The payday loan",
        story: "A lender offers 400 until payday. The fee is 15 for every 100 borrowed, for 14 days. It sounds small.",
        goal: "Find the effective APR, in percent.",
        hint: "Fee for 14 days = 15%. There are 365 / 14 periods in a year.",
        learned: "A short loan with a small-looking fee has a huge yearly rate. 15% per 14 days is about 391% APR. If you roll it over, it compounds even higher. Avoid it, and look at cheaper options first.",
        prompt: "A payday loan charges 15 per 100 borrowed for 14 days. What is the effective APR, in percent? (nearest whole number is fine)",
        unit: "pct", answer: Math.round(shortLoanApr(15, 14) * 10000) / 100, tol: 2,
        wrongs: [
            { value: 15, why: "15% is the cost for 14 days only. A year has about 26 such periods." },
            { value: 180, why: "That is 15% x 12 months, but the loan lasts 14 days, so use 365 / 14 periods, about 26." },
            { value: 30, why: "That doubles the fee. Multiply 15% by the number of 14-day periods in a year (365 / 14)." },
        ],
        steps: ["Fee rate = 15 / 100 = 0.15 per 14 days", "Periods per year = 365 / 14 = 26.07", `APR = 0.15 x 26.07 = ${pct(shortLoanApr(15, 14))}`, `If you roll it over and it compounds, the APY is ${pct(shortLoanApy(15, 14), 0)}`],
    },
    {
        id: "compound", world: 4, kind: "ask", title: "Interest on interest",
        story: "Mia puts 5,000 in an account paying 6% a year, added every month. She leaves it for 10 years.",
        goal: "Use A = P(1 + r/n)^(nt) to find the balance.",
        hint: "P = 5,000, r = 0.06, n = 12, t = 10. So nt = 120 and r/n = 0.005.",
        learned: "A = P(1 + r/n)^(nt). Compounding means you earn interest on past interest. Time does most of the work.",
        prompt: "5,000 earns 6% a year, compounded monthly, for 10 years. What is the balance?",
        unit: "money", answer: dollars(compound(500000, 0.06, 12, 10)), tol: 0.01,
        wrongs: [
            { value: 8000, why: "That is simple interest: 5,000 + 5,000 x 0.06 x 10. It leaves out interest on interest." },
            { value: dollars(compound(500000, 0.06, 1, 10)), why: "That compounds once a year. The question says monthly, so n = 12." },
            { value: 5000, why: "That is the starting amount. Apply (1.005)^120." },
        ],
        steps: ["A = 5,000 x (1 + 0.06/12)^(12 x 10)", "A = 5,000 x 1.005^120 = 5,000 x 1.81940", `A = ${money(compound(500000, 0.06, 12, 10))}`],
    },
    {
        id: "dca", world: 5, kind: "ask", title: "Same money, every month",
        story: "Lee invests 100 on the first of each month. The price of one share moves around: 10, 5, 8, 10, 5, 8.",
        goal: "Find Lee's average cost per share.",
        hint: "Shares bought each month = 100 / price. Average cost = total spent / total shares.",
        learned: "Dollar-cost averaging buys more shares when the price is low and fewer when it is high. Your average cost ends up at or below the simple average price. It does not remove risk.",
        prompt: "Lee buys 100 of an investment each month at prices 10, 5, 8, 10, 5, 8. What is the average cost per share? (two decimals)",
        unit: "money", answer: Math.round(dcaResult.avgCost * 100) / 100, tol: 0.01,
        wrongs: [
            { value: Math.round(dcaResult.avgPrice * 100) / 100, why: "That is the simple average of the prices. Lee buys more shares at the low prices, which pulls the average cost lower." },
            { value: 600, why: "600 is the total spent. Divide by the number of shares bought." },
            { value: 8, why: "Not the price of one month. Total spent 600 divided by total shares 85 gives the cost per share." },
        ],
        steps: ["Shares: 10 + 20 + 12.5 + 10 + 20 + 12.5 = 85", "Spent: 6 x 100 = 600", "Average cost = 600 / 85 = 7.06", "The simple average price is (10+5+8+10+5+8) / 6 = 7.67"],
    },
    {
        id: "mortgage-pay", world: 6, kind: "ask", title: "The mortgage payment",
        story: "A home loan of 200,000 at 6% APR over 30 years, paid monthly.",
        goal: "Find the monthly payment with M = P r / (1 - (1 + r)^-n).",
        hint: "r = 0.06 / 12 = 0.005 and n = 360. (1.005)^-360 is about 0.1660.",
        learned: "The loan formula gives one fixed payment. Most of it is interest at first, and the share that repays the loan grows over time.",
        prompt: "What is the monthly payment on a 200,000 loan at 6% APR for 30 years?",
        unit: "money", answer: dollars(mortgagePay), tol: 0.01,
        wrongs: [
            { value: 1000, why: "1,000 is only the first month's interest (200,000 x 0.005). The payment must also repay some of the loan." },
            { value: Math.round((20000000 / 360)) / 100, why: "200,000 / 360 repays the loan with no interest at all." },
            { value: 1200, why: "Close, but a rounded guess. M = 200,000 x 0.005 / (1 - 1.005^-360) = 1,199.10." },
        ],
        steps: ["r = 0.06 / 12 = 0.005, n = 30 x 12 = 360", "M = 200,000 x 0.005 / (1 - 1.005^-360)", `M = ${money(mortgagePay)}`, `Over 30 years you pay ${money(mortgageRows.reduce((s, r) => s + r.payment, 0))}, so ${money(mortgageRows.reduce((s, r) => s + r.interest, 0))} is interest`],
        table: { head: ["Month", "Payment", "Interest", "Repaid", "Left"], rows: [1, 2, 3, 12, 120, 360].map((m) => { const r = mortgageRows[m - 1]; return [String(m), money(r.payment), money(r.interest), money(r.principal), money(r.balance)]; }) },
    },
    {
        id: "mortgage-first", world: 6, kind: "ask", title: "Where the first payment goes",
        story: "Same mortgage. The payment is 1,199.10 every month. In month 1 the loan still owes the full 200,000.",
        goal: "Find how much of the first payment actually repays the loan.",
        hint: "Interest first: 200,000 x 0.06 / 12. The rest of the payment repays the loan.",
        learned: "At the start, most of the payment is interest. Extra payments early on cut the balance when it is largest, which saves the most interest.",
        prompt: "How much of the first payment of 1,199.10 repays the loan itself (principal)?",
        unit: "money", answer: dollars(mortgageRows[0].principal), tol: 0.01,
        wrongs: [
            { value: 1000, why: "1,000.00 is the interest in month 1. The question asks for the part that repays the loan." },
            { value: 1199.1, why: "That is the whole payment. Most of it is interest in month 1." },
            { value: 600, why: "Not half. Interest is 200,000 x 0.005 = 1,000, so only 199.10 is left for the loan." },
        ],
        steps: ["Interest = 200,000 x 0.06 / 12 = 1,000.00", `Repaid = ${money(mortgagePay)} - 1,000.00 = ${money(mortgageRows[0].principal)}`],
    },
    {
        id: "retire-target", world: 7, kind: "ask", title: "The 4% rule of thumb",
        story: "Ren wants to spend 36,000 a year in retirement.",
        goal: "Find the savings pot that a 4% yearly withdrawal could support.",
        hint: "Pot x 0.04 = yearly spending, so pot = spending / 0.04. This is a rough rule of thumb, not advice.",
        learned: "Dividing yearly spending by the withdrawal rate gives a rough target: 4% means 25 times your yearly spending. It is a rule of thumb. Real life has markets, taxes, inflation and how long you live.",
        prompt: "Using a 4% withdrawal rate as a rule of thumb, how big a pot supports 36,000 a year?",
        unit: "money", answer: dollars(retirementTarget(3600000, 0.04)), tol: 0.01,
        wrongs: [
            { value: 1440, why: "That multiplies 36,000 by 4%. The pot is what 4% of it must equal, so divide." },
            { value: 36000, why: "That is one year of spending. The pot must be about 25 times that." },
            { value: 144000, why: "That is 36,000 x 4. Divide by 0.04, which is the same as x 25." },
        ],
        steps: ["Pot = 36,000 / 0.04", "Pot = 36,000 x 25 = 900,000", "At 3% you would need 1,200,000. At 5%, 720,000."],
    },
];

// ---------- pick levels ----------
const PICK: PickLevel[] = [
    {
        id: "good-debt", world: 3, kind: "pick", title: "Good debt, bad debt",
        story: "Debt is a tool. Some debt can raise your future income. Some only costs you.",
        goal: "Pick the debt that is most likely to be 'good debt'.",
        hint: "Ask: does it help me earn more later, and is the rate low?",
        learned: "Good debt has a low rate and builds your future income or wealth (a fair student loan, a sensible mortgage). Bad debt has a high rate and pays for things that lose value or fun that is gone.",
        prompt: "Which of these is most likely to be good debt?",
        options: ["A 29% store card for a big new TV", "A 4% loan for a course that raises your pay", "A 390% payday loan for a night out"],
        correct: 1,
        whys: ["A 29% rate on something that loses value is the classic bad debt.", "Low rate, and it can raise your income. Still check you can afford the payments.", "A very high rate for a night out. This is the most expensive kind of debt."],
    },
    {
        id: "risk-return", world: 5, kind: "pick", title: "Risk and return",
        story: "Savings accounts are steady. Shares can earn more over time, but they can fall.",
        goal: "Choose the true statement about risk and return.",
        hint: "If a high return were safe, everyone would buy it.",
        learned: "Higher expected returns usually come with more risk of loss. Returns are not guaranteed, and past performance does not tell you what will happen next.",
        prompt: "Which statement is true about investments?",
        options: ["The higher the possible return, the bigger the chance you lose money, and nothing is guaranteed", "Shares always beat savings over any single year", "Last year's winner will win again"],
        correct: 0,
        whys: ["Right. Risk and expected return go together, and there are no guarantees.", "Not over a single year. Shares can fall in any one year.", "Past performance does not promise future results."],
    },
    {
        id: "horizon", world: 5, kind: "pick", title: "Time horizon",
        story: "When you need money decides how much risk you can take with it.",
        goal: "Pick the money that could sit in shares.",
        hint: "Money you need soon cannot wait for a recovery.",
        learned: "The longer the time horizon, the more time to ride out falls. Money needed within a few years usually belongs somewhere steady. Long-term money can take more ups and downs.",
        prompt: "Which money suits growth investments best, where short-term falls are okay?",
        options: ["Next month's rent", "A house deposit you need next year", "Retirement savings you will not touch for 30 years"],
        correct: 2,
        whys: ["Rent is due now. A fall would leave you short.", "One year is too short to wait out a big fall.", "Thirty years leaves time to recover from falls. Keep it diversified."],
    },
];

// ---------- lab levels ----------
const LABS: LabLevel[] = [
    {
        id: "split-503020", world: 1, kind: "lab", title: "The 50/30/20 split",
        story: "Alex keeps 2,800 a month. A common rule of thumb splits it: 50% needs, 30% wants, 20% saving and debt repayment.",
        goal: "Set needs to 50% and wants to 30%, so savings is 20%.",
        hint: "Needs and wants must add up to 80%. Saving gets the rest.",
        learned: "50/30/20 is one popular rule of thumb, not a law. If your rent is high, you may need to shrink wants to keep saving. The point is that saving gets a share on purpose.",
        controls: [
            { key: "needs", label: "Needs (rent, food, bills)", min: 30, max: 80, step: 5, unit: "%" },
            { key: "wants", label: "Wants (fun)", min: 0, max: 50, step: 5, unit: "%" },
        ],
        start: { needs: 70, wants: 20 },
        solution: { needs: 50, wants: 30 },
        wrongs: [{ needs: 70, wants: 20 }, { needs: 50, wants: 40 }, { needs: 60, wants: 30 }, { needs: 40, wants: 30 }, { needs: 50, wants: 20 }, { needs: 80, wants: 50 }],
        show: (p, sym) => {
            const sav = 100 - p.needs - p.wants;
            const m = (x: number) => money(roundC((NET * x) / 100), sym);
            return {
                rows: [
                    { label: "Take-home pay", value: money(NET, sym) },
                    { label: `Needs ${p.needs}%`, value: m(p.needs) },
                    { label: `Wants ${p.wants}%`, value: m(p.wants) },
                    { label: `Saving ${sav}%`, value: sav < 0 ? "over 100%!" : m(sav), tone: sav === 20 ? "good" : sav < 0 ? "bad" : undefined },
                ],
                steps: ["Needs = 2,800 x 0.50 = 1,400", "Wants = 2,800 x 0.30 = 840", "Saving = 2,800 x 0.20 = 560"],
            };
        },
        check: (p) => {
            const sav = 100 - p.needs - p.wants;
            if (sav < 0) return { ok: false, why: "That adds up to more than 100%. You cannot spend more than you earn." };
            if (p.needs !== 50) return { ok: false, why: `Needs are ${p.needs}%. The rule of thumb says 50%.` };
            if (p.wants !== 30) return { ok: false, why: `Wants are ${p.wants}% so saving is only ${sav}%. The rule of thumb says 30% wants and 20% saving.` };
            return { ok: true, why: "50% needs, 30% wants and 20% saving, which is 560 a month." };
        },
    },
    {
        id: "zero-based", world: 1, kind: "lab", title: "Give every coin a job",
        story: "A zero-based budget gives every unit of income a job, so income minus planned spending is exactly zero. Alex has 2,800 and fixed bills of 200.",
        goal: "Assign all 2,800 so nothing is left over, and save at least 10% (280).",
        hint: "Raise housing, food, transport, fun and saving until 'Left to assign' shows 0. Keep the needs at or above their minimum.",
        learned: "Zero-based means income - planned spending = 0. Saving is a line in the plan, not what is left over. Track real spending against the plan each month.",
        controls: [
            { key: "housing", label: "Housing", min: 900, max: 1500, step: 50, unit: "$" },
            { key: "food", label: "Food", min: 300, max: 700, step: 50, unit: "$" },
            { key: "transport", label: "Transport", min: 150, max: 400, step: 50, unit: "$" },
            { key: "fun", label: "Fun", min: 0, max: 800, step: 50, unit: "$" },
            { key: "saving", label: "Saving", min: 0, max: 1000, step: 50, unit: "$" },
        ],
        start: { housing: 900, food: 300, transport: 150, fun: 0, saving: 0 },
        solution: { housing: 1000, food: 400, transport: 200, fun: 400, saving: 600 },
        wrongs: [
            { housing: 900, food: 300, transport: 150, fun: 0, saving: 0 },
            { housing: 1500, food: 700, transport: 400, fun: 800, saving: 1000 },
            { housing: 1200, food: 600, transport: 300, fun: 500, saving: 0 },
            { housing: 1000, food: 400, transport: 200, fun: 400, saving: 500 },
        ],
        show: (p, sym) => {
            const planned = 200 + p.housing + p.food + p.transport + p.fun + p.saving;
            const left = 2800 - planned;
            const m = (x: number) => money(toCents(x), sym);
            return {
                rows: [
                    { label: "Income", value: m(2800) },
                    { label: "Fixed bills", value: m(200) },
                    { label: "Planned in total", value: m(planned) },
                    { label: "Left to assign", value: m(left), tone: left === 0 ? "good" : "bad" },
                    { label: "Saving rate", value: pct(p.saving / 2800, 1) },
                ],
                steps: ["Income - planned spending = 0", `2,800 - ${planned.toLocaleString("en-US")} = ${left.toLocaleString("en-US")}`],
            };
        },
        check: (p) => {
            const left = 2800 - (200 + p.housing + p.food + p.transport + p.fun + p.saving);
            if (left > 0) return { ok: false, why: `${left} is still unassigned. A zero-based budget gives every coin a job.` };
            if (left < 0) return { ok: false, why: `You planned ${-left} more than you earn. That money would come from debt.` };
            if (p.saving < 280) return { ok: false, why: "The plan adds up, but saving is under 10% (280). Give saving a bigger job." };
            return { ok: true, why: "Zero left to assign and you are saving at least 10%." };
        },
    },
    {
        id: "card-24", world: 3, kind: "lab", title: "Out of debt in two years",
        story: "Kim owes 5,000 on a card at 21% APR. The monthly payment is up to Kim.",
        goal: "Find a payment that clears the card in 24 months or less.",
        hint: "M = P r / (1 - (1 + r)^-24) with r = 0.0175. It is about 257.",
        learned: "Amortisation: each payment first covers the interest, and the rest cuts the balance. A higher payment saves a lot of interest and time.",
        controls: [{ key: "pay", label: "Monthly payment", min: 25, max: 400, step: 5, unit: "$" }],
        start: { pay: 100 },
        solution: { pay: 260 },
        wrongs: [{ pay: 100 }, { pay: 150 }, { pay: 200 }, { pay: 250 }, { pay: 255 }, { pay: 90 }],
        show: (p, sym) => {
            const r = payoff(500000, 0.21, toCents(p.pay));
            const needed = payment(500000, 0.21, 24);
            return {
                rows: [
                    { label: "Time to pay off", value: r.never ? "never (payment too small)" : `${r.months} months`, tone: !r.never && r.months <= 24 ? "good" : "bad" },
                    { label: "Total interest", value: r.never ? "-" : money(r.interest, sym) },
                    { label: "Total paid", value: r.never ? "-" : money(r.total, sym) },
                    { label: "Payment for exactly 24 months", value: money(needed, sym) },
                ],
                steps: ["r = 0.21 / 12 = 0.0175", "M = 5,000 x 0.0175 / (1 - 1.0175^-24) = 256.93"],
                chart: r.never ? undefined : { title: "Card balance", xLabel: "months", money: true, series: [{ name: "balance", color: BLUE, values: r.balances.map(dollars) }] },
            };
        },
        check: (p) => {
            const r = payoff(500000, 0.21, toCents(p.pay));
            if (r.never) return { ok: false, why: "That payment does not even cover the monthly interest. The debt never ends." };
            if (r.months > 24) return { ok: false, why: `That takes ${r.months} months. You need 24 or fewer, so pay a little more.` };
            return { ok: true, why: `Paid off in ${r.months} months, with ${money(r.interest)} of interest.` };
        },
    },
    {
        id: "avalanche-snowball", world: 3, kind: "lab", title: "Avalanche or snowball?",
        story: "Three debts and 600 a month in total. Pay every minimum, then put all the rest on one debt. Which order costs less?",
        goal: "Pick the method that pays the least interest.",
        hint: "Compare the total interest of each method in the table.",
        learned: "Avalanche (highest rate first) never pays more interest than snowball (smallest balance first). Snowball gives quick wins, which helps some people stick with it. Know the cost of your choice.",
        controls: [{ key: "method", label: "Method", options: [{ value: 1, label: "Snowball: smallest balance first" }, { value: 0, label: "Avalanche: highest rate first" }] }],
        start: { method: 1 },
        solution: { method: 0 },
        wrongs: [{ method: 1 }],
        show: (p, sym) => {
            const { avalanche: a, snowball: s } = compareMethods();
            const mine = p.method === 0 ? a : s;
            return {
                rows: [
                    { label: "Your method: months", value: String(mine.months) },
                    { label: "Your method: interest", value: money(mine.interest, sym), tone: mine.interest <= Math.min(a.interest, s.interest) ? "good" : "bad" },
                    { label: "Avalanche interest", value: money(a.interest, sym) },
                    { label: "Snowball interest", value: money(s.interest, sym) },
                    { label: "Avalanche saves", value: money(s.interest - a.interest, sym) },
                ],
                steps: [`Payoff order, avalanche: ${a.order.join(", ")}`, `Payoff order, snowball: ${s.order.join(", ")}`],
                chart: { title: "Total debt left", xLabel: "months", money: true, series: [{ name: "avalanche", color: GREEN, values: a.series.map(dollars) }, { name: "snowball", color: AMBER, values: s.series.map(dollars), dashed: true }] },
                table: { head: ["Debt", "Balance", "APR", "Minimum"], rows: AVALANCHE_DEBTS.map((d) => [d.name, money(d.balance, sym), pct(d.apr, 0), money(d.min, sym)]) },
            };
        },
        check: (p) => {
            const { avalanche: a, snowball: s } = compareMethods();
            const mine = p.method === 0 ? a : s;
            const other = p.method === 0 ? s : a;
            if (mine.interest > other.interest) return { ok: false, why: `That costs ${money(mine.interest - other.interest)} more in interest. Pay the highest rate first.` };
            return { ok: true, why: `Avalanche saves ${money(s.interest - a.interest)} of interest compared with snowball.` };
        },
    },
    {
        id: "rule-72", world: 4, kind: "lab", title: "The rule of 72",
        story: "A quick way to guess how long money takes to double: 72 divided by the yearly rate in percent. The exact answer is ln 2 / ln(1 + r).",
        goal: "Find the whole-number rate (1 to 20%) where the rule of 72 is the most accurate.",
        hint: "Move the slider and watch the error row. Which rate makes it closest to zero?",
        learned: "The rule of 72 is a fast mental estimate. It is best near 8% and gets less exact at very low or very high rates. Use the exact formula when it matters.",
        controls: [{ key: "rate", label: "Yearly rate", min: 1, max: 20, step: 1, unit: "%" }],
        start: { rate: 2 },
        solution: { rate: 8 },
        wrongs: [{ rate: 2 }, { rate: 5 }, { rate: 12 }, { rate: 20 }, { rate: 1 }],
        show: (p) => ({
            rows: [
                { label: "Rule of 72", value: `${rule72(p.rate).toFixed(3)} years` },
                { label: "Exact: ln 2 / ln(1 + r)", value: `${doubleExact(p.rate).toFixed(3)} years` },
                { label: "Error", value: `${rule72Error(p.rate) >= 0 ? "+" : ""}${rule72Error(p.rate).toFixed(3)} years`, tone: Math.abs(rule72Error(p.rate)) < 0.05 ? "good" : undefined },
            ],
            steps: [`72 / ${p.rate} = ${rule72(p.rate).toFixed(3)}`, `ln 2 / ln(1 + ${p.rate / 100}) = ${doubleExact(p.rate).toFixed(3)}`],
            table: { head: ["Rate", "Rule of 72", "Exact", "Error"], rows: [1, 2, 4, 6, 8, 10, 12, 18].map((r) => [`${r}%`, rule72(r).toFixed(2), doubleExact(r).toFixed(2), rule72Error(r).toFixed(2)]) },
        }),
        check: (p) => {
            let best = 1;
            for (let r = 2; r <= 20; r++) if (Math.abs(rule72Error(r)) < Math.abs(rule72Error(best))) best = r;
            if (p.rate !== best) return { ok: false, why: `At ${p.rate}% the error is ${rule72Error(p.rate).toFixed(3)} years. Another rate is closer to the exact answer.` };
            return { ok: true, why: `At ${best}% the rule of 72 is off by only ${Math.abs(rule72Error(best)).toFixed(3)} years.` };
        },
    },
    {
        id: "early-start", world: 4, kind: "lab", title: "Start early",
        story: "Pat saves 300 a month until age 65, at 6% a year added monthly (an example rate, not a promise).",
        goal: "Choose a starting age so the pot reaches at least 500,000 at age 65.",
        hint: "F = pmt x ((1 + i)^n - 1) / i with i = 0.005. Every extra year at the start adds a lot at the end.",
        learned: "Time matters more than most people expect. Starting ten years later can cut the final pot by half or more, even if you save the same amount each month.",
        controls: [{ key: "age", label: "Start saving at age", min: 22, max: 45, step: 1, unit: "age" }],
        start: { age: 40 },
        solution: { age: 25 },
        wrongs: [{ age: 40 }, { age: 45 }, { age: 35 }, { age: 30 }, { age: 29 }],
        show: (p, sym) => {
            const n = (65 - p.age) * 12;
            const f = fvAnnuity(30000, 0.06 / 12, n);
            const path: number[] = [];
            let b = 0;
            for (let y = 0; y <= 65 - p.age; y++) {
                path.push(dollars(b));
                b = fvAnnuity(30000, 0.06 / 12, (y + 1) * 12);
            }
            return {
                rows: [
                    { label: "Months of saving", value: String(n) },
                    { label: "You put in", value: money(30000 * n, sym) },
                    { label: "Pot at 65", value: money(f, sym), tone: f >= 50000000 ? "good" : "bad" },
                    { label: "Interest earned", value: money(f - 30000 * n, sym) },
                ],
                steps: [`i = 0.06 / 12 = 0.005, n = ${n}`, `F = 300 x ((1.005)^${n} - 1) / 0.005 = ${money(f, sym)}`],
                chart: { title: "Pot by year", xLabel: "years", money: true, series: [{ name: "pot", color: GREEN, values: path }] },
            };
        },
        check: (p) => {
            const f = fvAnnuity(30000, 0.06 / 12, (65 - p.age) * 12);
            if (f < 50000000) return { ok: false, why: `Starting at ${p.age} gives ${money(f)}. That is under 500,000. Start earlier.` };
            return { ok: true, why: `Starting at ${p.age} gives ${money(f)} at 65.` };
        },
    },
    {
        id: "inflation", world: 4, kind: "lab", title: "Cash and inflation",
        story: "Prices rise about 3% a year in this example. Sofia keeps 10,000 for 20 years.",
        goal: "Choose a yearly interest rate so the money keeps its buying power (real value of at least 10,000).",
        hint: "Real value = nominal / 1.03^20. The rate must at least match inflation.",
        learned: "Cash at 0% loses buying power every year. To keep up you need a return at least equal to inflation. Higher returns usually come with some risk.",
        controls: [{ key: "rate", label: "Yearly interest rate", min: 0, max: 8, step: 0.5, unit: "%" }],
        start: { rate: 0 },
        solution: { rate: 3.5 },
        wrongs: [{ rate: 0 }, { rate: 1 }, { rate: 2 }, { rate: 2.5 }],
        show: (p, sym) => {
            const nominal = compound(1000000, p.rate / 100, 1, 20);
            const real = realValue(nominal, 0.03, 20);
            const nom: number[] = [];
            const rl: number[] = [];
            for (let y = 0; y <= 20; y++) {
                nom.push(dollars(compound(1000000, p.rate / 100, 1, y)));
                rl.push(dollars(realValue(compound(1000000, p.rate / 100, 1, y), 0.03, y)));
            }
            return {
                rows: [
                    { label: "Balance after 20 years", value: money(nominal, sym) },
                    { label: "Worth in today's money", value: money(real, sym), tone: real >= 1000000 ? "good" : "bad" },
                ],
                steps: ["Real = nominal / (1 + inflation)^years", `Real = ${money(nominal, sym)} / 1.03^20 = ${money(real, sym)}`],
                chart: { title: "Balance and buying power", xLabel: "years", money: true, series: [{ name: "balance", color: BLUE, values: nom }, { name: "in today's money", color: AMBER, values: rl }] },
            };
        },
        check: (p) => {
            const real = realValue(compound(1000000, p.rate / 100, 1, 20), 0.03, 20);
            if (real < 1000000) return { ok: false, why: `After inflation the money is worth only ${money(real)}. Its buying power shrank.` };
            return { ok: true, why: `In today's money it is still worth ${money(real)}.` };
        },
    },
    {
        id: "diversify", world: 5, kind: "lab", title: "Do not bet on one stock",
        story: "Here are 20 pretend stocks over 30 years, with seeded random returns. Mixing more of them changes how bumpy the ride is.",
        goal: "Hold enough stocks that the yearly swings are at most 60% of one stock's swings.",
        hint: "Watch 'Swing'. More stocks cancel out each stock's own surprises. The market's own ups and downs stay.",
        learned: "Diversification spreads risk, so one company's bad year hurts less. It cannot remove market-wide risk. These are made-up returns. Past performance does not predict the future.",
        controls: [{ key: "n", label: "Number of stocks held equally", min: 1, max: 20, step: 1, unit: "n" }],
        start: { n: 1 },
        solution: { n: 12 },
        wrongs: [{ n: 1 }, { n: 2 }, { n: 3 }, { n: 5 }],
        show: (p, sym) => {
            const w = stockWorld();
            const mine = mixReturns(w, p.n);
            const one = mixReturns(w, 1);
            const v = valuePath(1000000, mine);
            return {
                rows: [
                    { label: "Swing (spread of yearly returns)", value: pct(stdev(mine), 1), tone: stdev(mine) <= 0.6 * stdev(one) ? "good" : "bad" },
                    { label: "One stock, swing", value: pct(stdev(one), 1) },
                    { label: "Worst year", value: pct(Math.min(...mine), 1) },
                    { label: "10,000 after 30 years", value: money(v[v.length - 1], sym) },
                ],
                steps: ["Each year, a stock = market + its own surprise", "Averaging n stocks shrinks the own surprises by about 1 / sqrt(n)"],
                chart: { title: "10,000 over 30 years", xLabel: "years", money: true, series: [{ name: `${p.n} stock${p.n > 1 ? "s" : ""}`, color: GREEN, values: v.map(dollars) }, { name: "1 stock", color: RED, values: valuePath(1000000, one).map(dollars), dashed: true }] },
            };
        },
        check: (p) => {
            const w = stockWorld();
            const a = stdev(mixReturns(w, p.n));
            const b = stdev(mixReturns(w, 1));
            if (a > 0.6 * b) return { ok: false, why: `Swing is ${pct(a, 1)} against ${pct(b, 1)} for one stock. Hold more stocks.` };
            return { ok: true, why: `Swing fell from ${pct(b, 1)} to ${pct(a, 1)}.` };
        },
    },
    {
        id: "fees", world: 5, kind: "lab", title: "Fees add up",
        story: "Two funds earn the same 7% a year before fees. One charges 1% a year, a low-cost index fund might charge 0.1%. Over 30 years, 10,000 grows very differently.",
        goal: "Pick a yearly fee so that 10,000 grows to at least 70,000 in 30 years.",
        hint: "Net growth is 7% minus the fee. Try 0.1.",
        learned: "A 1% fee sounds tiny, but it is taken from your balance every year. Over 30 years it can cost a quarter or more of your final pot. Fees vary by fund, so always read the fee.",
        controls: [{ key: "fee", label: "Yearly fee", min: 0, max: 2, step: 0.05, unit: "%" }],
        start: { fee: 1 },
        solution: { fee: 0.1 },
        wrongs: [{ fee: 1 }, { fee: 0.5 }, { fee: 0.75 }, { fee: 2 }],
        show: (p, sym) => {
            const at = (fee: number, y: number) => roundC(1000000 * Math.pow(1.07 - fee, y));
            const mine = Array.from({ length: 31 }, (_, y) => dollars(at(p.fee / 100, y)));
            const lo = Array.from({ length: 31 }, (_, y) => dollars(at(0.001, y)));
            const hi = Array.from({ length: 31 }, (_, y) => dollars(at(0.01, y)));
            const f = at(p.fee / 100, 30);
            return {
                rows: [
                    { label: `After 30 years at ${p.fee.toFixed(2)}%`, value: money(f, sym), tone: f >= 7000000 ? "good" : "bad" },
                    { label: "At a 0.10% fee", value: money(at(0.001, 30), sym) },
                    { label: "At a 1.00% fee", value: money(at(0.01, 30), sym) },
                    { label: "Cost of the 1% fee", value: money(at(0.001, 30) - at(0.01, 30), sym) },
                ],
                steps: ["Final = 10,000 x (1 + 0.07 - fee)^30", "1.06^30 = 5.7435, so 1% fee gives 57,434.91", "1.069^30 = 7.4017, so 0.1% fee gives 74,016.95"],
                chart: { title: "10,000 over 30 years", xLabel: "years", money: true, series: [{ name: `${p.fee.toFixed(2)}% fee`, color: BLUE, values: mine }, { name: "0.10%", color: GREEN, values: lo, dashed: true }, { name: "1.00%", color: RED, values: hi, dashed: true }] },
            };
        },
        check: (p) => {
            const f = roundC(1000000 * Math.pow(1.07 - p.fee / 100, 30));
            if (f < 7000000) return { ok: false, why: `With a ${p.fee.toFixed(2)}% fee you reach ${money(f)}. The fee takes too big a bite. Aim for a lower one.` };
            return { ok: true, why: `A ${p.fee.toFixed(2)}% fee still gives ${money(f)}.` };
        },
    },
    {
        id: "car-loan", world: 6, kind: "lab", title: "The car loan",
        story: "A car costs 20,000. The loan is at 7% APR. A bigger down payment and a shorter term cost less interest, but the monthly payment rises.",
        goal: "Keep the payment at 450 or less and total interest at 1,500 or less.",
        hint: "Down payment lowers the loan. A shorter term lowers interest but raises the payment.",
        learned: "A long loan makes the payment look small but costs much more interest. Saving a bigger down payment, or buying a cheaper car, is often the real fix.",
        controls: [
            { key: "down", label: "Down payment", min: 0, max: 10000, step: 500, unit: "$" },
            { key: "term", label: "Loan term", min: 24, max: 84, step: 12, unit: "mo" },
        ],
        start: { down: 0, term: 84 },
        solution: { down: 8000, term: 36 },
        wrongs: [{ down: 0, term: 84 }, { down: 0, term: 48 }, { down: 5000, term: 60 }, { down: 2000, term: 36 }, { down: 10000, term: 84 }, { down: 4000, term: 24 }],
        show: (p, sym) => {
            const loan = toCents(20000 - p.down);
            const pay = payment(loan, 0.07, p.term);
            const rows = schedule(loan, 0.07, p.term);
            const interest = rows.reduce((s, r) => s + r.interest, 0);
            return {
                rows: [
                    { label: "Loan", value: money(loan, sym) },
                    { label: "Monthly payment", value: money(pay, sym), tone: pay <= 45000 ? "good" : "bad" },
                    { label: "Total interest", value: money(interest, sym), tone: interest <= 150000 ? "good" : "bad" },
                    { label: "Total cost of the car", value: money(toCents(p.down) + loan + interest, sym) },
                ],
                steps: ["M = P r / (1 - (1 + r)^-n), r = 0.07 / 12", `M = ${money(pay, sym)}, paid ${p.term} times`],
                chart: { title: "Loan balance", xLabel: "months", money: true, series: [{ name: "balance", color: BLUE, values: [dollars(loan), ...rows.map((r) => dollars(r.balance))] }] },
            };
        },
        check: (p) => {
            const loan = toCents(20000 - p.down);
            const pay = payment(loan, 0.07, p.term);
            const interest = schedule(loan, 0.07, p.term).reduce((s, r) => s + r.interest, 0);
            if (pay > 45000) return { ok: false, why: `The payment is ${money(pay)}, over 450. Lower the loan or stretch the term.` };
            if (interest > 150000) return { ok: false, why: `Interest is ${money(interest)}, over 1,500. Pay more up front or shorten the term.` };
            return { ok: true, why: `Payment ${money(pay)} and interest ${money(interest)}.` };
        },
    },
    {
        id: "rent-buy", world: 6, kind: "lab", title: "Rent or buy?",
        story: "A simplified comparison. Home 300,000, 20% down, 6.5% mortgage for 30 years, upkeep and tax 2% a year, price growth 3%, selling cost 6%. Rent is 1,700 a month, rising 3%. A down payment could earn 5% if you rent.",
        goal: "Find a stay length (years) where buying costs less than renting.",
        hint: "Buying has big one-off costs, so it needs time to pay off. Move the slider up.",
        learned: "Buying often needs several years to beat renting because of selling costs and interest. The answer changes with prices, rates and how long you stay. These are example numbers only.",
        controls: [{ key: "years", label: "How long you stay", min: 1, max: 30, step: 1, unit: "yrs" }],
        start: { years: 2 },
        solution: { years: 10 },
        wrongs: [{ years: 1 }, { years: 2 }, { years: 3 }],
        show: (p, sym) => {
            const a = { ...RENT_BUY, rent: 170000 };
            const r = rentVsBuy(a, p.years);
            const b: number[] = [];
            const t: number[] = [];
            for (let y = 1; y <= 30; y++) {
                const x = rentVsBuy(a, y);
                b.push(dollars(x.buyCost));
                t.push(dollars(x.rentCost));
            }
            return {
                rows: [
                    { label: "Mortgage interest", value: money(r.interest, sym) },
                    { label: "Upkeep and tax", value: money(r.upkeep, sym) },
                    { label: "Selling costs", value: money(r.selling, sym) },
                    { label: "Down payment earnings given up", value: money(r.lost, sym) },
                    { label: "Home value gain", value: `-${money(r.gain, sym)}` },
                    { label: "Cost of buying", value: money(r.buyCost, sym), tone: r.buyWins ? "good" : "bad" },
                    { label: "Cost of renting", value: money(r.rentCost, sym) },
                ],
                steps: ["Buying cost = interest + upkeep + selling + lost earnings - home value gain", "Renting cost = all the rent paid", "Repaying the loan is not a cost, you own that part"],
                chart: { title: "Money gone, by years stayed", xLabel: "years", money: true, series: [{ name: "buy", color: GREEN, values: b }, { name: "rent", color: AMBER, values: t }] },
            };
        },
        check: (p) => {
            const r = rentVsBuy({ ...RENT_BUY, rent: 170000 }, p.years);
            if (!r.buyWins) return { ok: false, why: `After ${p.years} years buying still costs ${money(r.buyCost - r.rentCost)} more than renting. The one-off costs have not paid off yet.` };
            return { ok: true, why: `After ${p.years} years buying costs ${money(r.rentCost - r.buyCost)} less than renting (with these example numbers).` };
        },
    },
    {
        id: "match-free", world: 7, kind: "lab", title: "Free money",
        story: "Dev earns 60,000 a year. The employer matches 100% of what Dev puts into a retirement plan, up to 4% of pay. (Not every employer offers this.)",
        goal: "Put in enough to get the full match.",
        hint: "The match stops at 4% of pay. Putting in less leaves free money behind.",
        learned: "An employer match is part of your pay that you only get if you contribute. If your employer offers one, it is usually worth capturing before other savings goals. Check your own plan's rules.",
        controls: [{ key: "pct", label: "Dev puts in (% of pay)", min: 0, max: 10, step: 1, unit: "%" }],
        start: { pct: 1 },
        solution: { pct: 4 },
        wrongs: [{ pct: 0 }, { pct: 1 }, { pct: 2 }, { pct: 3 }],
        show: (p, sym) => {
            const yourYear = (6000000 * p.pct) / 100;
            const free = (6000000 * Math.min(p.pct, 4)) / 100;
            const missed = (6000000 * 4) / 100 - free;
            return {
                rows: [
                    { label: "Dev puts in per year", value: money(yourYear, sym) },
                    { label: "Employer adds", value: money(free, sym), tone: missed === 0 ? "good" : "bad" },
                    { label: "Free money left behind", value: money(missed, sym) },
                    { label: "Total going in", value: money(yourYear + free, sym) },
                ],
                steps: ["Match = 100% x min(your %, 4%) x 60,000", "At 4%: you put in 2,400 and the employer adds 2,400"],
            };
        },
        check: (p) => (p.pct >= 4 ? { ok: true, why: "You get the full match: 2,400 of free money a year." } : { ok: false, why: `At ${p.pct}% you leave ${money((6000000 * (4 - p.pct)) / 100)} a year of match unclaimed. Put in at least 4%.` }),
    },
    {
        id: "goal-deposit", world: 7, kind: "lab", title: "Save for a goal",
        story: "Ana wants 20,000 for a house deposit in 3 years. Her savings pay 4% a year, added each month.",
        goal: "Choose a monthly deposit that reaches 20,000 in 36 months.",
        hint: "pmt = F i / ((1 + i)^n - 1), with i = 0.04 / 12 and n = 36. Round up to the next 10.",
        learned: "Work backwards from a goal: how much, by when, at what rate. The deposit formula tells you the monthly amount. Interest helps a little over 3 years, so most of the goal is your own deposits.",
        controls: [{ key: "pmt", label: "Monthly deposit", min: 100, max: 1000, step: 10, unit: "$" }],
        start: { pmt: 300 },
        solution: { pmt: 530 },
        wrongs: [{ pmt: 300 }, { pmt: 500 }, { pmt: 520 }, { pmt: 400 }],
        show: (p, sym) => {
            const i = 0.04 / 12;
            const f = fvAnnuity(toCents(p.pmt), i, 36);
            const need = depositForGoal(2000000, i, 36);
            const path = Array.from({ length: 37 }, (_, m) => dollars(fvAnnuity(toCents(p.pmt), i, m)));
            return {
                rows: [
                    { label: "After 36 months", value: money(f, sym), tone: f >= 2000000 ? "good" : "bad" },
                    { label: "You put in", value: money(toCents(p.pmt) * 36, sym) },
                    { label: "Interest earned", value: money(f - toCents(p.pmt) * 36, sym) },
                    { label: "Smallest deposit that works", value: money(need, sym) },
                ],
                steps: ["i = 0.04 / 12, n = 36", `pmt = 20,000 x i / ((1 + i)^36 - 1) = ${money(need, sym)}`],
                chart: { title: "Savings toward the goal", xLabel: "months", money: true, series: [{ name: "savings", color: GREEN, values: path }, { name: "goal", color: AMBER, values: path.map(() => 20000), dashed: true }] },
            };
        },
        check: (p) => {
            const f = fvAnnuity(toCents(p.pmt), 0.04 / 12, 36);
            if (f < 2000000) return { ok: false, why: `You would have ${money(f)}, which is ${money(2000000 - f)} short of 20,000.` };
            return { ok: true, why: `You would have ${money(f)}.` };
        },
    },
];

// ---------- life levels ----------
export const CRASH_SCENARIO: Scenario = scn({ months: 24, startInvest: 1000000, market: CRASH_MARKET });
export const CRASH_GOAL = 1400000;

const LIFE: LifeLevel[] = [
    {
        id: "track-month", world: 1, kind: "life", title: "Track the month",
        story: "Alex lives for 3 months. Each month you set the wants and saving, then watch where the money goes.",
        goal: "Every month: wants at most 30% of take-home (840) and saving at least 20% (560).",
        hint: "Set 'Fun' to 840 and 'Saving' to 560, then play the 3 months.",
        learned: "A plan only works if you check it. The dashboard shows each month's cash flow, so you can see if wants or saving drifted.",
        scenario: scn({ months: 3 }), uses: ["save"],
        solution: [plan({ wants: 84000, save: 56000 })],
        wrongs: [[plan({ wants: 84000, save: 0 })], [plan({ wants: 130000, save: 56000 })], [plan({ wants: 100000, save: 56000 })], [plan({ wants: 60000, save: 40000 })]],
        check: (h) => {
            const n = need(h, 3);
            if (n) return n;
            for (const r of h) {
                if (r.wants > 84000) return { ok: false, why: `Month ${r.month + 1}: wants were ${money(r.wants)}, over 30% of take-home (840).` };
                if (r.deposit < 56000) return { ok: false, why: `Month ${r.month + 1}: saving was ${money(r.deposit)}, under 20% (560).` };
            }
            return { ok: true, why: "Every month stayed within 30% wants and at least 20% saving." };
        },
    },
    {
        id: "build-fund", world: 2, kind: "life", title: "Build the cushion",
        story: "Sam has nothing saved. Essentials cost 1,400 a month. There are 12 months to build a 3-month fund.",
        goal: "Have at least 4,200 in savings after 12 months (3 months of essentials).",
        hint: "Take-home is 2,800 and needs are 1,400. Free money is 1,400. Split it between fun and saving.",
        learned: "Pay yourself first: set the saving amount before the fun money. Even 350 a month builds a real cushion in a year.",
        scenario: scn({ months: 12 }), uses: ["save"],
        solution: [plan({ wants: 80000, save: 60000 })],
        wrongs: [[plan()], [plan({ wants: 120000, save: 20000 })], [plan({ wants: 110000, save: 30000 })], [plan({ wants: 100000, save: 32000 })], [plan({ wants: 130000, save: 140000 })]],
        check: (h) => {
            const n = need(h, 12);
            if (n) return n;
            const s = last(h).savings;
            return verdict(s >= 420000, `Savings reached ${money(s)}, enough for 3 months of essentials.`, `Savings ended at ${money(s)}. The target is 4,200.00. Save more each month.`);
        },
    },
    {
        id: "surprise-bill", world: 2, kind: "life", title: "The surprise bill",
        story: "In month 3 the car needs a 900 repair. Sam has no savings yet.",
        goal: "Pay the repair without borrowing anything on the card.",
        hint: "Save from month 1. Three months of saving is enough for a 900 bill.",
        learned: "Without a fund, a surprise goes on a card at about 24% APR. Even a small fund keeps one bad day from becoming long debt.",
        scenario: scn({ months: 6, forced: { 2: [{ kind: "car", amount: 90000 }] } }), uses: ["save"],
        solution: [plan({ wants: 80000, save: 60000 })],
        wrongs: [[plan()], [plan({ wants: 120000, save: 10000 })], [plan({ wants: 130000, save: 10000 })]],
        check: (h) => {
            const n = need(h, 6);
            if (n) return n;
            const b = borrowedTotal(h);
            return verdict(b === 0 && last(h).card === 0, "The repair was paid from savings. No debt.", `You had to borrow ${money(b)} on the card. Save earlier so the fund is ready.`);
        },
    },
    {
        id: "layoff", world: 2, kind: "life", title: "Two months without pay",
        story: "Sam has 3,000 saved. In month 2 the job ends. No pay for months 2 and 3.",
        goal: "Get through without borrowing. Cut the fun spending while there is no pay.",
        hint: "Set fun to 0 in months 2 and 3, and turn it back up after. Use 'Next month' one at a time.",
        learned: "A fund buys time. You also have levers: cut wants fast when income stops. Essentials still need paying.",
        scenario: scn({ months: 8, startSavings: 300000, forced: { 1: [{ kind: "layoff", amount: 2 }] } }), uses: ["save"],
        solution: [plan({ wants: 80000 }), plan({ wants: 0 }), plan({ wants: 0 }), plan({ wants: 80000 })],
        wrongs: [[plan()], [plan({ wants: 100000 })], [plan({ wants: 130000 }), plan({ wants: 130000 }), plan({ wants: 130000 })]],
        check: (h) => {
            const n = need(h, 8);
            if (n) return n;
            const b = borrowedTotal(h);
            return verdict(b === 0 && last(h).card === 0, "You got through the gap on savings alone.", `You ran out and borrowed ${money(b)}. Cut the fun spending during the months with no pay.`);
        },
    },
    {
        id: "pay-down-card", world: 3, kind: "life", title: "Crush the card",
        story: "Kim owes 4,000 on a 24% APR card. The minimum payment barely moves it.",
        goal: "Clear the card within 8 months, without new borrowing.",
        hint: "Cut fun to 600 and send 650 as 'Extra on debt'. The minimum payment comes on top.",
        learned: "Paying more than the minimum stops interest from piling up. The 24% rate beats almost any saving rate, so paying the card down first is a good deal.",
        scenario: scn({ months: 8, card: { balance: 400000, apr: 0.24 } }), uses: ["debt"],
        solution: [plan({ wants: 60000, extraDebt: 65000 })],
        wrongs: [[plan()], [plan({ wants: 100000, extraDebt: 30000 })], [plan({ wants: 130000, extraDebt: 20000 })], [plan({ wants: 110000, extraDebt: 30000 })]],
        check: (h) => {
            const n = need(h, 8);
            if (n) return n;
            const c = last(h).card;
            if (borrowedTotal(h) > 0) return { ok: false, why: "You spent more than you earn and put it on the card. Cut the fun spending." };
            return verdict(c === 0, `Debt-free, paid ${money(sum(h, (r) => r.cardInterest))} in interest.`, `${money(c)} is still owed. Pay more than the minimum.`);
        },
    },
    {
        id: "dont-panic", world: 5, kind: "life", title: "Do not panic",
        story: "Riley holds 10,000 in an index fund (made-up returns). In months 3 to 5 the market falls 35%. Then it slowly recovers.",
        goal: "Keep investing 300 a month through the fall and never sell. Reach 14,000 or more in 24 months.",
        hint: "Set 'Invest' to 300 and fun to 1,000. Do not sell.",
        learned: "Selling after a fall turns a paper loss into a real one. A steady plan buys more shares when prices are low. This is a made-up scenario, and real markets can stay down for years. Diversify and match risk to your time horizon.",
        scenario: CRASH_SCENARIO, uses: ["invest"],
        solution: [plan({ wants: 100000, invest: 30000 })],
        wrongs: [[plan()], [plan({ wants: 100000, invest: 30000 }), plan({ wants: 100000, invest: 30000 }), plan({ wants: 100000, invest: 30000 }), plan({ wants: 100000, invest: 30000 }), plan({ wants: 100000, invest: -100000000 }), plan()], [plan({ wants: 100000, invest: 30000 }), plan({ wants: 100000, invest: 30000 }), plan({ wants: 100000, invest: 30000 }), plan({ wants: 100000, invest: -500000 }), plan({ wants: 100000, invest: 0 })], [plan({ wants: 130000, invest: 10000 })]],
        check: (h) => {
            const n = need(h, 24);
            if (n) return n;
            const sold = sum(h, (r) => r.sold);
            if (sold > 0) return { ok: false, why: `You sold ${money(sold)} during the fall. That locks in the loss, and you missed the recovery.` };
            const v = last(h).invested;
            return verdict(v >= CRASH_GOAL, `The fund is worth ${money(v)}. Steady buying through the fall paid off in this scenario.`, `The fund is worth ${money(v)}, under 14,000. Keep adding 300 a month through the fall.`);
        },
    },
    {
        id: "insurance", world: 6, kind: "life", title: "Protect against the big one",
        story: "Taylor has 1,500 saved. In month 4 a medical bill of 6,000 arrives. Insurance costs 60 a month and pays 90% of this kind of bill.",
        goal: "Get through the bill without borrowing.",
        hint: "Turn on 'Insurance' from the first month. The premium is small next to a big loss.",
        learned: "Insurance moves a rare, huge loss to someone else for a small regular fee. It fits big losses you could not afford. For small, likely costs, saving usually beats insuring.",
        scenario: scn({ months: 6, startSavings: 150000, forced: { 3: [{ kind: "medical", amount: 600000 }] } }), uses: ["save", "insure"],
        solution: [plan({ wants: 100000, insured: true })],
        wrongs: [[plan()], [plan({ wants: 50000 })], [plan({ wants: 80000, save: 30000 })]],
        check: (h) => {
            const n = need(h, 6);
            if (n) return n;
            const b = borrowedTotal(h);
            return verdict(b === 0 && last(h).card === 0, "Insurance paid most of the bill and savings covered the rest.", `The bill forced you to borrow ${money(b)}. Saving alone was not enough for a loss this big.`);
        },
    },
    {
        id: "match-life", world: 7, kind: "life", title: "Take the match",
        story: "Jules's employer adds 50 cents for every 1 that goes into the fund, up to 6% of gross pay (210 a month).",
        goal: "Collect the full match all 12 months.",
        hint: "Set 'Invest' to 210 every month.",
        learned: "A 50% match is an instant 50% return on that money. Contributing the full capped amount collects all of it.",
        scenario: scn({ months: 12, match: { rate: 0.5, cap: 0.06 } }), uses: ["invest"],
        solution: [plan({ wants: 100000, invest: 21000 })],
        wrongs: [[plan()], [plan({ wants: 100000, invest: 10000 })], [plan({ wants: 100000, invest: 15000 })], [plan({ wants: 100000, invest: 20000 })]],
        check: (h) => {
            const n = need(h, 12);
            if (n) return n;
            const m = sum(h, (r) => r.match);
            return verdict(m === 126000, `You collected ${money(m)} of free match.`, `You collected ${money(m)} of 1,260.00 possible. Put in the full 210 each month.`);
        },
    },
];

export const LEVELS: Level[] = ((): Level[] => {
    const by = new Map<string, Level>();
    for (const l of [...ASK, ...PICK, ...LABS, ...LIFE]) by.set(l.id, l);
    const order = [
        "take-home", "split-503020", "zero-based", "track-month",
        "fund-size", "build-fund", "surprise-bill", "layoff",
        "apr-apy", "min-pay", "card-24", "avalanche-snowball", "snow-vs-avalanche", "payday", "good-debt", "pay-down-card",
        "compound", "rule-72", "early-start", "inflation",
        "risk-return", "diversify", "fees", "dca", "dont-panic", "horizon",
        "mortgage-pay", "mortgage-first", "car-loan", "rent-buy", "insurance",
        "retire-target", "match-free", "match-life", "goal-deposit",
    ];
    return order.map((id) => {
        const l = by.get(id);
        if (!l) throw new Error(`missing level ${id}`);
        return l;
    });
})();

// ---------- answering ----------
export function checkAsk(l: AskLevel, typed: number): Verdict {
    if (!Number.isFinite(typed)) return { ok: false, why: "Type a number." };
    if (Math.abs(typed - l.answer) <= l.tol + 1e-9) return { ok: true, why: "Correct." };
    const w = l.wrongs.find((x) => Math.abs(typed - x.value) <= Math.max(l.tol, 0.005) + 1e-9);
    return { ok: false, why: w ? w.why : "Not quite. Open the steps, or try the formula again." };
}
export function checkPick(l: PickLevel, choice: number): Verdict {
    return { ok: choice === l.correct, why: l.whys[choice] ?? "Pick one of the options." };
}
export function checkLab(l: LabLevel, p: Params): Verdict {
    return l.check(p);
}
export function runLife(l: LifeLevel, plans: Plan[]): { history: MonthRecord[]; verdict: Verdict } {
    const history = simulate(l.scenario, plans);
    return { history, verdict: l.check(history) };
}
/** The state a new player starts in: the answer box is empty, the sliders sit at `start`, the default plan is used. */
export function startVerdict(l: Level): Verdict {
    if (l.kind === "lab") return l.check(l.start);
    if (l.kind === "life") return runLife(l, [DEFAULT_PLAN]).verdict;
    if (l.kind === "ask") return checkAsk(l, 0);
    return { ok: false, why: "Nothing chosen yet." };
}

export const SAVINGS_NOTE = "Educational only. This is not financial advice. Tax, rates and prices are simple examples.";
