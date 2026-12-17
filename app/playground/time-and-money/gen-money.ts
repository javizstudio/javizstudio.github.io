// Question generators for the money levels. Every question can be solved with the coins and notes of the
// chosen currency: amounts are multiples of the currency's smallest price step, and "fewest pieces" answers
// come from dynamic programming, never from a "biggest first" shortcut.
import { int, pick, shuffle, type Rng } from "./clock";
import { threeChoices, type Draft } from "./gen-time";
import { fewestCounts, fewestPieces, formatDenom, formatMoney, greedyPieces, payWith, piecesOf, totalOf, type Counts, type Currency } from "./money";
import type { Answer, PicnicItem, ShopItem } from "./model";

export type MoneyGen = (r: Rng, i: number, d: 1 | 2 | 3, c: Currency) => Draft;

const fm = (v: number, c: Currency) => formatMoney(v, c.id);
const fd = (v: number, c: Currency) => formatDenom(v, c.id);
/** A price in the range, always a multiple of the currency's step. */
export const priceIn = (r: Rng, c: Currency, [lo, hi]: [number, number]) => c.step * int(r, Math.ceil(lo / c.step), Math.floor(hi / c.step));

const THINGS: { emoji: string; name: string; tier: "cheap" | "medium" | "dear" }[] = [
    { emoji: "🍎", name: "apple", tier: "cheap" },
    { emoji: "🍌", name: "banana", tier: "cheap" },
    { emoji: "🍪", name: "cookie", tier: "cheap" },
    { emoji: "🎈", name: "balloon", tier: "cheap" },
    { emoji: "✏️", name: "pencil", tier: "cheap" },
    { emoji: "🧃", name: "juice box", tier: "cheap" },
    { emoji: "🍦", name: "ice cream", tier: "medium" },
    { emoji: "📒", name: "notebook", tier: "medium" },
    { emoji: "🥪", name: "sandwich", tier: "medium" },
    { emoji: "🍕", name: "pizza slice", tier: "medium" },
    { emoji: "🧸", name: "teddy bear", tier: "dear" },
    { emoji: "⚽", name: "football", tier: "dear" },
    { emoji: "🚗", name: "toy car", tier: "dear" },
    { emoji: "📚", name: "story book", tier: "dear" },
    { emoji: "🎨", name: "paint set", tier: "dear" },
    { emoji: "🪁", name: "kite", tier: "dear" },
];

/** `n` different things to buy with prices. */
function shelf(r: Rng, c: Currency, n: number, tier: "cheap" | "medium" | "dear", distinct = false): ShopItem[] {
    const things = shuffle(r, THINGS.filter((t) => t.tier === tier)).slice(0, n);
    const items: ShopItem[] = [];
    for (const t of things) {
        let price = priceIn(r, c, c[tier]);
        while (distinct && items.some((x) => x.price === price)) price = priceIn(r, c, c[tier]);
        items.push({ emoji: t.emoji, name: t.name, price });
    }
    return items;
}
const nameList = (items: ShopItem[]) => items.map((x) => `the ${x.name}`).join(" and ");

// ---------- recognise coins and notes ----------
export const recogniseGen: MoneyGen = (r, i, d, c) => {
    const kind = (i + int(r, 0, 2)) % 3;
    const pool = d === 1 ? c.denoms.slice(0, Math.max(5, Math.ceil(c.denoms.length / 2))) : c.denoms;
    const three = shuffle(r, pool).slice(0, 3);
    const right = three[0];
    if (kind === 0) {
        const opts = threeChoices(r, fd(right.value, c), three.map((t) => fd(t.value, c)));
        return {
            prompt: `This is a ${right.kind}. How much is it worth?`,
            scene: { t: "coin", value: right.value },
            answer: { k: "choice", ...opts },
            explain: `Look at the number on it. It says ${fd(right.value, c)}.`,
        };
    }
    if (kind === 1) {
        const all = shuffle(r, three);
        return {
            prompt: `Tap the ${fd(right.value, c)} ${right.kind}.`,
            answer: { k: "choice", choices: all.map((t) => ({ text: fd(t.value, c), coin: t.value })), correct: all.indexOf(right) },
            explain: `The ${fd(right.value, c)} ${right.kind} has ${fd(right.value, c)} on it.`,
        };
    }
    const all = shuffle(r, three);
    const top = all.reduce((a, b) => (b.value > a.value ? b : a));
    return {
        prompt: "Which one is worth the most? Size does not tell you. Look at the numbers.",
        answer: { k: "choice", choices: all.map((t) => ({ text: fd(t.value, c), coin: t.value })), correct: all.indexOf(top) },
        explain: `${fd(top.value, c)} is worth the most. The biggest coin is not always worth the most.`,
    };
};

// ---------- count a pile ----------
export function randomPile(r: Rng, c: Currency, d: 1 | 2 | 3): Counts {
    const low = c.denoms.slice(0, Math.max(4, Math.floor(c.denoms.length / 2)));
    const pool = d === 1 ? low : d === 2 ? c.denoms.slice(0, c.denoms.length - 2) : c.denoms;
    const pieces = d === 1 ? int(r, 2, 4) : d === 2 ? int(r, 4, 7) : int(r, 6, 10);
    const counts: Counts = {};
    for (let k = 0; k < pieces; k++) {
        const v = pick(r, pool).value;
        if ((counts[v] ?? 0) < 5) counts[v] = (counts[v] ?? 0) + 1;
    }
    return counts;
}
export const countGen: MoneyGen = (r, _i, d, c) => {
    const counts = randomPile(r, c, d);
    const total = totalOf(counts);
    const steps = [c.step, 2 * c.step, 5 * c.step, 10 * c.step];
    const near = steps.flatMap((s) => [total + s, total - s]).filter((v) => v > 0);
    const explain = `Add them up: ${Object.entries(counts)
        .sort((a, b) => Number(b[0]) - Number(a[0]))
        .flatMap(([v, n]) => Array<string>(n).fill(fd(Number(v), c)))
        .join(" + ")} = ${fm(total, c)}.`;
    const answer: Answer = d === 1 ? { k: "choice", ...threeChoices(r, fm(total, c), near.map((v) => fm(v, c))) } : { k: "till", value: total };
    return { prompt: d === 1 ? "How much money is here?" : "How much money is here? Type the total.", scene: { t: "pile", counts }, answer, explain };
};

// ---------- make an amount ----------
export const makeGen: MoneyGen = (r, _i, d, c) => {
    const target = priceIn(r, c, c.amounts[d - 1]);
    const allowed = c.denoms.map((x) => x.value);
    return {
        prompt: `Put ${fm(target, c)} in your purse. Drag the coins and notes, or tap them.`,
        answer: { k: "build", target, allowed, fewest: false, min: fewestPieces(target, allowed), where: "purse" },
        explain: `One way: ${describe(fewestCounts(target, allowed)!, c)}.`,
    };
};

function describe(counts: Counts, c: Currency) {
    return Object.entries(counts)
        .sort((a, b) => Number(b[0]) - Number(a[0]))
        .map(([v, n]) => `${n} × ${fd(Number(v), c)}`)
        .join(" + ");
}

// ---------- the fewest coins ----------
/** A tray with only some of the denominations, where "biggest first" can go wrong. */
export function trickySet(r: Rng, c: Currency, range: [number, number], wantTrap: boolean) {
    let fallback: { allowed: number[]; target: number } | null = null;
    for (let tries = 0; tries < 300; tries++) {
        const k = int(r, 3, 4);
        const allowed = shuffle(r, c.denoms.map((x) => x.value))
            .slice(0, k)
            .sort((a, b) => a - b);
        const target = priceIn(r, c, range);
        if (fewestPieces(target, allowed) === Infinity) continue;
        fallback ??= { allowed, target };
        if (!wantTrap || greedyPieces(target, allowed) > fewestPieces(target, allowed)) return { allowed, target };
    }
    // no trap found: use the full tray (always possible)
    return fallback ?? { allowed: c.denoms.map((x) => x.value), target: priceIn(r, c, range) };
}
export const fewestGen: MoneyGen = (r, i, d, c) => {
    const full = c.denoms.map((x) => x.value);
    const { allowed, target } = d === 1 ? { allowed: full, target: priceIn(r, c, c.amounts[0]) } : trickySet(r, c, c.amounts[1], d === 3 || i % 2 === 1);
    const best = fewestCounts(target, allowed)!;
    const limited = allowed.length < full.length;
    return {
        prompt: `Make ${fm(target, c)} with as few coins and notes as you can.${limited ? " You only have the ones on the tray." : ""}`,
        answer: { k: "build", target, allowed, fewest: true, min: piecesOf(best), where: "purse" },
        explain: `The fewest is ${piecesOf(best)}: ${describe(best, c)}.${limited && greedyPieces(target, allowed) > piecesOf(best) ? " Taking the biggest one first is not always best!" : ""}`,
    };
};

// ---------- shopping ----------
export const payGen: MoneyGen = (r, _i, d, c) => {
    const items = shelf(r, c, d, d === 3 ? "medium" : "cheap", true);
    const total = items.reduce((s, x) => s + x.price, 0);
    const allowed = c.denoms.map((x) => x.value);
    return {
        prompt: `Pay exactly for ${nameList(items)}. Put ${fm(total, c)} on the counter.`,
        scene: { t: "shop", items },
        answer: { k: "build", target: total, allowed, fewest: false, min: fewestPieces(total, allowed), where: "counter" },
        explain: `${items.map((x) => fm(x.price, c)).join(" + ")} = ${fm(total, c)}. One way to pay: ${describe(fewestCounts(total, allowed)!, c)}.`,
    };
};

export const changeGen: MoneyGen = (r, i, d, c) => {
    const items = shelf(r, c, 1, d === 1 ? "cheap" : "medium");
    const price = items[0].price;
    const paid = payWith(c, price, d === 3 ? 1 : 0);
    const change = paid - price;
    if (d === 3 && i % 2 === 1) {
        const allowed = c.denoms.map((x) => x.value).filter((v) => v <= change);
        return {
            prompt: `You are the shopkeeper. A customer pays ${fm(paid, c)} for the ${items[0].name} (${fm(price, c)}). Give the right change.`,
            scene: { t: "shop", items, paid },
            answer: { k: "build", target: change, allowed, fewest: false, min: fewestPieces(change, allowed), where: "counter" },
            explain: `${fm(paid, c)} − ${fm(price, c)} = ${fm(change, c)}. One way: ${describe(fewestCounts(change, allowed)!, c)}.`,
        };
    }
    return {
        prompt: `You pay ${fm(paid, c)} for the ${items[0].name}. How much change do you get? Type it.`,
        scene: { t: "shop", items, paid },
        answer: { k: "till", value: change },
        explain: `Change = what you pay − the price. ${fm(paid, c)} − ${fm(price, c)} = ${fm(change, c)}. You can also count up from ${fm(price, c)} to ${fm(paid, c)}.`,
    };
};

export const checkChangeGen: MoneyGen = (r, i, d, c) => {
    const items = shelf(r, c, 1, "medium");
    const price = items[0].price;
    const paid = payWith(c, price);
    const change = paid - price;
    let truth = (i + int(r, 0, 2)) % 3; // 0 right, 1 too little, 2 too much
    const delta = Math.max(c.step, Math.floor(change / 2 / c.step) * c.step);
    if (truth === 1 && change - delta < 0) truth = 2;
    const given = truth === 0 ? change : truth === 1 ? change - delta : change + delta;
    const rows = ["Yes, it is right", "No, it is too little", "No, it is too much"];
    return {
        prompt: `You pay ${fm(paid, c)} for the ${items[0].name} (${fm(price, c)}). The shopkeeper gives you this change. Is it right?`,
        scene: { t: "shop", items, paid, change: d === 1 ? undefined : (fewestCounts(given, c.denoms.map((x) => x.value)) ?? {}), changeText: d === 1 ? fm(given, c) : undefined },
        answer: { k: "choice", choices: rows.map((text) => ({ text })), correct: truth },
        explain: `You should get ${fm(paid, c)} − ${fm(price, c)} = ${fm(change, c)}. The shopkeeper gave ${fm(given, c)}, which is ${truth === 0 ? "right" : truth === 1 ? "too little" : "too much"}.`,
    };
};

// ---------- compare prices ----------
export const pricesGen: MoneyGen = (r, i, d, c) => {
    const kinds = d === 1 ? 4 : 5;
    const kind = (i + int(r, 0, kinds - 1)) % kinds;
    if (kind === 0 || kind === 1) {
        const items = shelf(r, c, 3, d === 3 ? "dear" : "medium", true);
        const sorted = [...items].sort((a, b) => a.price - b.price);
        const right = kind === 0 ? sorted[2] : sorted[0];
        return {
            prompt: kind === 0 ? "Which one costs the most?" : "Which one costs the least?",
            scene: { t: "shop", items },
            answer: { k: "choice", choices: items.map((x) => ({ text: `${x.emoji} ${x.name}` })), correct: items.indexOf(right) },
            explain: `${sorted.map((x) => `${x.name} ${fm(x.price, c)}`).join(" < ")}. The ${kind === 0 ? "most" : "least"} is the ${right.name}.`,
        };
    }
    if (kind === 2) {
        const item = shelf(r, c, 1, "medium")[0];
        const yes = r() < 0.5;
        const have = Math.max(c.step, item.price + (yes ? 1 : -1) * c.step * int(r, 1, 5));
        const can = have >= item.price;
        return {
            prompt: `You have ${fm(have, c)}. Can you buy the ${item.name} for ${fm(item.price, c)}?`,
            scene: { t: "shop", items: [item] },
            answer: { k: "choice", choices: [{ text: "Yes" }, { text: "No" }], correct: can ? 0 : 1 },
            explain: `${fm(have, c)} is ${can ? "enough" : "not enough"} for ${fm(item.price, c)}. ${can ? "You can buy it." : `You need ${fm(item.price - have, c)} more.`}`,
        };
    }
    if (kind === 3) {
        const a = priceIn(r, c, c.medium);
        let b = priceIn(r, c, c.medium);
        while (b === a) b = priceIn(r, c, c.medium);
        return {
            prompt: "Which is more money?",
            answer: { k: "choice", choices: [{ text: fm(a, c) }, { text: fm(b, c) }], correct: a > b ? 0 : 1 },
            explain: `${fm(Math.max(a, b), c)} is more than ${fm(Math.min(a, b), c)}.`,
        };
    }
    const items = shelf(r, c, 2, "dear", true).sort((x, y) => y.price - x.price);
    return {
        prompt: `How much more is the ${items[0].name} than the ${items[1].name}? Type it.`,
        scene: { t: "shop", items },
        answer: { k: "till", value: items[0].price - items[1].price },
        explain: `${fm(items[0].price, c)} − ${fm(items[1].price, c)} = ${fm(items[0].price - items[1].price, c)}.`,
    };
};

// ---------- budget: a picnic ----------
const SHELVES: { name: string; things: [string, string][]; lo: number; hi: number }[] = [
    { name: "Food", things: [["🥪", "sandwich"], ["🍕", "pizza slice"], ["🌭", "sausage roll"], ["🍙", "rice ball"]], lo: 3, hi: 9 },
    { name: "Drinks", things: [["🧃", "juice"], ["🥛", "milk"], ["🍋", "lemonade"], ["💧", "water"]], lo: 1, hi: 5 },
    { name: "Treats", things: [["🍪", "cookie"], ["🍦", "ice cream"], ["🍰", "cake"], ["🍎", "apple"]], lo: 1, hi: 6 },
];
export const budgetFor = (c: Currency) => 10 * c.unit;

export const picnicGen: MoneyGen = (r, _i, d, c) => {
    const budget = budgetFor(c);
    const half = c.unit / 2;
    const shelves = SHELVES.slice(0, d === 1 ? 2 : 3);
    let best: { groups: { name: string; items: PicnicItem[] }[] } | null = null;
    for (let tries = 0; tries < 200 && !best; tries++) {
        const groups = shelves.map((s, g) => {
            const things = shuffle(r, s.things).slice(0, 3);
            return {
                name: s.name,
                items: things.map(([emoji, name], k) => ({ id: `${g}${k}`, emoji, name, price: half * int(r, s.lo * 2 - 1, s.hi * 2 - 1) })),
            };
        });
        const cheapest = groups.reduce((s, g) => s + Math.min(...g.items.map((x) => x.price)), 0);
        const dearest = groups.reduce((s, g) => s + Math.max(...g.items.map((x) => x.price)), 0);
        let fit = 0;
        let all = 0;
        const walk = (g: number, sum: number) => {
            if (g === groups.length) {
                all++;
                if (sum <= budget) fit++;
                return;
            }
            for (const it of groups[g].items) walk(g + 1, sum + it.price);
        };
        walk(0, 0);
        if (cheapest <= budget && dearest > budget && fit / all <= (d === 1 ? 0.8 : 0.6)) best = { groups };
    }
    const groups =
        best?.groups ??
        shelves.map((s, g) => ({ name: s.name, items: s.things.slice(0, 3).map(([emoji, name], k) => ({ id: `${g}${k}`, emoji, name, price: half * (2 + k * 3 + g) })) }));
    const cheapest = groups.reduce((s, g) => s + Math.min(...g.items.map((x) => x.price)), 0);
    return {
        prompt: `You have ${fm(budget, c)} for a picnic. Choose one thing from each shelf. Do not spend more than ${fm(budget, c)}.`,
        answer: { k: "picnic", groups, budget },
        explain: `Add up the prices of one thing from each shelf. The total must be ${fm(budget, c)} or less. The cheapest picnic here costs ${fm(cheapest, c)}.`,
    };
};

// ---------- saving up ----------
export const savingGen: MoneyGen = (r, _i, d, c) => {
    const u = c.unit;
    const perWeek = u * (d === 1 ? pick(r, [1, 2]) : int(r, 2, 5));
    const have = u * int(r, 0, d === 1 ? 2 : 4);
    let weeks = int(r, 2, 6);
    let cost = have + perWeek * weeks;
    if (d >= 2) {
        // the last week only needs part of the money, so the answer is rounded up
        cost -= u * int(r, 1, Math.max(1, perWeek / u - 1));
        weeks = Math.ceil((cost - have) / perWeek);
    }
    const toy = pick(r, ["🧸 teddy bear", "🚲 bike", "🎮 game", "🚀 rocket kit", "🎸 guitar"]);
    const need = cost - have;
    return {
        prompt: `A ${toy.slice(3)} costs ${fm(cost, c)}. You have ${fm(have, c)}. You save ${fm(perWeek, c)} every week. How many weeks until you can buy it?`,
        scene: { t: "big", text: `${toy.slice(0, 2)} ${fm(cost, c)}` },
        answer: { k: "count", value: weeks, unit: "weeks" },
        explain: `You still need ${fm(cost, c)} − ${fm(have, c)} = ${fm(need, c)}. Each week you save ${fm(perWeek, c)}. ${fm(need, c)} ÷ ${fm(perWeek, c)}${need % perWeek ? ` is a bit more than ${weeks - 1}, so you need ${weeks} weeks` : ` = ${weeks} weeks`}.`,
    };
};

export const moneyGens: Record<string, MoneyGen> = {
    recognise: recogniseGen,
    count: countGen,
    make: makeGen,
    fewest: fewestGen,
    pay: payGen,
    change: changeGen,
    checkchange: checkChangeGen,
    prices: pricesGen,
    picnic: picnicGen,
    saving: savingGen,
};
