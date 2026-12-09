// Economy Sim levels. Every level has sliders (or a choice), a goal that a pure function checks (see engine.ts),
// a known solution, wrong answers that must be rejected, and a three-option quiz.
import { type BasketItem, type CbScenario, type Costs, type Country, type Extern, type Market, type Monopoly, taylorPath } from "./models";

export type Control =
    | { key: string; label: string; min: number; max: number; step: number; unit?: string; prefix?: string }
    | { key: string; label: string; options: string[] };
export type Controls = Record<string, number>;
export type Quiz = { q: string; options: [string, string, string]; answer: 0 | 1 | 2 };

export type Spec =
    | { kind: "stand"; a: number; b: number; cost: number; target: number }
    | { kind: "market"; buyers: number[]; sellers: number[] }
    | { kind: "linear"; mode: "eq" | "shift" | "surplus" | "ceiling" | "floor"; m: Market; need: number }
    | { kind: "elastic"; m: Market; need: number }
    | { kind: "calc"; answer: number; tol: number; table: { head: string[]; rows: string[][] }; points?: { p: number; q: number; label: string }[]; m?: Market; bars?: { label: string; value: number; color: string }[]; unit?: string }
    | { kind: "cost"; mode: "atc" | "break" | "perfect" | "scale"; c: Costs; price: number; qMax: number }
    | { kind: "monopoly"; m: Monopoly }
    | { kind: "bank"; deposit: number; target: number; tol: number }
    | { kind: "invest"; returns: number[]; size: number; want: number }
    | { kind: "cycle"; growth: number[] }
    | { kind: "cb"; s: CbScenario }
    | { kind: "fiscal"; mpc: number; gap: number; tol: number }
    | { kind: "ppf"; R: number; needGuns: number; needButter: number }
    | { kind: "trade"; a: Country; b: Country; needWheat: number; needCloth: number }
    | { kind: "tariff"; m: Market; world: number; needSupply: number; maxDwl: number }
    | { kind: "fx"; usd: number; eur: number }
    | { kind: "extern"; x: Extern }
    | { kind: "lighthouse"; benefits: number[]; cost: number }
    | { kind: "choice"; options: string[]; correct: number; table?: { head: string[]; rows: string[][] } };

export type Level = {
    id: string;
    world: number;
    title: string;
    story: string;
    formulas: string[];
    goal: string;
    hint: string;
    learned: string;
    controls: Control[];
    start: Controls;
    solution: Controls;
    wrong: Controls[];
    quiz: Quiz;
    spec: Spec;
};

export const WORLDS = [
    { id: 1, title: "Supply and demand", icon: "🍋", blurb: "Prices, markets, surplus, elasticity." },
    { id: 2, title: "Costs and competition", icon: "🏭", blurb: "Costs, break-even, monopoly." },
    { id: 3, title: "Money and banks", icon: "🏦", blurb: "What money is, bank deposits, interest." },
    { id: 4, title: "The big picture", icon: "📊", blurb: "GDP, inflation, jobs, cycles." },
    { id: 5, title: "Policy", icon: "🎛️", blurb: "Run a central bank. Spend and tax." },
    { id: 6, title: "Trade", icon: "🚢", blurb: "Comparative advantage, tariffs, exchange rates." },
    { id: 7, title: "Choices and public goods", icon: "🧠", blurb: "Externalities, free riders, sunk costs." },
] as const;

const slide = (key: string, label: string, min: number, max: number, step: number, unit?: string, prefix?: string): Control => ({ key, label, min, max, step, unit, prefix });
const pick = (key: string, label: string, options: string[]): Control => ({ key, label, options });

// ---------- shared data ----------
export const LEMON: Market = { da: 100, db: 20, sc: 0, sd: 1 }; // Qd = 100 - 20P (cups); supply is not used in the stand
export const CITY: Market = { da: 100, db: 10, sc: -20, sd: 10 }; // equilibrium P = 6, Q = 40
export const SHOP: Market = { da: 120, db: 20, sc: 0, sd: 1 }; // Qd = 120 - 20P
export const BAKERY: Costs = { F: 100, v: 2, d: 0.05 };
export const SHED: Costs = { F: 120, v: 4, d: 0 };
export const FACTORY: Costs = { F: 600, v: 3, d: 0 };
export const BASKET: BasketItem[] = [
    { name: "Bread (loaves)", qty: 20, before: 2, after: 2.2 },
    { name: "Fuel (litres)", qty: 10, before: 3, after: 3.5 },
    { name: "Phone plan (months)", qty: 1, before: 30, after: 30 },
];
export const GROWTH = [2.1, 1.8, 0.9, -0.6, -1.9, -2.4, -0.8, 0.7, 1.6, 2.4, 2.9, 2.2];

export const CB_SCENARIOS: CbScenario[] = [
    { name: "Overheating", pi0: 4.5, y0: 1.5, i0: 2, quarters: 12, demandShocks: [], priceShocks: [] },
    { name: "Slump", pi0: 1, y0: -3, i0: 4, quarters: 12, demandShocks: [], priceShocks: [] },
    { name: "Oil price shock", pi0: 2, y0: 0, i0: 1, quarters: 12, demandShocks: [], priceShocks: [0, 0, 2, 1] },
];
const rateControls = (s: CbScenario) => Array.from({ length: s.quarters }, (_, t) => slide(`r${t}`, `Quarter ${t + 1} rate`, 0, 10, 0.5, "%"));
const rateStart = (s: CbScenario): Controls => Object.fromEntries(Array.from({ length: s.quarters }, (_, t) => [`r${t}`, s.i0]));
const rateSolution = (s: CbScenario): Controls => Object.fromEntries(taylorPath(s).map((r, t) => [`r${t}`, r]));
const flat = (s: CbScenario, v: number): Controls => Object.fromEntries(Array.from({ length: s.quarters }, (_, t) => [`r${t}`, v]));
const cbLevel = (n: number, s: CbScenario, story: string): Level => ({
    id: `central-bank-${n}`,
    world: 5,
    title: `Central bank: ${s.name.toLowerCase()}`,
    story,
    formulas: ["Output gap:  y(t+1) = 0.7 y(t) − 0.25 (i − π − 2) [two quarters late] + shock", "Inflation:  π(t+1) = 0.6 π(t) + 0.4 × 2 + 0.2 y(t) + shock", "Unemployment:  u = 5 − 0.5 y   (teaching model, made-up numbers)"],
    goal: "Set the policy rate for 12 quarters. In the last 4 quarters, inflation must stay within 0.5 points of 2% and unemployment at 5.6% or less.",
    hint: "The rate that neither pushes nor drags the economy is about the inflation rate plus 2. Move toward it, and lean harder when inflation is above 2% or output is above normal. Remember the lag.",
    learned: "Rate changes work with a delay of several quarters, so a central bank has to act on where the economy is heading. A rule of thumb (the Taylor rule) is: rate = 2 + inflation + 0.5 × (inflation − 2) + 0.5 × output gap.",
    controls: rateControls(s),
    start: rateStart(s),
    solution: rateSolution(s),
    wrong: [flat(s, s.i0), flat(s, 0), flat(s, 10), flat(s, 8)],
    quiz:
        n === 1
            ? { q: "Inflation is above 2%. What does a central bank usually do?", options: ["Raise the policy rate", "Lower the policy rate", "Leave it at zero"], answer: 0 }
            : n === 2
              ? { q: "Output is far below normal and inflation is low. What fits best?", options: ["Raise the rate to calm things down", "Cut the rate to encourage spending", "Print posters about saving"], answer: 1 }
              : { q: "A price shock lifts inflation but output stays normal. Why is it tricky?", options: ["Raising rates can cost jobs to fight a one-off price jump", "Rates have no effect at all", "Inflation can only fall if wages fall"], answer: 0 },
    spec: { kind: "cb", s },
});

export const LEVELS: Level[] = [
    // ================= 1. Supply and demand =================
    {
        id: "lemonade-stand",
        world: 1,
        title: "The lemonade stand",
        story: "You sell lemonade. Each cup costs you $0.50 to make. The lower your price, the more cups people buy. That relationship is the demand curve.",
        formulas: ["Quantity demanded:  Q = 100 − 20 × P", "Profit = (P − 0.50) × Q"],
        goal: "Set a price that earns at least $100 profit.",
        hint: "A very low price sells many cups but earns little on each one. A very high price earns a lot on each cup but sells few. Try the middle.",
        learned: "Demand slopes down: higher prices mean fewer cups. Profit is highest at a price in the middle, not at the lowest or the highest price.",
        controls: [slide("price", "Price per cup", 0.5, 5, 0.25, "", "$")],
        start: { price: 1 },
        solution: { price: 2.75 },
        wrong: [{ price: 0.5 }, { price: 1 }, { price: 1.5 }, { price: 4.5 }, { price: 5 }],
        quiz: { q: "The price of a cup goes up. What happens to the quantity demanded, if nothing else changes?", options: ["It falls", "It rises", "It stays the same"], answer: 0 },
        spec: { kind: "stand", a: 100, b: 20, cost: 0.5, target: 100 },
    },
    {
        id: "many-buyers",
        world: 1,
        title: "A market with many people",
        story: "Eight people might buy a gadget and eight might sell it. Each buyer has a top price they would pay. Each seller has a lowest price they would accept. These are reservation prices.",
        formulas: ["Buyers buy if price ≤ their top price", "Sellers sell if price ≥ their cost", "Market clears when quantity demanded = quantity supplied"],
        goal: "Set the price where the number of buyers equals the number of sellers.",
        hint: "Count the buyers and the sellers as you move the price. When the two counts match, the market clears.",
        learned: "At the equilibrium price, every willing buyer finds a willing seller. Above it there are unsold goods (surplus). Below it, people go without (shortage).",
        controls: [slide("price", "Price", 0, 10, 0.5, "", "$")],
        start: { price: 2 },
        solution: { price: 5 },
        wrong: [{ price: 2 }, { price: 3 }, { price: 4.5 }, { price: 5.5 }, { price: 8 }],
        quiz: { q: "The price is above the equilibrium price. What do you see?", options: ["A surplus: more sellers than buyers", "A shortage: more buyers than sellers", "Exactly the right amount"], answer: 0 },
        spec: { kind: "market", buyers: [9, 8, 7, 6, 5, 4, 3, 2], sellers: [1, 2, 3, 4, 5, 6, 7, 8] },
    },
    {
        id: "find-equilibrium",
        world: 1,
        title: "Find the equilibrium",
        story: "Now the curves are straight lines. Demand falls as price rises. Supply rises as price rises. They cross at the equilibrium.",
        formulas: ["Demand:  Qd = 100 − 10P", "Supply:  Qs = −20 + 10P", "Set Qd = Qs and solve for P"],
        goal: "Set the price to the equilibrium price.",
        hint: "100 − 10P = −20 + 10P. Add 10P and 20 to both sides: 120 = 20P.",
        learned: "The equilibrium is where the two curves cross. Here P = 6 and Q = 40. Price signals push the market there on its own.",
        controls: [slide("price", "Price", 0, 10, 0.5, "", "$")],
        start: { price: 3 },
        solution: { price: 6 },
        wrong: [{ price: 3 }, { price: 4 }, { price: 5.5 }, { price: 6.5 }, { price: 8 }],
        quiz: { q: "At a price below equilibrium, which is true?", options: ["Quantity demanded is greater than quantity supplied", "Quantity supplied is greater than quantity demanded", "Both are equal"], answer: 0 },
        spec: { kind: "linear", mode: "eq", m: CITY, need: 6 },
    },
    {
        id: "heat-wave",
        world: 1,
        title: "A heat wave: shift, not slide",
        story: "A heat wave makes people thirsty. At every price they now want more. The whole demand curve moves right. That is a shift. A price change only slides you along one curve.",
        formulas: ["Demand after the heat wave:  Qd = 100 + shift − 10P", "Supply is unchanged:  Qs = −20 + 10P", "P* = (120 + shift) / 20"],
        goal: "Shift demand so the new equilibrium price is $7.50.",
        hint: "P* = (120 + shift) / 20. For P* = 7.5 you need 120 + shift = 150.",
        learned: "A change in price moves you along a curve. A change in something else (weather, income, tastes) shifts the curve. More demand raises both the price and the quantity.",
        controls: [slide("shift", "Demand shift (cups)", 0, 60, 5)],
        start: { shift: 0 },
        solution: { shift: 30 },
        wrong: [{ shift: 0 }, { shift: 10 }, { shift: 20 }, { shift: 40 }, { shift: 60 }],
        quiz: { q: "Which of these shifts the demand curve for ice cream to the right?", options: ["A heat wave", "A fall in the price of ice cream", "A new ice cream factory opening"], answer: 0 },
        spec: { kind: "linear", mode: "shift", m: CITY, need: 7.5 },
    },
    {
        id: "surplus-areas",
        world: 1,
        title: "Who gains from trade?",
        story: "Buyers who would have paid more than the price keep the difference. That is consumer surplus. Sellers who would have accepted less keep the difference. That is producer surplus.",
        formulas: ["Consumer surplus = area under demand, above price", "Producer surplus = area above supply, under price", "Triangle area = ½ × base × height"],
        goal: "Set a price that makes total surplus (blue plus green) as large as possible.",
        hint: "Watch the total. At prices that are too high or too low, some trades that would help both sides do not happen.",
        learned: "At the equilibrium, total surplus is the biggest it can be. Moving the price only changes who gets the surplus, and loses some of it if trades are blocked.",
        controls: [slide("price", "Price", 2, 10, 0.5, "", "$")],
        start: { price: 9 },
        solution: { price: 6 },
        wrong: [{ price: 9 }, { price: 8 }, { price: 7 }, { price: 5 }, { price: 3 }],
        quiz: { q: "A higher price (still below the buyers' top price) does what to consumer surplus?", options: ["Makes it smaller", "Makes it bigger", "Does not change it"], answer: 0 },
        spec: { kind: "linear", mode: "surplus", m: CITY, need: 0 },
    },
    {
        id: "price-ceiling",
        world: 1,
        title: "Price ceiling: rent control",
        story: "The city caps the price of a rental room. A cap below the market price sounds kind. But landlords offer fewer rooms and more people want one.",
        formulas: ["Ceiling below P* means Qd > Qs", "Shortage = Qd − Qs", "Deadweight loss = ½ × (Q* − Q traded) × (gap between demand and supply price)"],
        goal: "Set a ceiling that creates a shortage of at least 20 rooms.",
        hint: "A ceiling only matters if it is below the equilibrium price of $6. Shortage = (100 − 10P) − (−20 + 10P) = 120 − 20P.",
        learned: "A binding price ceiling causes a shortage and a deadweight loss: trades that would have helped both sides no longer happen.",
        controls: [slide("ceiling", "Price ceiling", 1, 12, 0.5, "", "$")],
        start: { ceiling: 12 },
        solution: { ceiling: 4 },
        wrong: [{ ceiling: 12 }, { ceiling: 8 }, { ceiling: 6 }, { ceiling: 5.5 }, { ceiling: 5.25 }],
        quiz: { q: "A price ceiling set above the equilibrium price does what?", options: ["Nothing: it does not bind", "Causes a shortage", "Causes a surplus"], answer: 0 },
        spec: { kind: "linear", mode: "ceiling", m: CITY, need: 20 },
    },
    {
        id: "price-floor",
        world: 1,
        title: "Price floor: a minimum price",
        story: "The government sets a minimum price for wheat to help farmers. A minimum above the market price brings more wheat to market than people buy.",
        formulas: ["Floor above P* means Qs > Qd", "Surplus = Qs − Qd", "Trade is the short side: Q traded = Qd"],
        goal: "Set a floor that leaves at least 20 units of wheat unsold.",
        hint: "Surplus = (−20 + 10P) − (100 − 10P) = 20P − 120. Find P where this is 20.",
        learned: "A binding price floor causes a surplus (unsold goods) and a deadweight loss. Farmers who do sell earn more, but fewer sales happen.",
        controls: [slide("floor", "Price floor", 0, 12, 0.5, "", "$")],
        start: { floor: 0 },
        solution: { floor: 8 },
        wrong: [{ floor: 0 }, { floor: 4 }, { floor: 6 }, { floor: 6.5 }, { floor: 6.9 }],
        quiz: { q: "A binding price floor creates…", options: ["A surplus", "A shortage", "A new equilibrium"], answer: 0 },
        spec: { kind: "linear", mode: "floor", m: CITY, need: 20 },
    },
    {
        id: "elasticity-revenue",
        world: 1,
        title: "Does a price rise bring more money?",
        story: "When you raise a price, you sell fewer units. Whether revenue goes up depends on how strongly buyers react. That reaction is the price elasticity of demand.",
        formulas: ["Demand:  Q = 120 − 20P", "Revenue = P × Q", "Elasticity at a point:  |E| = (20 × P) / Q", "|E| > 1 elastic, |E| < 1 inelastic"],
        goal: "Find a price that earns at least $178 revenue.",
        hint: "Raising the price helps revenue while demand is inelastic (|E| < 1) and hurts it when elastic (|E| > 1). Revenue peaks where |E| = 1.",
        learned: "On a straight-line demand curve, the top is elastic and the bottom is inelastic. Revenue is largest at the point where |E| = 1.",
        controls: [slide("price", "Price", 0.25, 5.75, 0.25, "", "$")],
        start: { price: 1 },
        solution: { price: 3 },
        wrong: [{ price: 1 }, { price: 2 }, { price: 2.5 }, { price: 3.5 }, { price: 5 }],
        quiz: { q: "Demand is elastic (|E| > 1). A firm raises its price. Revenue…", options: ["Falls", "Rises", "Stays the same"], answer: 0 },
        spec: { kind: "elastic", m: SHOP, need: 178 },
    },
    {
        id: "midpoint-method",
        world: 1,
        title: "Elasticity between two prices",
        story: "The price of a cup goes from $1 to $2. Sales drop from 100 to 80 cups. Economists use the midpoint method so the answer is the same going up or down.",
        formulas: ["% change in Q = (Q2 − Q1) / ((Q1 + Q2) / 2)", "% change in P = (P2 − P1) / ((P1 + P2) / 2)", "|E| = |% change in Q ÷ % change in P|"],
        goal: "Calculate |E| for the move from $1 to $2 and set the slider to it.",
        hint: "% change in Q = −20 / 90 ≈ −22.2%. % change in P = 1 / 1.5 ≈ 66.7%. Divide.",
        learned: "E ≈ 0.33. Demand is inelastic here: price rose 67% but quantity fell only 22%. That is why revenue rose.",
        controls: [slide("ans", "Your answer |E|", 0, 3, 0.05)],
        start: { ans: 1 },
        solution: { ans: 0.35 },
        wrong: [{ ans: 0.2 }, { ans: 0.5 }, { ans: 1 }, { ans: 1.5 }, { ans: 3 }],
        quiz: { q: "Why use the midpoint method?", options: ["It gives the same answer for a rise and a fall between the same two points", "It always gives a number above 1", "It ignores quantity"], answer: 0 },
        spec: {
            kind: "calc",
            answer: 1 / 3,
            tol: 0.03,
            table: { head: ["", "Price", "Cups sold"], rows: [["Before", "$1", "100"], ["After", "$2", "80"]] },
            m: SHOP,
            points: [
                { p: 1, q: 100, label: "before" },
                { p: 2, q: 80, label: "after" },
            ],
        },
    },

    // ================= 2. Costs and competition =================
    {
        id: "average-cost",
        world: 2,
        title: "Fixed and variable costs",
        story: "A bakery pays $100 a day for the oven and rent, whatever it bakes. That is a fixed cost. Flour and labour grow with output, and at some point the kitchen gets crowded.",
        formulas: ["Total cost = 100 + 2q + 0.05q²", "Marginal cost MC = 2 + 0.1q  (cost of one more loaf)", "Average total cost ATC = total cost ÷ q"],
        goal: "Pick the number of loaves where the average cost per loaf is lowest.",
        hint: "Average cost falls while marginal cost is below it, then rises. The lowest point is where the MC line crosses the ATC line.",
        learned: "Spreading a fixed cost over more units lowers the average cost. Rising marginal cost eventually pulls it back up. ATC is lowest where MC = ATC, here near 45 loaves.",
        controls: [slide("q", "Loaves per day", 5, 100, 1)],
        start: { q: 10 },
        solution: { q: 45 },
        wrong: [{ q: 10 }, { q: 20 }, { q: 30 }, { q: 60 }, { q: 90 }],
        quiz: { q: "Which of these is a fixed cost for the bakery?", options: ["Monthly rent for the shop", "Flour", "Overtime pay for extra loaves"], answer: 0 },
        spec: { kind: "cost", mode: "atc", c: BAKERY, price: 0, qMax: 100 },
    },
    {
        id: "break-even",
        world: 2,
        title: "Break-even",
        story: "A market stall pays $120 a day to rent its spot. Each scarf costs $4 to make and sells for $10. How many scarves until the day stops being a loss?",
        formulas: ["Total revenue = 10q", "Total cost = 120 + 4q", "Break-even when revenue = cost:  q = 120 ÷ (10 − 4)"],
        goal: "Sell just enough scarves to break even: profit of $0 to $11.",
        hint: "Each scarf adds $6 to cover the $120 fixed cost. 120 ÷ 6 = ?",
        learned: "Break-even quantity = fixed cost ÷ (price − variable cost per unit). The gap (price − variable cost) is the contribution of each unit.",
        controls: [slide("q", "Scarves sold", 0, 60, 1)],
        start: { q: 8 },
        solution: { q: 20 },
        wrong: [{ q: 8 }, { q: 12 }, { q: 19 }, { q: 22 }, { q: 40 }],
        quiz: { q: "Fixed costs rise. What happens to the break-even quantity?", options: ["It rises", "It falls", "It stays the same"], answer: 0 },
        spec: { kind: "cost", mode: "break", c: SHED, price: 10, qMax: 60 },
    },
    {
        id: "price-taker",
        world: 2,
        title: "Perfect competition: P = MC",
        story: "In a market with thousands of identical sellers, you cannot set the price. The market gives you $8. You only choose how much to make.",
        formulas: ["Costs as in the bakery:  MC = 2 + 0.1q", "Profit = 8q − total cost", "Best output: price = marginal cost"],
        goal: "Choose the output that earns the highest profit (within $0.10 of the best).",
        hint: "Make one more loaf while the price ($8) is above the marginal cost. Stop where MC reaches $8.",
        learned: "A price taker makes more until marginal cost equals the market price. Here 2 + 0.1q = 8, so q = 60.",
        controls: [slide("q", "Loaves per day", 10, 100, 1)],
        start: { q: 20 },
        solution: { q: 60 },
        wrong: [{ q: 20 }, { q: 40 }, { q: 50 }, { q: 70 }, { q: 90 }],
        quiz: { q: "A price-taking firm finds MC is below the market price. It should…", options: ["Produce more", "Produce less", "Raise its price"], answer: 0 },
        spec: { kind: "cost", mode: "perfect", c: BAKERY, price: 8, qMax: 100 },
    },
    {
        id: "monopoly",
        world: 2,
        title: "The monopolist: MR = MC",
        story: "A monopolist is the only seller, so it picks the price. To sell more it must cut the price for everyone. So the extra revenue from one more unit (marginal revenue) is less than the price.",
        formulas: ["Demand:  P = 20 − 0.5Q", "Marginal revenue:  MR = 20 − Q  (falls twice as fast)", "Marginal cost:  MC = 4", "Profit-maximising output: MR = MC"],
        goal: "Choose the quantity where marginal revenue equals marginal cost.",
        hint: "20 − Q = 4. Then read the price off the demand curve at that quantity.",
        learned: "The monopolist produces Q = 16 and charges $12. A competitive market would produce 32 at $4. The monopolist sells less and charges more.",
        controls: [slide("q", "Quantity", 0, 40, 1)],
        start: { q: 32 },
        solution: { q: 16 },
        wrong: [{ q: 32 }, { q: 8 }, { q: 12 }, { q: 20 }, { q: 24 }],
        quiz: { q: "Why is a monopolist's marginal revenue below its price?", options: ["To sell one more unit it must cut the price on every unit", "Because costs rise", "Because buyers pay taxes"], answer: 0 },
        spec: { kind: "monopoly", m: { a: 20, b: 0.5, c: 4 } },
    },
    {
        id: "economies-of-scale",
        world: 2,
        title: "Economies of scale",
        story: "A factory costs $600 a day to run and each unit costs $3 to make. The more it makes, the thinner the fixed cost is spread.",
        formulas: ["Total cost = 600 + 3q", "Average cost = 600 ÷ q + 3"],
        goal: "Produce enough that the average cost per unit is $5 or less.",
        hint: "600 ÷ q + 3 ≤ 5 means 600 ÷ q ≤ 2.",
        learned: "When average cost falls as output rises, a firm has economies of scale. Big firms can undercut small ones. At very large sizes some firms get diseconomies of scale: coordination gets harder.",
        controls: [slide("q", "Units per day", 50, 600, 10)],
        start: { q: 50 },
        solution: { q: 300 },
        wrong: [{ q: 50 }, { q: 100 }, { q: 200 }, { q: 290 }],
        quiz: { q: "Average cost falls as output rises. This is called…", options: ["Economies of scale", "Diseconomies of scale", "Perfect competition"], answer: 0 },
        spec: { kind: "cost", mode: "scale", c: FACTORY, price: 0, qMax: 600 },
    },

    // ================= 3. Money and banks =================
    {
        id: "what-is-money",
        world: 3,
        title: "What makes something money?",
        story: "Money does three jobs. It is a medium of exchange (you can pay with it), a unit of account (prices are in it), and a store of value (it keeps its worth over time).",
        formulas: ["Medium of exchange · Unit of account · Store of value"],
        goal: "A town uses fresh fish as money. After a week it rots. Pick the job fish money fails at.",
        hint: "Think about what happens to a fish you save for next month.",
        learned: "Good money is accepted by everyone, easy to count and divide, and keeps its value. Rotting fish fail at storing value. Barter without money needs a double coincidence of wants.",
        controls: [pick("pick", "Which job fails?", ["Medium of exchange", "Unit of account", "Store of value"])],
        start: { pick: -1 },
        solution: { pick: 2 },
        wrong: [{ pick: 0 }, { pick: 1 }],
        quiz: { q: "Why is barter hard?", options: ["You need someone who has what you want and wants what you have", "Goods are always too cheap", "Banks forbid it"], answer: 0 },
        spec: { kind: "choice", options: ["Medium of exchange", "Unit of account", "Store of value"], correct: 2 },
    },
    {
        id: "money-multiplier",
        world: 3,
        title: "Banks create deposits",
        story: "You deposit $1,000. The bank keeps a share as reserves and lends the rest. The borrower spends it and the seller deposits it in a bank, which lends again. Deposits grow round by round.",
        formulas: ["Reserve ratio r = share the bank keeps", "Each round: new deposit = (1 − r) × previous", "Total deposits = initial ÷ r  (money multiplier = 1 ÷ r)"],
        goal: "Choose a reserve ratio so $1,000 grows into about $10,000 of deposits (±$500).",
        hint: "Total = 1000 ÷ r. For 10,000 you need r = 0.1, which is 10%.",
        learned: "A lower reserve ratio means a bigger multiplier. This is a simplified model. Real banks lend based on borrowers and capital rules, and modern central banks mainly steer interest rates. The US Federal Reserve set reserve requirements to 0% in March 2020.",
        controls: [slide("r", "Reserve ratio", 1, 50, 1, "%")],
        start: { r: 25 },
        solution: { r: 10 },
        wrong: [{ r: 25 }, { r: 50 }, { r: 20 }, { r: 5 }, { r: 2 }],
        quiz: { q: "In this model, the reserve ratio falls from 20% to 10%. The multiplier goes from…", options: ["5 to 10", "10 to 5", "2 to 1"], answer: 0 },
        spec: { kind: "bank", deposit: 1000, target: 10000, tol: 500 },
    },
    {
        id: "interest-and-investment",
        world: 3,
        title: "Interest rates and borrowing",
        story: "Six firms each want to borrow $100 to build something. Each project earns a different yearly return. A firm only borrows if the project earns more than the interest.",
        formulas: ["Project returns: 12%, 10%, 8%, 6%, 4%, 2%", "A project goes ahead if return ≥ interest rate"],
        goal: "Set the interest rate so total borrowing for investment is exactly $300.",
        hint: "Count how many projects earn at least the rate. You want three.",
        learned: "Higher interest rates make fewer projects worth doing, so investment falls. Lower rates raise it. This is how central banks influence spending.",
        controls: [slide("rate", "Interest rate", 0, 14, 1, "%")],
        start: { rate: 3 },
        solution: { rate: 7 },
        wrong: [{ rate: 3 }, { rate: 5 }, { rate: 9 }, { rate: 11 }, { rate: 13 }],
        quiz: { q: "The central bank raises interest rates. What usually happens to borrowing for new projects?", options: ["It falls", "It rises", "It does not change"], answer: 0 },
        spec: { kind: "invest", returns: [12, 10, 8, 6, 4, 2], size: 100, want: 300 },
    },

    // ================= 4. The big picture =================
    {
        id: "gdp",
        world: 4,
        title: "Measure GDP",
        story: "GDP counts the value of everything produced inside a country in a year. You can add it up from the spending side.",
        formulas: ["GDP = C + I + G + (X − M)", "C consumption, I investment, G government, X exports, M imports"],
        goal: "Work out GDP and set the slider to it.",
        hint: "Net exports = exports − imports = 80 − 110 = −30.",
        learned: "Imports are subtracted because they are spending on goods made elsewhere. GDP = 600 + 150 + 200 + 80 − 110 = 920.",
        controls: [slide("ans", "GDP (billions)", 0, 1500, 10)],
        start: { ans: 0 },
        solution: { ans: 920 },
        wrong: [{ ans: 1030 }, { ans: 1140 }, { ans: 950 }, { ans: 800 }, { ans: 1500 }],
        quiz: { q: "A household buys a car made in another country. What happens to GDP in its own country?", options: ["C goes up and M goes up by the same amount, so no change", "GDP goes up", "GDP goes down by the car price twice"], answer: 0 },
        spec: {
            kind: "calc",
            answer: 920,
            tol: 5,
            table: {
                head: ["Part", "Billions"],
                rows: [["Consumption C", "600"], ["Investment I", "150"], ["Government G", "200"], ["Exports X", "80"], ["Imports M", "110"]],
            },
            bars: [
                { label: "C", value: 600, color: "#38bdf8" },
                { label: "I", value: 150, color: "#a78bfa" },
                { label: "G", value: 200, color: "#fbbf24" },
                { label: "X", value: 80, color: "#4ade80" },
                { label: "−M", value: -110, color: "#f87171" },
            ],
        },
    },
    {
        id: "real-gdp",
        world: 4,
        title: "Nominal vs real",
        story: "In 2020 an economy produced $1,000 of goods. In 2024 it reports $1,100. But prices are 25% higher. Did it really grow?",
        formulas: ["Real value = nominal ÷ (price index ÷ 100)", "Price index: 2020 = 100, 2024 = 125"],
        goal: "Find 2024 GDP in 2020 prices (real GDP) and set the slider to it.",
        hint: "1100 ÷ 1.25 = ?",
        learned: "Real GDP removes price changes. Real GDP fell from 1,000 to 880: the economy shrank, even though the nominal number rose.",
        controls: [slide("ans", "Real GDP, 2024", 600, 1400, 10)],
        start: { ans: 1100 },
        solution: { ans: 880 },
        wrong: [{ ans: 1100 }, { ans: 1375 }, { ans: 1000 }, { ans: 1250 }, { ans: 800 }],
        quiz: { q: "Nominal GDP rises 10% while prices rise 15%. Real GDP…", options: ["Falls", "Rises", "Stays the same"], answer: 0 },
        spec: {
            kind: "calc",
            answer: 880,
            tol: 5,
            table: { head: ["Year", "Nominal GDP", "Price index"], rows: [["2020", "1,000", "100"], ["2024", "1,100", "125"]] },
            bars: [
                { label: "2020", value: 1000, color: "#94a3b8" },
                { label: "2024 nominal", value: 1100, color: "#fbbf24" },
            ],
        },
    },
    {
        id: "cpi-inflation",
        world: 4,
        title: "Inflation from a shopping basket",
        story: "Statisticians price a fixed basket of goods each year. If the basket costs more, prices rose. The Consumer Price Index (CPI) tracks this.",
        formulas: ["Basket cost = Σ (quantity × price)", "CPI = cost now ÷ cost in base year × 100", "Inflation % = CPI change since last year"],
        goal: "Work out the inflation rate in percent and set the slider to it.",
        hint: "Before: 20×2 + 10×3 + 1×30 = 100. After: 20×2.2 + 10×3.5 + 1×30 = ?",
        learned: "The basket costs 109 instead of 100, so CPI = 109 and inflation is 9%. The basket stays fixed so only prices move. Real baskets (like the UK's roughly 700 items) are far bigger.",
        controls: [slide("ans", "Inflation (%)", 0, 20, 0.5, "%")],
        start: { ans: 0 },
        solution: { ans: 9 },
        wrong: [{ ans: 0 }, { ans: 4.5 }, { ans: 10 }, { ans: 12 }, { ans: 9.5 }],
        quiz: { q: "CPI goes from 100 to 103 in a year. Inflation is…", options: ["3%", "103%", "0.3%"], answer: 0 },
        spec: {
            kind: "calc",
            answer: 9,
            tol: 0.25,
            table: {
                head: ["Item", "Qty", "Price before", "Price after"],
                rows: BASKET.map((b) => [b.name, String(b.qty), `$${b.before.toFixed(2)}`, `$${b.after.toFixed(2)}`]),
            },
            unit: "%",
        },
    },
    {
        id: "unemployment",
        world: 4,
        title: "The unemployment rate",
        story: "To be counted as unemployed, you must have no job and be looking for one. Students, retirees, and people who gave up searching are not in the labour force.",
        formulas: ["Labour force = employed + unemployed", "Unemployment rate = unemployed ÷ labour force × 100"],
        goal: "Work out the unemployment rate and set the slider to it.",
        hint: "Labour force = 570 + 30 = 600. Do not use the whole population.",
        learned: "30 ÷ 600 = 5%. Types: frictional (between jobs), structural (skills do not match jobs), cyclical (a downturn). Some frictional and structural unemployment is always there.",
        controls: [slide("ans", "Unemployment rate (%)", 0, 15, 0.5, "%")],
        start: { ans: 0 },
        solution: { ans: 5 },
        wrong: [{ ans: 0 }, { ans: 3 }, { ans: 5.5 }, { ans: 6 }, { ans: 10 }],
        quiz: { q: "A factory closes because robots replaced the work, and its workers' skills no longer fit open jobs. Which type?", options: ["Structural", "Frictional", "Cyclical"], answer: 0 },
        spec: {
            kind: "calc",
            answer: 5,
            tol: 0.25,
            table: { head: ["Group", "People"], rows: [["Adults (all)", "1,000"], ["Employed", "570"], ["Unemployed, looking", "30"], ["Not in the labour force", "400"]] },
            unit: "%",
        },
    },
    {
        id: "business-cycle",
        world: 4,
        title: "The business cycle",
        story: "Output does not grow in a straight line. It rises in an expansion, peaks, falls in a contraction, hits a trough, then recovers.",
        formulas: ["Expansion → peak → contraction → trough → recovery", "A common rule of thumb: two quarters of falling output is a recession"],
        goal: "Move the marker to the quarter at the trough (the lowest growth).",
        hint: "Look for the lowest bar in the chart.",
        learned: "The trough is where the contraction ends and recovery starts. Business cycles vary in length and depth, and no two are the same.",
        controls: [slide("quarter", "Quarter", 1, 12, 1)],
        start: { quarter: 1 },
        solution: { quarter: 6 },
        wrong: [{ quarter: 1 }, { quarter: 4 }, { quarter: 5 }, { quarter: 7 }, { quarter: 11 }],
        quiz: { q: "What is the highest point of a cycle called?", options: ["Peak", "Trough", "Floor"], answer: 0 },
        spec: { kind: "cycle", growth: GROWTH },
    },

    // ================= 5. Policy =================
    cbLevel(1, CB_SCENARIOS[0], "Demand is strong and prices are climbing at 4.5% a year, far above the 2% target. Output is above normal. You run the central bank."),
    cbLevel(2, CB_SCENARIOS[1], "A slump hit. Output is 3% below normal and inflation is only 1%. The policy rate sits at 4%. Time to help."),
    cbLevel(3, CB_SCENARIOS[2], "Oil prices jump in quarter 3 and push inflation up. Output is normal. Fight the price jump without causing a slump."),
    {
        id: "fiscal-multiplier",
        world: 5,
        title: "Fiscal policy and the multiplier",
        story: "The economy is $100 billion below its potential. The government can spend more. People who receive that money spend part of it, and so on.",
        formulas: ["MPC = 0.6 (share of extra income that is spent)", "Multiplier = 1 ÷ (1 − MPC) = 2.5", "Change in GDP = multiplier × change in spending"],
        goal: "Pick extra government spending that closes the $100 billion gap (±$5 billion of GDP).",
        hint: "ΔGDP = 2.5 × ΔG. You want 100.",
        learned: "$40 billion of spending raises GDP by $100 billion. This simple multiplier ignores taxes, imports, higher interest rates (crowding out) and how people expect the future. Real multipliers are smaller and vary a lot.",
        controls: [slide("dG", "Extra spending (billions)", 0, 100, 5)],
        start: { dG: 0 },
        solution: { dG: 40 },
        wrong: [{ dG: 0 }, { dG: 20 }, { dG: 30 }, { dG: 50 }, { dG: 100 }],
        quiz: { q: "If people spend 80% of extra income, the multiplier is…", options: ["5", "1.25", "0.8"], answer: 0 },
        spec: { kind: "fiscal", mpc: 0.6, gap: 100, tol: 5 },
    },
    {
        id: "trade-offs",
        world: 5,
        title: "Trade-offs and opportunity cost",
        story: "A country can make tanks or tractors. Using workers for one means fewer for the other. The curve shows the most it can make of both.",
        formulas: ["Frontier:  tanks² + tractors² = 100²", "Opportunity cost of one more tank = tractors given up"],
        goal: "Make at least 50 tanks and at least 85 tractors.",
        hint: "At 50 tanks the frontier gives √(10000 − 2500) ≈ 86.6 tractors. Try a bit above and below.",
        learned: "Every choice on the frontier costs something. Notice the cost rises: the more tanks you already make, the more tractors each extra tank costs.",
        controls: [slide("guns", "Tanks", 0, 100, 1)],
        start: { guns: 20 },
        solution: { guns: 51 },
        wrong: [{ guns: 20 }, { guns: 40 }, { guns: 49 }, { guns: 60 }, { guns: 90 }],
        quiz: { q: "A point outside the frontier is…", options: ["Not possible with today's resources", "Efficient", "A waste of resources"], answer: 0 },
        spec: { kind: "ppf", R: 100, needGuns: 50, needButter: 85 },
    },

    // ================= 6. Trade =================
    {
        id: "comparative-advantage",
        world: 6,
        title: "Comparative advantage",
        story: "Country A is better at both wheat and cloth. Yet both countries gain if each makes what it gives up least to produce, and then they trade.",
        formulas: ["Per day  A: 12 wheat or 6 cloth.  B: 4 wheat or 4 cloth", "A's cost of 1 wheat = 0.5 cloth.  B's = 1 cloth", "Comparative advantage = lower opportunity cost"],
        goal: "Reorganise work so the two countries together make at least 8 wheat and 5.5 cloth. (Splitting time 50/50 gives 8 wheat and 5 cloth.)",
        hint: "A gives up less cloth per wheat, so A should do more wheat. B is better to focus on cloth.",
        learned: "A should specialise in wheat, B in cloth. Together they can make more of one good without losing any of the other. Gains come from comparative advantage, not from being best at everything.",
        controls: [slide("a", "Country A: time on wheat", 0, 100, 5, "%"), slide("b", "Country B: time on wheat", 0, 100, 5, "%")],
        start: { a: 50, b: 50 },
        solution: { a: 70, b: 0 },
        wrong: [{ a: 50, b: 50 }, { a: 0, b: 100 }, { a: 100, b: 100 }, { a: 50, b: 0 }, { a: 100, b: 0 }],
        quiz: { q: "Who has the comparative advantage in cloth here?", options: ["Country B (it gives up only 1 wheat per cloth)", "Country A (it makes more cloth)", "Neither"], answer: 0 },
        spec: { kind: "trade", a: { wheat: 12, cloth: 6 }, b: { wheat: 4, cloth: 4 }, needWheat: 8, needCloth: 5.5 },
    },
    {
        id: "tariff",
        world: 6,
        title: "Tariffs",
        story: "The world sells lemonade at $4. Home producers want protection. A tariff is a tax on imports: it raises the home price.",
        formulas: ["Home demand Qd = 100 − 10P, home supply Qs = −20 + 10P", "Home price = world price + tariff", "Lost efficiency = ½ t × (Δ home supply) + ½ t × (Δ home demand)"],
        goal: "Raise home production to at least 30 units, and keep the deadweight loss at $25 or less.",
        hint: "Home supply = −20 + 10(4 + t) = 20 + 10t. Deadweight loss = 10t².",
        learned: "A tariff raises prices for buyers, helps home producers, earns the government some revenue, and loses some efficiency (deadweight loss). A big enough tariff stops imports altogether.",
        controls: [slide("t", "Tariff per unit", 0, 4, 0.25, "", "$")],
        start: { t: 0 },
        solution: { t: 1 },
        wrong: [{ t: 0 }, { t: 0.5 }, { t: 1.75 }, { t: 2 }, { t: 4 }],
        quiz: { q: "Who loses most from a tariff?", options: ["Home buyers, who pay a higher price", "Home producers", "Foreign governments only"], answer: 0 },
        spec: { kind: "tariff", m: CITY, world: 4, needSupply: 30, maxDwl: 25 },
    },
    {
        id: "exchange-rate",
        world: 6,
        title: "Exchange rates",
        story: "A burger costs $5 in the US and €4.50 in Germany. If the exchange rate were just right, it would cost the same in both places. This idea is purchasing power parity.",
        formulas: ["Euros per dollar = e", "Price in dollars of the German burger = 4.50 ÷ e", "Parity when 4.50 ÷ e = 5"],
        goal: "Set the exchange rate (euros per dollar) where the two burgers cost the same.",
        hint: "4.50 ÷ e = 5 gives e = 0.9.",
        learned: "At 0.9 euros per dollar the burgers match. If the dollar buys more euros, German goods look cheaper to Americans, and American goods look dearer to Germans. Real rates move with trade, interest rates and confidence, so parity is only a benchmark.",
        controls: [slide("rate", "Euros per dollar", 0.6, 1.4, 0.05)],
        start: { rate: 1.2 },
        solution: { rate: 0.9 },
        wrong: [{ rate: 1.2 }, { rate: 1 }, { rate: 0.8 }, { rate: 0.7 }, { rate: 1.4 }],
        quiz: { q: "The dollar gets stronger (buys more euros). What happens to US exports in Europe?", options: ["They become more expensive for Europeans", "They become cheaper for Europeans", "No change"], answer: 0 },
        spec: { kind: "fx", usd: 5, eur: 4.5 },
    },

    // ================= 7. Choices and public goods =================
    {
        id: "pollution-tax",
        world: 7,
        title: "Pollution and the Pigouvian tax",
        story: "A factory pollutes. The harm is $3 per unit, but the factory does not pay it. So it makes too much. A tax equal to the harm makes it pay the full cost.",
        formulas: ["Demand  P = 20 − 0.2Q", "Factory's cost  P = 4 + 0.1Q", "Harm to others $3 per unit", "Welfare = (20 − 4 − 3)Q − 0.15Q²"],
        goal: "Set a tax per unit that gives the highest social welfare.",
        hint: "A Pigouvian tax equals the external harm.",
        learned: "With no tax the factory makes 53 units. The best amount is 43. A tax of $3 (the harm) moves the market there, and welfare rises by the shaded triangle.",
        controls: [slide("tax", "Tax per unit", 0, 8, 0.5, "", "$")],
        start: { tax: 0 },
        solution: { tax: 3 },
        wrong: [{ tax: 0 }, { tax: 1 }, { tax: 2 }, { tax: 5 }, { tax: 8 }],
        quiz: { q: "A negative externality means…", options: ["A cost falls on people who are not part of the deal", "A product is bad quality", "Prices fall"], answer: 0 },
        spec: { kind: "extern", x: { a: 20, b: 0.2, c: 4, m: 0.1, e: 3 } },
    },
    {
        id: "lighthouse",
        world: 7,
        title: "Public goods and free riders",
        story: "A lighthouse helps every ship, whether or not it pays. Nobody can be kept from seeing the light. Five ship owners value it differently. It costs $100 to build.",
        formulas: ["Value to each owner: $50, $40, $20, $15, $5 (total $130)", "Cost $100", "Non-excludable: you cannot stop non-payers"],
        goal: "Raise exactly the cost of the lighthouse ($100 to $115) so it gets built.",
        hint: "With voluntary giving, each owner waits for others to pay. A tax shared equally has to be at least $20 each.",
        learned: "The lighthouse is worth building ($130 value > $100 cost) but a voluntary market will not build it because each owner hopes someone else pays. That is the free-rider problem. Public goods are often paid for by taxes.",
        controls: [pick("mode", "Paid by", ["Voluntary giving", "Equal tax"]), slide("fee", "Amount per owner", 0, 40, 5, "", "$")],
        start: { mode: 0, fee: 0 },
        solution: { mode: 1, fee: 20 },
        wrong: [{ mode: 0, fee: 20 }, { mode: 0, fee: 40 }, { mode: 1, fee: 0 }, { mode: 1, fee: 10 }, { mode: 1, fee: 40 }],
        quiz: { q: "Which of these is closest to a public good?", options: ["National defence", "A pizza", "A cinema ticket"], answer: 0 },
        spec: { kind: "lighthouse", benefits: [50, 40, 20, 15, 5], cost: 100 },
    },
    {
        id: "opportunity-cost",
        world: 7,
        title: "The real cost of a choice",
        story: "Tonight you can work a shift ($60), study for an exam, or go to a concert. The ticket is $30. The true cost of going includes what you give up.",
        formulas: ["Opportunity cost = value of the best alternative you give up", "Economic cost = money you pay + opportunity cost"],
        goal: "Work out the full economic cost of the concert (ticket plus the best alternative given up) and set the slider.",
        hint: "Best alternative: the shift is worth $60, studying about $45. Add the $30 ticket.",
        learned: "The concert costs $30 + $60 = $90, not just $30. Spending $30 means your evening has other uses. Good decisions compare the full costs and benefits at the margin.",
        controls: [slide("ans", "Economic cost ($)", 0, 200, 5, "", "$")],
        start: { ans: 30 },
        solution: { ans: 90 },
        wrong: [{ ans: 30 }, { ans: 60 }, { ans: 105 }, { ans: 135 }, { ans: 45 }],
        quiz: { q: "What is the opportunity cost of a choice?", options: ["The value of the best option you gave up", "The price tag", "The sum of all options"], answer: 0 },
        spec: {
            kind: "calc",
            answer: 90,
            tol: 2,
            table: { head: ["Option", "Money in or out", "Worth to you"], rows: [["Work a shift", "+ $60", "$60"], ["Study for the exam", "$0", "$45"], ["Concert", "− $30 ticket", "$100 of fun"]] },
            unit: "$",
        },
    },
    {
        id: "sunk-cost",
        world: 7,
        title: "Sunk costs",
        story: "You paid $50 (non-refundable) for a ski day. That morning a friend offers a concert ticket you'd value at $80. Skiing is worth $40 to you and costs $15 in fuel today.",
        formulas: ["Ignore costs already paid and gone (sunk)", "Compare future benefits and future costs only", "Ski: 40 − 15 = 25.  Concert: 80"],
        goal: "Pick the better choice for today.",
        hint: "The $50 is gone either way. It should not change today's comparison.",
        learned: "A sunk cost cannot be recovered, so it should not affect a forward-looking decision. The concert wins: $80 beats $25. Honouring the $50 just adds to the loss.",
        controls: [pick("pick", "Choose", ["Go skiing (I paid for it)", "Go to the concert"])],
        start: { pick: -1 },
        solution: { pick: 1 },
        wrong: [{ pick: 0 }],
        quiz: { q: "Which of these is a sunk cost?", options: ["A non-refundable deposit already paid", "Tomorrow's bus fare", "The salary you could earn"], answer: 0 },
        spec: { kind: "choice", options: ["Go skiing (I paid for it)", "Go to the concert"], correct: 1, table: { head: ["Option", "Benefit", "Cost today", "Net"], rows: [["Ski", "$40", "$15", "$25"], ["Concert", "$80", "$0", "$80"]] } },
    },
];

export const levelsOf = (world: number) => LEVELS.filter((l) => l.world === world);
