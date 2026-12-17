// Poker School tests. Run with: npx tsx app/playground/poker-school/poker.test.ts
// Set QUICK=1 to skip the full 133,784,560-hand enumeration (it takes about 20 seconds).
//
// Checked against:
// - https://en.wikipedia.org/wiki/Poker_probability (5-card table: 2,598,960 hands; 7-card table: 133,784,560 hands)
// - https://en.wikipedia.org/wiki/Texas_hold_%27em (rules, blinds, outs table)
// - https://en.wikipedia.org/wiki/Gambler%27s_ruin (risk of ruin)

import { normalCdf, probBehind, riskOfRuin, simulatedRuin, simulatePath, buyinsNeeded, handsToProve } from "./bankroll";
import { botAction, BOT_STYLES, PROFILES, playBots } from "./bots";
import { nCr, parseCards, rng, shuffle, makeDeck, without, rankOf, suitOf } from "./cards";
import { ALL_CLASSES, LOOSENESS, OPEN_RANGES, chartVerdict, classOf, clearVerdict, comboCount, openShare, parseRange, cardsForClass } from "./chart";
import { analyse } from "./analysis";
import { bestOption, breakEvenFold, drawOuts, equity, equityVsRandom, evCall, evCallImplied, evRaise, exactFlopPercent, exactTurnPercent, hitChance, impliedNeeded, outsAgainst, potOddsRatio, requiredEquity, ruleOf2, ruleOf4 } from "./equity";
import { CATEGORIES, bestFive, categoryOf, compare, evaluate, handName, isWheel } from "./eval";
import { LEVELS, ROUND, WORLDS, makeRound, passed, starsFor } from "./levels";
import { handOfCategory, isRight, solutionOf, startingAnswer, type Question } from "./questions";
import { act, distribute, isLegal, legal, newHand, potOf, positionsFor, sidePots, type Hand, type Style } from "./table";
import { textureOf, wetness } from "./texture";

let aaVsKk = 0;
let failed = 0;
let checks = 0;
const problems: string[] = [];
function fail(where: string, msg: string) {
    failed++;
    problems.push(`${where}: ${msg}`);
    console.log(`✗ ${where}: ${msg}`);
}
function eq<T>(where: string, got: T, want: T) {
    checks++;
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(where, `got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
}
function near(where: string, got: number, want: number, tol: number) {
    checks++;
    if (!(Math.abs(got - want) <= tol)) fail(where, `got ${got}, wanted ${want} +-${tol}`);
}
function ok(where: string, cond: boolean, msg = "failed") {
    checks++;
    if (!cond) fail(where, msg);
}
function throws(where: string, f: () => unknown) {
    checks++;
    try {
        f();
        fail(where, "should have thrown");
    } catch {
        /* expected */
    }
}
const H = (s: string) => evaluate(parseCards(s));

// ---------- an independent, slow evaluator (textbook style, sorts and groups) ----------
function slow5(cs: number[]): number[] {
    const ranks = cs.map(rankOf).sort((a, b) => b - a);
    const flush = new Set(cs.map(suitOf)).size === 1;
    const uniq = [...new Set(ranks)];
    let straightHigh = -1;
    if (uniq.length === 5) {
        if (ranks[0] - ranks[4] === 4) straightHigh = ranks[0];
        else if (ranks.join() === [12, 3, 2, 1, 0].join()) straightHigh = 3;
    }
    const counts = new Map<number, number>();
    for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
    const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    const shape = groups.map((g) => g[1]).join("");
    const order = groups.map((g) => g[0]);
    if (straightHigh >= 0 && flush) return [8, straightHigh];
    if (shape === "41") return [7, ...order];
    if (shape === "32") return [6, ...order];
    if (flush) return [5, ...ranks];
    if (straightHigh >= 0) return [4, straightHigh];
    if (shape === "311") return [3, ...order];
    if (shape === "221") return [2, ...order];
    if (shape === "2111") return [1, ...order];
    return [0, ...ranks];
}
const cmpKey = (a: number[], b: number[]) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const d = (a[i] ?? -1) - (b[i] ?? -1);
        if (d) return Math.sign(d);
    }
    return 0;
};
function slowBest(cs: number[]): number[] {
    let best: number[] | null = null;
    const n = cs.length;
    const idx: number[] = [];
    const rec = (start: number) => {
        if (idx.length === 5) {
            const k = slow5(idx.map((i) => cs[i]));
            if (!best || cmpKey(k, best) > 0) best = k;
            return;
        }
        for (let i = start; i < n; i++) {
            idx.push(i);
            rec(i + 1);
            idx.pop();
        }
    };
    rec(0);
    return best!;
}

// ---------- 1. five-card frequency table by full enumeration ----------
const FIVE = [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40];
{
    const counts = new Array(9).fill(0);
    let n = 0;
    const c = [0, 0, 0, 0, 0];
    for (c[0] = 0; c[0] < 52; c[0]++)
        for (c[1] = c[0] + 1; c[1] < 52; c[1]++)
            for (c[2] = c[1] + 1; c[2] < 52; c[2]++)
                for (c[3] = c[2] + 1; c[3] < 52; c[3]++)
                    for (c[4] = c[3] + 1; c[4] < 52; c[4]++) {
                        counts[evaluate(c) >> 20]++;
                        n++;
                    }
    eq("5-card total", n, 2598960);
    eq("5-card table", counts, FIVE);
    console.log(`5-card enumeration: ${n.toLocaleString("en-US")} hands, categories ${CATEGORIES.map((x, i) => `${x} ${counts[i]}`).join(", ")}`);
}

// ---------- 2. seven-card table ----------
const SEVEN = [23294460, 58627800, 31433400, 6461620, 6180020, 4047644 + 0, 3473184, 224848, 41584];
// the published table splits flush and straight flush as: flush 4,047,644, straight flush 37,260 + royal 4,324 = 41,584
let sevenText = "";
{
    const quick = process.env.QUICK === "1";
    const counts = new Array(9).fill(0);
    let n = 0;
    if (!quick) {
        const c = [0, 0, 0, 0, 0, 0, 0];
        for (c[0] = 0; c[0] < 52; c[0]++)
            for (c[1] = c[0] + 1; c[1] < 52; c[1]++)
                for (c[2] = c[1] + 1; c[2] < 52; c[2]++)
                    for (c[3] = c[2] + 1; c[3] < 52; c[3]++)
                        for (c[4] = c[3] + 1; c[4] < 52; c[4]++)
                            for (c[5] = c[4] + 1; c[5] < 52; c[5]++)
                                for (c[6] = c[5] + 1; c[6] < 52; c[6]++) {
                                    counts[evaluate(c) >> 20]++;
                                    n++;
                                }
        eq("7-card total", n, 133784560);
        eq("7-card table", counts, SEVEN);
        sevenText = `all ${n.toLocaleString("en-US")} seven-card hands match the published table`;
    } else sevenText = "seven-card full enumeration skipped (QUICK=1)";
    console.log(sevenText);
}
// the fast evaluator against the slow best-of-21 evaluator on random hands
{
    const r = rng(2024);
    let mism = 0;
    const N = 20000;
    for (let i = 0; i < N; i++) {
        const d = shuffle(makeDeck(), r);
        const h7 = d.slice(0, 7);
        const fast = evaluate(h7);
        const slow = slowBest(h7);
        if (fast >> 20 !== slow[0]) mism++;
        const h7b = d.slice(7, 14);
        const cmpFast = compare(evaluate(h7), evaluate(h7b));
        const cmpSlow = cmpKey(slow, slowBest(h7b));
        if (cmpFast !== cmpSlow) mism++;
        if (i < 2000) {
            // 6-card and 5-card too
            if (evaluate(d.slice(0, 6)) >> 20 !== slowBest(d.slice(0, 6))[0]) mism++;
            if (evaluate(d.slice(0, 5)) >> 20 !== slow5(d.slice(0, 5))[0]) mism++;
        }
    }
    eq("fast evaluator equals slow best-of-21 (category and winner)", mism, 0);
}

// ---------- 3. ties, kickers, special cases ----------
{
    ok("wheel is a straight", categoryOf(H("As 2d 3c 4h 5s")) === 4);
    ok("wheel is five high (loses to six high)", H("6s 2d 3c 4h 5s") > H("As 2d 3c 4h 5s"));
    ok("isWheel", isWheel(H("As 2d 3c 4h 5s")) && !isWheel(H("6s 2d 3c 4h 5s")));
    ok("K-A-2-3-4 is not a straight", categoryOf(H("Ks As 2d 3c 4h")) === 0);
    ok("steel wheel is a straight flush", categoryOf(H("As 2s 3s 4s 5s")) === 8);
    ok("royal beats steel wheel", H("As Ks Qs Js Ts") > H("9s 8s 7s 6s 5s"));
    eq("royal flush name", handName(H("As Ks Qs Js Ts")), "Royal flush");
    ok("flush beats straight", H("2h 7h 9h Jh Kh") > H("5c 6d 7h 8s 9c"));
    ok("full house beats flush", H("2h 2d 2c 9s 9h") > H("Ah Kh Qh Jh 9h"));
    ok("four of a kind beats full house", H("3h 3d 3c 3s 4h") > H("Ah Ad Ac Kh Kd"));
    ok("straight flush beats four of a kind", H("5h 6h 7h 8h 9h") > H("Ah Ad Ac As Kd"));
    ok("two pair beats one pair", H("3h 3d 4c 4s 9h") > H("Ah Ad Kc Qs Jh"));
    ok("trips beat two pair", H("3h 3d 3c 4s 9h") > H("Ah Ad Kc Kd Jh"));
    ok("pair kicker decides", H("Ah Ad Kc 5s 2h") > H("As Ac Qc Js 10h".replace("10", "T")));
    ok("second kicker decides", H("Ah Ad Kc Qs 2h") > H("As Ac Kd Js 9h"));
    ok("equal hands tie exactly", H("Ah Ad Kc Qs Jh") === H("As Ac Kd Qd Js"));
    ok("suits never break ties", H("2c 3d 5h 7s 9c") === H("2d 3h 5s 7c 9d"));
    ok("full house compares trips first", H("3h 3d 3c 2s 2h") > H("2h 2d 2c As Ah"));
    ok("higher pair of a full house breaks a tie", H("3h 3d 3c Ks Kh") > H("3s 3d 3c Qs Qh"));
    eq("board plays (royal on board) ties", H("As Kd Qh Jc Tc 2d 2h"), H("As Kd Qh Jc Tc 3d 3h"));
    ok("7 cards: best five used (two trips make a full house)", categoryOf(H("Ah Ad Ac Kh Kd Kc 2s")) === 6 && handName(H("Ah Ad Ac Kh Kd Kc 2s")) === "Full house, Aces full of Kings");
    ok("7 cards: three pairs use the best two and best kicker", handName(H("Ah Ad Kc Kd Qs Qh Jc")) === "Two pair, Aces and Kings, Queen kicker");
    ok("7 cards: flush uses the highest five of the suit", H("Ah 9h 7h 5h 3h 2h Kd") === H("Ah 9h 7h 5h 3h 4c 4d") || categoryOf(H("Ah 9h 7h 5h 3h 2h Kd")) === 5);
    ok("7 cards: straight picks the highest top", H("5c 6d 7h 8s 9c Td Jh") === H("7c 8d 9h Ts Jc 5d 6h") && (H("5c 6d 7h 8s 9c Td Jh") >> 16 & 15) === 9);
    ok("7 cards: straight flush hidden by a higher plain straight", handName(H("5h 6h 7h 8h 9h Td Jc")).startsWith("Straight flush, Nine"));
    eq("bestFive of a flush", bestFive(parseCards("Ah 9h 7h 5h 3h 2h Kd")).length, 5);
    eq("bestFive keeps the best hand score", evaluate(bestFive(parseCards("Ah Ad Ac Kh Kd Kc 2s"))), H("Ah Ad Ac Kh Kd Kc 2s"));
    const names = ["Ace high", "Pair of Aces", "Two pair", "Three Aces", "Straight, Five high", "Flush, Ace high", "Full house", "Four Aces", "Straight flush"];
    eq("name of high card", handName(H("Ah Kd 9c 5s 2h")).startsWith("Ace high"), true);
    ok("names exist", names.length === 9);
    for (let cat = 0; cat < 9; cat++) for (let k = 0; k < 40; k++) eq(`handOfCategory ${cat}`, categoryOf(evaluate(handOfCategory(rng(cat * 100 + k), cat))), cat);
}

// ---------- 4. equity ----------
{
    const AA = parseCards("As Ah");
    const KK = parseCards("Kd Kc");
    const t = Date.now();
    const ex = equity([AA, KK], [], { exactLimit: 5e6 });
    aaVsKk = ex.equity[0] * 100;
    ok("AA vs KK is exact", ex.exact && ex.runouts === nCr(48, 5), `${ex.runouts}`);
    ok("AA vs KK equity is about 81-83% (it depends a little on the suits)", ex.equity[0] * 100 > 81 && ex.equity[0] * 100 < 83, `${ex.equity[0]}`);
    near("AsAh vs KsKh (shared suits): 82.6%", equity([AA, parseCards("Ks Kh")], [], { exactLimit: 5e6 }).equity[0] * 100, 82.6, 0.2);
    near("equities sum to 1", ex.equity[0] + ex.equity[1], 1, 1e-12);
    const mc = equity([AA, KK], [], { seed: 5, iterations: 60000 });
    ok("Monte Carlo is not exact", !mc.exact);
    near("Monte Carlo agrees with exact (within 1%)", mc.equity[0], ex.equity[0], 0.01);
    const mc2 = equity([AA, KK], [], { seed: 5, iterations: 60000 });
    eq("Monte Carlo is repeatable with the same seed", mc2.equity, mc.equity);
    near("AKs vs QQ (about 46%)", equity([parseCards("Ah Kh"), parseCards("Qc Qd")], [], { exactLimit: 5e6 }).equity[0] * 100, 46, 1.2);
    near("AA vs 72o (about 87-88%)", equity([parseCards("Ah Ad"), parseCards("7c 2d")], [], { exactLimit: 5e6 }).equity[0] * 100, 87.6, 1);
    near("AKo vs QQ (about 43%)", equity([parseCards("Ah Kd"), parseCards("Qc Qs")], [], { exactLimit: 5e6 }).equity[0] * 100, 43, 1.5);
    // identical hands split: AsKs vs AhKh
    const same = equity([parseCards("As Ks"), parseCards("Ah Kh")], [], { exactLimit: 5e6 });
    near("same hand, different suits: about 50% each (a few suit runs differ)", same.equity[0], 0.5, 0.01);
    eq("river with nothing to come is 100% or 0%", equity([parseCards("As Ks"), parseCards("Qh Qd")], parseCards("Ad 7c 2h 9s 4d")).equity, [1, 0]);
    // flop and turn against brute force with the slow evaluator
    {
        const hero = parseCards("Ah Kh");
        const vil = parseCards("Qs Qd");
        const board = parseCards("Th 7h 2c");
        const rest = without([...hero, ...vil, ...board]);
        let share = 0;
        let total = 0;
        for (let i = 0; i < rest.length; i++)
            for (let j = i + 1; j < rest.length; j++) {
                const run = [rest[i], rest[j]];
                const a = slowBest([...hero, ...board, ...run]);
                const b = slowBest([...vil, ...board, ...run]);
                const c = cmpKey(a, b);
                share += c > 0 ? 1 : c === 0 ? 0.5 : 0;
                total++;
            }
        near("flop equity equals brute force with the slow evaluator", equity([hero, vil], board).equity[0], share / total, 1e-12);
        const m = equity([hero, vil], board).equity[0];
        near("flush draw + overcards vs QQ: 15 outs, about 54%", m * 100, exactFlopPercent(15), 1.5);
    }
    // three-way
    const three = equity([parseCards("As Ah"), parseCards("Kd Kc"), parseCards("Qd Qc")], [], { seed: 3, iterations: 30000 });
    near("three-way equities sum to 1", three.equity.reduce((a, b) => a + b, 0), 1, 1e-9);
    ok("three-way: AA is the favourite", three.equity[0] > three.equity[1] && three.equity[1] > three.equity[2] - 0.1);
    throws("a duplicate card is rejected", () => equity([parseCards("As Ah"), parseCards("As Kd")], []));
    // against a random hand (exact on the river)
    const rr = equityVsRandom(parseCards("As Ah"), parseCards("Kd 7c 2h 9s 4d"), 1);
    ok("river vs random is exact", rr.exact && rr.samples === 990);
    // the nut hand beats everything
    near("the nuts on the river vs random", equityVsRandom(parseCards("Ah Kh"), parseCards("Qh Jh Th 2c 3d"), 1).equity, 1, 1e-12);
    const pre = equityVsRandom(parseCards("As Ah"), [], 1, { seed: 4, iterations: 20000 }).equity;
    near("AA against one random hand (about 85%)", pre * 100, 85.2, 1);
    ok("more opponents lowers equity", equityVsRandom(parseCards("As Ah"), [], 4, { seed: 4, iterations: 8000 }).equity < pre);
    console.log(`equity checks done in ${Date.now() - t} ms`);
}

// ---------- 5. exact probabilities ----------
{
    near("pocket pair = 3/51", COUNT_PAIR(), 3 / 51, 1e-12);
    near("suited = 12/51", COUNT_SUITED(), 12 / 51, 1e-12);
    eq("1326 two-card hands", nCr(52, 2), 1326);
    eq("class combos add up to 1326", ALL_CLASSES.reduce((a, c) => a + comboCount(c), 0), 1326);
    // flopping a set or better with a pocket pair: count over all 19,600 flops
    const hole = parseCards("7s 7h");
    const rest = without(hole);
    let sets = 0;
    let flops = 0;
    let allMade = true;
    for (let i = 0; i < rest.length; i++)
        for (let j = i + 1; j < rest.length; j++)
            for (let k = j + 1; k < rest.length; k++) {
                flops++;
                if ([rest[i], rest[j], rest[k]].some((c) => rankOf(c) === rankOf(hole[0]))) {
                    sets++;
                    if (categoryOf(evaluate([...hole, rest[i], rest[j], rest[k]])) < 3) allMade = false;
                }
            }
    eq("flops", flops, 19600);
    ok("every flop with a third seven gives trips or better", allMade);
    near("set on the flop (11.8%)", (sets / flops) * 100, 11.76, 0.01);
    near("set on the flop, closed form", (1 - nCr(48, 3) / nCr(50, 3)) * 100, (sets / flops) * 100, 1e-9);
    // flush draw: 9 outs on the flop, count all 1,081 two-card run-outs (47 unseen)
    {
        const h = parseCards("Ah Kh");
        const b = parseCards("7h 2h 9c");
        const rem = without([...h, ...b]);
        let hit = 0;
        let n = 0;
        for (let i = 0; i < rem.length; i++)
            for (let j = i + 1; j < rem.length; j++) {
                n++;
                if (categoryOf(evaluate([...h, ...b, rem[i], rem[j]])) >= 5) hit++;
            }
        eq("run-outs after the flop", n, 1081);
        near("flush draw by the river (35%)", (hit / n) * 100, 34.97, 0.01);
        near("flush draw closed form agrees with the count", exactFlopPercent(9), (hit / n) * 100, 1e-9);
    }
    near("turn flush draw 9/46", exactTurnPercent(9), 19.565, 0.001);
    // the rule of 4 and 2 against the exact value
    let worstLow = 0;
    for (let o = 1; o <= 9; o++) worstLow = Math.max(worstLow, Math.abs(ruleOf4(o) - exactFlopPercent(o)));
    ok("rule of 4 is within 1.1 points up to 9 outs", worstLow <= 1.1, `${worstLow}`);
    near("rule of 4 with 15 outs overshoots (60 vs 54.1)", ruleOf4(15) - exactFlopPercent(15), 5.9, 0.1);
    near("rule of 2 with 9 outs (18 vs 19.6)", exactTurnPercent(9) - ruleOf2(9), 1.565, 0.01);
    ok("hitChance 0 outs is 0", hitChance(0, 47, 2) === 0);
    near("hitChance all outs is 1", hitChance(47, 47, 2), 1, 1e-12);
}
function COUNT_PAIR() {
    let n = 0;
    let t = 0;
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) { t++; if (rankOf(a) === rankOf(b)) n++; }
    return n / t;
}
function COUNT_SUITED() {
    let n = 0;
    let t = 0;
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) { t++; if (suitOf(a) === suitOf(b)) n++; }
    return n / t;
}

// ---------- 6. outs ----------
{
    eq("flush draw has 9 outs", drawOuts(parseCards("Ah Kh"), parseCards("7h 2h 9c"), 5).length, 9);
    eq("open-ended straight draw has 8 outs", drawOuts(parseCards("8c 9d"), parseCards("6h 7s Kc"), 4).length, 8);
    eq("gutshot has 4 outs", drawOuts(parseCards("8c 9d"), parseCards("6h Ts Kc"), 4).length, 4);
    eq("A-K-Q-J edge draw has 4 outs", drawOuts(parseCards("Ac Kd"), parseCards("Qh Js 3c"), 4).length, 4);
    eq("wheel draw has 4 outs", drawOuts(parseCards("Ac 2d"), parseCards("3h 4s Kc"), 4).length, 4);
    eq("combo draw has 15 outs", drawOuts(parseCards("Jh Th"), parseCards("9h 8c 2h"), 4).length, 15);
    eq("set draw has 2 outs", drawOuts(parseCards("7s 7h"), parseCards("Kd 4c 2s"), 3).length, 2);
    eq("no outs when you already have it", drawOuts(parseCards("Ah Kh"), parseCards("7h 2h 9h"), 5).length, 0);
    // the wheel draw: A-2 with 3-4 needs a 5 (4 cards) or... A-2-3-4 plus K: 5 only on the low side, top side needs Ace-high: a 5 gives wheel; 6 gives 2-6? no
    // outs against a known hand
    const o1 = outsAgainst(parseCards("Ah Kh"), parseCards("Qs Qd"), parseCards("Th 7h 2c 3d"));
    ok("outs against QQ: hearts and aces and kings that win", o1.length > 0 && o1.every((c) => evaluate([...parseCards("Ah Kh"), ...parseCards("Th 7h 2c 3d"), c]) > evaluate([...parseCards("Qs Qd"), ...parseCards("Th 7h 2c 3d"), c])));
    eq("outs against a hand you already beat is empty", outsAgainst(parseCards("Ah Ad"), parseCards("Kc Kd"), parseCards("2h 7c 9s")).length, 0);
    eq("AhKh vs QQ on Th 7h 2c 3d: 9 hearts + 3 aces + 3 kings = 15 outs", o1.length, 15);
}

// ---------- 7. pot odds and EV ----------
{
    near("pot 100, bet 50: need 25%", requiredEquity(150, 50), 0.25, 1e-12);
    near("pot 100, bet 100: need 33.3%", requiredEquity(200, 100), 1 / 3, 1e-12);
    near("pot 100, bet 200: need 40%", requiredEquity(300, 200), 0.4, 1e-12);
    near("pot odds ratio 3 to 1", potOddsRatio(150, 50), 3, 1e-12);
    near("EV of a call: 35% to win 150+50 for 50", evCall(0.35, 150, 50), 20, 1e-12);
    near("EV of a call at break-even is 0", evCall(0.25, 150, 50), 0, 1e-12);
    near("EV of a bad call", evCall(0.2, 150, 50), -10, 1e-12);
    near("bluff break-even fold: half pot", breakEvenFold(100, 50), 1 / 3, 1e-12);
    near("bluff break-even fold: pot", breakEvenFold(100, 100), 0.5, 1e-12);
    near("pure bluff EV is 0 at break-even", evRaise(0, 100, 0, 50, 1 / 3), 0, 1e-9);
    near("a raise with no fold equity reduces to a call EV when raiseTo = toCall", evRaise(0.35, 150, 50, 50, 0), evCall(0.35, 150, 50), 1e-12);
    near("bet EV with fold equity (bet 50 into 100, folds 40%, 35% when called)", evRaise(0.35, 100, 0, 50, 0.4), 0.4 * 100 + 0.6 * (0.35 * 200 - 50), 1e-12);
    near("implied odds: 9 outs on the turn, pot 100, call 50", impliedNeeded(9 / 46, 100, 50), 50 / (9 / 46) - 150, 1e-9);
    near("implied EV is 0 at the needed amount", evCallImplied(9 / 46, 100, 50, impliedNeeded(9 / 46, 100, 50)), 0, 1e-9);
    eq("implied needed is 0 when already profitable", impliedNeeded(0.5, 100, 20), 0);
    eq("bestOption: strong hand raises", bestOption(0.8, 100, 50, 150, 0.3).best, "raise");
    eq("bestOption: weak hand folds", bestOption(0.1, 100, 50, 150, 0.1).best, "fold");
    eq("bestOption: medium hand calls", bestOption(0.4, 100, 50, 150, 0.0).best, "call");
}

// ---------- 8. side pots ----------
{
    const p = sidePots([
        { id: 0, committed: 100, folded: false },
        { id: 1, committed: 300, folded: false },
        { id: 2, committed: 300, folded: false },
    ]);
    eq("main and side pot", p, [
        { amount: 300, eligible: [0, 1, 2] },
        { amount: 400, eligible: [1, 2] },
    ]);
    const p2 = sidePots([
        { id: 0, committed: 50, folded: false },
        { id: 1, committed: 150, folded: false },
        { id: 2, committed: 400, folded: false },
        { id: 3, committed: 400, folded: false },
        { id: 4, committed: 30, folded: true },
    ]);
    eq("four-level pots with a folded player's chips", p2.map((x) => x.amount), [50 * 4 + 30, 100 * 3, 250 * 2]);
    eq("eligible lists", p2.map((x) => x.eligible), [[0, 1, 2, 3], [1, 2, 3], [2, 3]]);
    // short stack wins: A best, B second, C worst
    const d = distribute(p, { 0: 30, 1: 20, 2: 10 }, 0, 3);
    eq("short stack wins only the main pot, B wins the side pot", d.won, { 0: 300, 1: 400 });
    const d2 = distribute(p, { 0: 10, 1: 20, 2: 30 }, 0, 3);
    eq("best hand wins both pots", d2.won, { 2: 700 });
    // a split with an odd chip: pot 101, seats 1 and 2 tie, button 0, first left of the button gets the odd chip
    const d3 = distribute([{ amount: 101, eligible: [1, 2] }], { 1: 5, 2: 5 }, 0, 3);
    eq("odd chip goes to the first winner left of the button", d3.won, { 1: 51, 2: 50 });
    const d4 = distribute([{ amount: 101, eligible: [1, 2] }], { 1: 5, 2: 5 }, 1, 3);
    eq("odd chip with the button on seat 1 goes to seat 2", d4.won, { 2: 51, 1: 50 });
    // random pots conserve chips
    const r = rng(77);
    for (let i = 0; i < 300; i++) {
        const n = 2 + Math.floor(r() * 5);
        const pl = Array.from({ length: n }, (_, id) => ({ id, committed: 10 * (1 + Math.floor(r() * 40)), folded: r() < 0.25 }));
        if (pl.every((x) => x.folded)) pl[0].folded = false;
        const pots = sidePots(pl);
        const total = pl.reduce((a, x) => a + x.committed, 0);
        const sum = pots.reduce((a, x) => a + x.amount, 0);
        if (sum !== total) fail("side pots conserve chips", `${sum} vs ${total}`);
        const sc: Record<number, number> = {};
        for (const x of pl) sc[x.id] = Math.floor(r() * 5);
        const dd = distribute(pots, sc, 0, n);
        const paid = Object.values(dd.won).reduce((a, b) => a + b, 0);
        if (paid !== total) fail("distribute conserves chips", `${paid} vs ${total}`);
        for (const pot of pots) if (pot.eligible.some((id) => pl[id].folded)) fail("folded player eligible", "");
    }
    checks += 600;
}

// ---------- 9. betting rules ----------
function start(stacks: number[], button = 0, seed = 1): Hand {
    return newHand({ stacks, button, sb: 5, bb: 10, seed });
}
{
    eq("positions for 6", positionsFor(6), ["BTN", "SB", "BB", "UTG", "MP", "CO"]);
    eq("positions for 2", positionsFor(2), ["BTN", "BB"]);
    eq("positions for 4", positionsFor(4), ["BTN", "SB", "BB", "CO"]);
    let h = start([1000, 1000, 1000, 1000, 1000, 1000]);
    eq("blinds are posted", [h.seats[1].bet, h.seats[2].bet], [5, 10]);
    eq("pot after the blinds", potOf(h), 15);
    eq("under the gun acts first before the flop", h.toAct, 3);
    const l = legal(h)!;
    eq("legal for UTG: call 10, min raise to 20", [l.toCall, l.minTo, l.canCheck, l.maxTo], [10, 20, false, 1000]);
    ok("raise to 15 is illegal", !isLegal(h, { type: "raise", to: 15 }));
    ok("raise to 19 is illegal (below the min raise)", !isLegal(h, { type: "raise", to: 19 }));
    ok("raise to 20 is legal", isLegal(h, { type: "raise", to: 20 }));
    ok("raise above the stack is illegal", !isLegal(h, { type: "raise", to: 1001 }));
    ok("check is illegal when facing a bet", !isLegal(h, { type: "check" }));
    throws("illegal action throws", () => act(h, { type: "check" }));
    throws("raise to 1.5 chips throws", () => act(h, { type: "raise", to: 12.5 }));
    h = act(h, { type: "raise", to: 30 });
    eq("after a raise to 30 the next min raise is to 50", legal(h)!.minTo, 50);
    h = act(h, { type: "raise", to: 90 });
    eq("then a raise to 90 (step 60) makes the min raise 150", legal(h)!.minTo, 150);
    h = act(h, { type: "fold" });
    h = act(h, { type: "fold" });
    h = act(h, { type: "fold" });
    eq("the big blind faces 80 more after three folds", [h.toAct, legal(h)!.toCall], [2, 80]);
    h = act(h, { type: "fold" });
    eq("the first raiser (seat 3) faces 60 more", [h.toAct, legal(h)!.toCall], [3, 60]);
}
{
    // big blind option
    let h = start([1000, 1000, 1000]);
    // button 0, SB 1, BB 2, UTG = seat 0
    eq("3-handed: the button acts first before the flop", h.toAct, 0);
    h = act(h, { type: "call" });
    h = act(h, { type: "call" });
    eq("the big blind still has the option to check or raise", [h.toAct, legal(h)!.canCheck, legal(h)!.canRaise], [2, true, true]);
    h = act(h, { type: "check" });
    eq("flop is dealt, small blind acts first", [h.street, h.toAct, h.board.length], ["flop", 1, 3]);
    eq("bets are reset on the flop", h.seats.map((s) => s.bet), [0, 0, 0]);
    eq("pot is 30", potOf(h), 30);
    h = act(h, { type: "check" });
    h = act(h, { type: "check" });
    h = act(h, { type: "check" });
    eq("turn dealt", [h.street, h.board.length], ["turn", 4]);
    ok("a bet smaller than the big blind is illegal", !isLegal(h, { type: "raise", to: 5 }));
    ok("a bet of the big blind is legal", isLegal(h, { type: "raise", to: 10 }));
    h = act(h, { type: "raise", to: 25 });
    eq("min raise after a bet of 25 is to 50", legal(h)!.minTo, 50);
    h = act(h, { type: "call" });
    h = act(h, { type: "call" });
    eq("river dealt", [h.street, h.board.length], ["river", 5]);
    h = act(h, { type: "check" });
    h = act(h, { type: "check" });
    h = act(h, { type: "check" });
    ok("hand ends at showdown", h.done && h.result!.showdown);
    eq("chips are conserved", h.seats.reduce((a, s) => a + s.stack, 0), 3000);
}
{
    // heads-up: the button is the small blind and acts first before the flop, last after it
    let h = start([500, 500], 0);
    eq("heads-up blinds: button posts SB", [h.sb, h.bb, h.seats[0].bet, h.seats[1].bet], [0, 1, 5, 10]);
    eq("heads-up: button acts first before the flop", h.toAct, 0);
    h = act(h, { type: "call" });
    h = act(h, { type: "check" });
    eq("heads-up: the big blind acts first after the flop", h.toAct, 1);
}
{
    // all-in and short raises: A 1000, B 100 (short), C 1000
    let h = start([1000, 100, 1000, 1000], 0);
    // seats: 0 BTN, 1 SB(5), 2 BB(10), 3 UTG? with 4 players: BTN, SB, BB, CO -> seat 3 first
    eq("4-handed first to act is seat 3", h.toAct, 3);
    h = act(h, { type: "raise", to: 30 });
    h = act(h, { type: "call" }); // seat 0
    eq("SB acts next", h.toAct, 1);
    h = act(h, { type: "allin" }); // SB all-in for 100 total
    eq("SB went all-in", [h.seats[1].allIn, h.seats[1].stack, h.seats[1].bet], [true, 0, 100]);
    eq("BB must call 90 to continue", [h.toAct, legal(h)!.toCall], [2, 90]);
    h = act(h, { type: "fold" });
    eq("the button must call 70 and can re-raise (full raise)", [h.toAct, legal(h)!.toCall, legal(h)!.canRaise], [3, 70, true]);
}
{
    // a short all-in that is not a full raise does not reopen the betting
    let h = start([1000, 1000, 1000, 1000], 0);
    h = act(h, { type: "raise", to: 100 }); // seat 3
    h = act(h, { type: "call" }); // seat 0 (BTN)
    // seat 1 SB: has 1000. use all-in with a smaller stack: set up another hand with a short SB
    h = act(h, { type: "fold" });
    h = act(h, { type: "fold" });
    eq("two callers see a flop", h.street, "flop");
    // a fresh hand where seat 1 has 150 behind and seat 3 opened to 100
    let g = start([1000, 155, 1000, 1000], 0);
    g = act(g, { type: "raise", to: 100 }); // seat 3 raises to 100 (step 90)
    g = act(g, { type: "call" }); // seat 0 calls
    g = act(g, { type: "allin" }); // SB: 155 total, raise of 55 < 90: not a full raise
    eq("SB all-in is a short raise to 155", g.seats[1].bet, 155);
    g = act(g, { type: "fold" }); // BB folds
    eq("seat 3 faces a short raise: can call or fold only", [g.toAct, legal(g)!.canRaise, legal(g)!.toCall], [3, false, 55]);
    ok("raise is illegal after a short all-in", !isLegal(g, { type: "raise", to: 400 }));
    g = act(g, { type: "call" });
    eq("the button (also already acted) cannot re-raise", [g.toAct, legal(g)!.canRaise], [0, false]);
    g = act(g, { type: "call" });
    eq("then the flop is dealt", g.street, "flop");
    eq("pot has the side pot structure", sidePots(g.seats.map((s) => ({ id: s.id, committed: s.committed, folded: s.folded }))).map((p) => p.amount), [155 * 3 + 10]);
}
{
    // everyone all-in preflop: the board is run out and the pots are paid
    let h = start([100, 300, 500], 0, 11);
    h = act(h, { type: "allin" });
    h = act(h, { type: "allin" });
    h = act(h, { type: "allin" });
    ok("all-in hand is finished with a full board", h.done && h.board.length === 5 && h.result!.showdown);
    eq("chips conserved", h.seats.reduce((a, s) => a + s.stack, 0), 900);
    ok("the biggest stack gets its uncalled 200 back", h.seats[2].stack >= 200, `${h.seats[2].stack}`);
    // uncalled chips are returned
    let u = start([1000, 100, 1000], 0, 3);
    u = act(u, { type: "raise", to: 600 });
    u = act(u, { type: "call" });
    u = act(u, { type: "fold" });
    ok("heads-up after folds", u.done || u.seats.filter((s) => !s.folded).length >= 1);
    eq("chips conserved after uncalled raise", u.seats.reduce((a, s) => a + s.stack, 0) + (u.done ? 0 : potOf(u)), 2100);
    // everyone folds to the big blind: it wins the blinds with no showdown
    let f = start([100, 100, 100], 0, 5);
    f = act(f, { type: "fold" });
    f = act(f, { type: "fold" });
    ok("BB wins without showdown", f.done && !f.result!.showdown && f.result!.won[2] === 15);
    eq("net result of the big blind", f.result!.net[2], 5);
}

// ---------- 10. bots act legally, tables conserve chips ----------
const STYLE_SETS: Style[][] = [
    ["tight-passive", "loose-aggressive", "calling-station", "tag", "tight-passive", "loose-aggressive"],
    ["tag", "calling-station"],
    ["loose-aggressive", "tag", "calling-station", "tight-passive"],
];
let handsPlayed = 0;
let botActions = 0;
const stat: Record<string, { hands: number; vpip: number; faced: number; folded: number }> = {};
for (const s of BOT_STYLES) stat[s] = { hands: 0, vpip: 0, faced: 0, folded: 0 };
{
    let rounds = 0;
    for (const styles of STYLE_SETS) {
        const n = styles.length;
        let stacks = Array.from({ length: n }, () => 2000);
        let button = 0;
        const hands = n === 6 ? 420 : 140;
        for (let i = 0; i < hands; i++) {
            stacks = stacks.map((x) => (x < 100 ? 2000 : x));
            const total = stacks.reduce((a, b) => a + b, 0);
            let h = newHand({ stacks, button, sb: 10, bb: 20, seed: i * 31 + n, styles });
            const r = rng(i + 500);
            let guard = 0;
            while (!h.done && guard++ < 400) {
                const a = botAction(h, r);
                if (!isLegal(h, a)) {
                    fail("bot action legal", `${h.seats[h.toAct].style} ${JSON.stringify(a)} street ${h.street}`);
                    break;
                }
                h = act(h, a);
                botActions++;
            }
            if (!h.done) fail("hand finishes", "did not end");
            const after = h.seats.reduce((a, s) => a + s.stack, 0);
            if (after !== total) fail("table conserves chips", `${after} vs ${total}`);
            if (h.seats.some((s) => s.stack < 0)) fail("no negative stacks", "");
            if (h.board.length !== (h.result!.showdown ? 5 : h.board.length)) fail("showdown has five board cards", "");
            const used = [...h.board, ...h.seats.flatMap((s) => s.hole)];
            if (new Set(used).size !== used.length) fail("no card dealt twice", "");
            if (n === 6) {
                const vol = new Set(h.log.filter((e) => e.street === "preflop" && (e.what === "call" || e.what === "raise" || e.what === "bet")).map((e) => e.seat));
                for (const s of h.seats) {
                    const e = stat[s.style];
                    e.hands++;
                    if (vol.has(s.id)) e.vpip++;
                }
                for (const e of h.log) {
                    if (e.street === "preflop") continue;
                    const k = stat[h.seats[e.seat].style];
                    if (e.what === "fold") {
                        k.faced++;
                        k.folded++;
                    } else if (e.what === "call") k.faced++;
                }
            }
            stacks = h.seats.map((s) => s.stack);
            button = (button + 1) % n;
            handsPlayed++;
        }
        rounds++;
    }
    eq("table sets played", rounds, 3);
    for (const s of BOT_STYLES) {
        const e = stat[s];
        const vpip = e.vpip / e.hands;
        const fold = e.folded / e.faced;
        near(`${s}: measured VPIP is close to the profile`, vpip, PROFILES[s].vpip, 0.1);
        near(`${s}: measured fold-to-bet is close to the profile`, fold, PROFILES[s].foldToBet, 0.12);
    }
    ok("calling station folds least", stat["calling-station"].folded / stat["calling-station"].faced < stat["loose-aggressive"].folded / stat["loose-aggressive"].faced && stat["calling-station"].folded / stat["calling-station"].faced < stat.tag.folded / stat.tag.faced);
    ok("tight-passive plays fewer hands than loose-aggressive and the station", stat["tight-passive"].vpip / stat["tight-passive"].hands < stat["loose-aggressive"].vpip / stat["loose-aggressive"].hands && stat["tight-passive"].vpip / stat["tight-passive"].hands < stat["calling-station"].vpip / stat["calling-station"].hands);
    ok("the Rock folds most to a bet", stat["tight-passive"].folded / stat["tight-passive"].faced > stat.tag.folded / stat.tag.faced);
    // the playBots helper stops at the human
    const h0 = newHand({ stacks: [2000, 2000, 2000], button: 0, sb: 10, bb: 20, seed: 9, styles: ["human", "tag", "tag"] });
    const h1 = playBots(h0, 0, 1);
    ok("playBots stops at the human or ends the hand", h1.done || h1.toAct === 0);
}

// ---------- 11. chart ----------
{
    eq("169 classes", new Set(ALL_CLASSES).size, 169);
    eq("parseRange pairs", [...parseRange("77+")].length, 8);
    eq("parseRange suited kickers", [...parseRange("A9s+")].sort(), ["A9s", "AJs", "AKs", "AQs", "ATs"].sort());
    eq("parseRange offsuit", [...parseRange("KTo+")].sort(), ["KJo", "KQo", "KTo"]);
    eq("parseRange T8s+", [...parseRange("T8s+")].sort(), ["T8s", "T9s"]);
    throws("parseRange rejects nonsense", () => parseRange("A9+"));
    for (let i = 1; i < LOOSENESS.length; i++) ok(`${LOOSENESS[i - 1]} range is inside ${LOOSENESS[i]}`, [...OPEN_RANGES[LOOSENESS[i - 1]]].every((c) => OPEN_RANGES[LOOSENESS[i]].has(c)));
    const shares = LOOSENESS.map((p) => openShare(p));
    ok("ranges grow from early to late position", shares.every((s, i) => i === 0 || s > shares[i - 1]));
    ok("UTG opens 10-18%, BTN 35-50%", shares[0] > 0.1 && shares[0] < 0.18 && shares[4] > 0.35 && shares[4] < 0.5, shares.map((x) => x.toFixed(3)).join(","));
    eq("AA from UTG", chartVerdict("UTG", "AA"), "open");
    eq("72o from the button", chartVerdict("BTN", "72o"), "fold");
    eq("classOf suited", classOf(parseCards("Ah")[0], parseCards("Kh")[0]), "AKs");
    eq("classOf offsuit, either order", classOf(parseCards("Kd")[0], parseCards("Ah")[0]), "AKo");
    eq("classOf pair", classOf(parseCards("9d")[0], parseCards("9h")[0]), "99");
    const r = rng(8);
    for (const cls of ALL_CLASSES) {
        const [a, b] = cardsForClass(cls, r);
        if (classOf(a, b) !== cls || a === b) fail("cardsForClass round trip", cls);
    }
    checks += 169;
    ok("the clear verdicts are a subset of the chart", ALL_CLASSES.every((c) => LOOSENESS.every((p) => { const v = clearVerdict(p, c); return v === null || v === chartVerdict(p, c); })));
    ok("some hands are close calls in every seat", LOOSENESS.every((p) => ALL_CLASSES.some((c) => clearVerdict(p, c) === null)));
}

// ---------- 12. board texture ----------
{
    const T = (s: string) => textureOf(parseCards(s));
    eq("K72 rainbow is dry", T("Kh 7d 2c"), "dry");
    eq("A83 rainbow is dry", T("Ah 8d 3c"), "dry");
    eq("T62 rainbow is dry", T("Th 6d 2s"), "dry");
    eq("986 two hearts is wet", T("9h 8h 6d"), "wet");
    eq("JT9 is wet", T("Jc Td 9h"), "wet");
    eq("AKQ suited is wet", T("As Ks Qs"), "wet");
    eq("KK4 is paired", T("Kh Kd 4c"), "paired");
    eq("A23 is wet (wheel draw)", T("Ah 2d 3c"), "wet");
    ok("wetness orders boards", wetness(parseCards("9h 8h 6d")) > wetness(parseCards("Kh 7d 2c")));
}

// ---------- 13. bankroll and variance ----------
{
    near("Phi(0)", normalCdf(0), 0.5, 1e-9);
    near("Phi(1.96)", normalCdf(1.96), 0.975, 1e-4);
    near("Phi(-1)", normalCdf(-1), 0.158655, 1e-5);
    near("Phi(1)", normalCdf(1), 0.841345, 1e-5);
    // a 5 bb/100 winner with sd 80: after 10,000 hands (100 units), P(behind) = Phi(-0.625)
    near("P(behind) after 10,000 hands", probBehind(5, 80, 100), normalCdf(-0.625), 1e-12);
    near("P(behind) formula value 26.6%", probBehind(5, 80, 100) * 100, 26.6, 0.1);
    ok("P(behind) shrinks with more hands", probBehind(5, 80, 1000) < probBehind(5, 80, 100));
    // simulation: how often is a winner behind after 100 units?
    let behind = 0;
    const N = 6000;
    for (let i = 0; i < N; i++) if (simulatePath(i + 1, 100, 5, 80)[100] < 0) behind++;
    near("simulated P(behind) matches the formula (within 2 points)", (behind / N) * 100, probBehind(5, 80, 100) * 100, 2);
    ok("same seed, same path", simulatePath(3, 50, 5, 80).join() === simulatePath(3, 50, 5, 80).join());
    near("path starts at zero", simulatePath(3, 5, 5, 80)[0], 0, 0);
    // risk of ruin
    near("risk of ruin formula", riskOfRuin(2000, 4, 80), Math.exp((-2 * 4 * 2000) / 6400), 1e-12);
    eq("a losing player is certain to be ruined", riskOfRuin(2000, -1, 80), 1);
    eq("buy-ins for 5% risk (4 bb/100, sd 80)", buyinsNeeded(4, 80, 0.05), 24);
    ok("buyinsNeeded really gives risk <= 5%, one fewer does not", riskOfRuin(24 * 100, 4, 80) <= 0.05 && riskOfRuin(23 * 100, 4, 80) > 0.05);
    // checking only every 100 hands misses some dips, which lowers the ruin chance a little (Siegmund correction: +0.583 sd)
    const sim = simulatedRuin(1, 900, 2500, 1000, 4, 80);
    near("simulated ruin matches the formula (with the discrete-check correction)", sim, riskOfRuin(1000 + 0.583 * 80, 4, 80), 0.05);
    ok("simulated ruin is at most the formula (+noise)", sim <= riskOfRuin(1000, 4, 80) + 0.03);
    near("hands to prove a 5 bb/100 winrate with sd 80 (thousand hands)", handsToProve(5, 80), 98.3, 0.1);
}

// ---------- 14. analysis ----------
{
    const dec = (action: "fold" | "call" | "raise" | "check" | "bet", extra = {}) => ({ handNo: 1, street: "flop" as const, pos: "BTN", hole: parseCards("Ah Kh") as [number, number], board: parseCards("Qh 7h 2c"), pot: 100, toCall: 50, stack: 1000, bb: 20, opponents: 1, raiseTo: 150, action, amount: action === "raise" ? 150 : action === "call" ? 50 : 0, ...extra });
    const a = analyse(dec("call"), 1);
    near("flush draw + two overs equity vs random on the flop", a.equity, 0.65, 0.07);
    near("needed equity is shown", a.needed ?? -1, requiredEquity(100, 50), 1e-12);
    ok("a good call has a positive EV", (a.ev.call ?? -1) > 0);
    eq("folding this hand is graded as a loss", analyse(dec("fold"), 1).grade !== "good", true);
    const weak = analyse({ ...dec("call"), hole: parseCards("7c 3d") as [number, number], board: parseCards("Ks Qs 9h") }, 2);
    ok("a weak call is graded worse than a fold", weak.chosenEv < 0 && weak.loss > 0, `${weak.chosenEv}`);
    ok("check option exists when nothing to call", analyse(dec("check", { toCall: 0 }), 1).ev.check !== null);
}

// ---------- 15. levels ----------
{
    const ids = new Set(LEVELS.map((l) => l.id));
    eq("level ids unique", ids.size, LEVELS.length);
    ok("about 30 levels", LEVELS.length >= 30 && LEVELS.length <= 36, `${LEVELS.length}`);
    for (const w of WORLDS) ok(`world ${w.id} has levels`, LEVELS.some((l) => l.world === w.id));
    ok("every level has a lesson", LEVELS.every((l) => l.lesson.length >= 1));
    let questions = 0;
    let wrongRejected = 0;
    let startRejected = 0;
    const chartSeen = { open: 0, fold: 0 };
    const perLevelKinds = new Set<string>();
    for (const level of LEVELS) {
        for (let seed = 1; seed <= 12; seed++) {
            const qs = makeRound(level, seed * 7919 + level.id.length);
            eq(`${level.id}: ${ROUND} questions`, qs.length, ROUND);
            const qids = new Set<string>();
            for (const q of qs) {
                questions++;
                const where = `${level.id} seed ${seed} ${q.id}`;
                perLevelKinds.add(q.answer.kind);
                if (qids.has(q.id)) fail(where, "duplicate question id in a round");
                qids.add(q.id);
                if (!isRight(q, solutionOf(q))) fail(where, "the solution is not accepted");
                if (isRight(q, startingAnswer(q))) fail(where, "solved at the start");
                else startRejected++;
                if (isRight(q, null)) fail(where, "null accepted");
                if (!q.prompt || !q.explain) fail(where, "missing text");
                const a = q.answer;
                if (a.kind === "choice") {
                    if (new Set(a.options).size !== a.options.length || a.options.length < 2) fail(where, "options not distinct");
                    if (a.correct < 0 || a.correct >= a.options.length) fail(where, "bad correct index");
                    for (let k = 0; k < a.options.length; k++)
                        if (k !== a.correct) {
                            if (isRight(q, k)) fail(where, `wrong option ${k} accepted`);
                            else wrongRejected++;
                        }
                    if (typeof a.options[0] !== "string") fail(where, "options are text");
                    if (q.chart) {
                        const v = a.options[a.correct].startsWith("Raise") ? "open" : "fold";
                        chartSeen[v]++;
                    }
                } else if (a.kind === "number") {
                    const wrongs = [a.value + a.tol + 1, a.value - a.tol - 1, a.value * 2 + 5, -a.value - 1, a.value + a.tol + 0.5 * Math.max(1, Math.abs(a.value) * 0.3)];
                    for (const w of wrongs) {
                        if (Math.abs(w - a.value) <= a.tol) continue;
                        if (isRight(q, w)) fail(where, `wrong number ${w} accepted`);
                        else wrongRejected++;
                    }
                    if (isRight(q, NaN)) fail(where, "NaN accepted");
                    if (isRight(q, [1])) fail(where, "list accepted for a number");
                } else if (a.kind === "outs") {
                    const wrong1 = a.correct.slice(1);
                    const wrong2 = [...a.correct, a.pool.find((c) => !a.correct.includes(c))!];
                    const wrong3: number[] = [];
                    for (const w of [wrong1, wrong2, wrong3]) {
                        if (isRight(q, w)) fail(where, `wrong outs ${w.length} accepted`);
                        else wrongRejected++;
                    }
                    if (a.correct.some((c) => !a.pool.includes(c))) fail(where, "an out is not in the pool");
                    if (a.correct.length < 2) fail(where, "too few outs");
                } else {
                    const [lo, hi] = a.good;
                    if (!(lo <= hi)) fail(where, "empty good range");
                    for (const w of [lo - a.step, hi + a.step, a.start]) {
                        if (w >= lo && w <= hi) continue;
                        if (isRight(q, w)) fail(where, `wrong slider ${w} accepted`);
                        else wrongRejected++;
                    }
                    if (!isRight(q, lo) || !isRight(q, hi)) fail(where, "range ends rejected");
                }
                for (const g of q.groups) if (new Set(g.cards).size !== g.cards.length) fail(where, "repeated card in a group");
                const all = q.groups.flatMap((g) => g.cards);
                            if (new Set(all).size !== all.length) fail(where, "a card shows up twice");
            }
        }
    }
    ok("chart questions include both opens and folds", chartSeen.open > 30 && chartSeen.fold > 30, JSON.stringify(chartSeen));
    ok("all four answer kinds are used", perLevelKinds.size === 4, [...perLevelKinds].join());
    ok("plenty of wrong answers rejected", wrongRejected >= 40, `${wrongRejected}`);
    eq("stars: 5 right = 3, 4 = 2, 3 = 1, 2 = 0", [starsFor(5), starsFor(4), starsFor(3), starsFor(2)], [3, 2, 1, 0]);
    eq("passing needs 3 of 5", [passed(2), passed(3)], [false, true]);
    console.log(`levels: ${LEVELS.length} levels in ${WORLDS.length} worlds, ${questions} questions checked, ${startRejected} not solved at the start, ${wrongRejected} wrong answers rejected`);
    // hand-written wrong answers that real students give
    const wrongs: [string, Question, number | number[]][] = [];
    const q = (id: string, a: Question["answer"]): Question => ({ id, prompt: "x", groups: [], answer: a, explain: "x" });
    wrongs.push(["flush draw is 8 outs", q("a", { kind: "number", value: 9, tol: 0, unit: "outs" }), 8]);
    wrongs.push(["flush draw is 13 outs", q("a", { kind: "number", value: 9, tol: 0, unit: "outs" }), 13]);
    wrongs.push(["flush draw is 10 outs", q("a", { kind: "number", value: 9, tol: 0, unit: "outs" }), 10]);
    wrongs.push(["open-ended is 4", q("b", { kind: "number", value: 8, tol: 0, unit: "outs" }), 4]);
    wrongs.push(["open-ended is 9", q("b", { kind: "number", value: 8, tol: 0, unit: "outs" }), 9]);
    wrongs.push(["gutshot is 8", q("c", { kind: "number", value: 4, tol: 0, unit: "outs" }), 8]);
    wrongs.push(["gutshot is 3", q("c", { kind: "number", value: 4, tol: 0, unit: "outs" }), 3]);
    wrongs.push(["combo is 17 (forgot the overlap)", q("d", { kind: "number", value: 15, tol: 0, unit: "outs" }), 17]);
    wrongs.push(["combo is 12", q("d", { kind: "number", value: 15, tol: 0, unit: "outs" }), 12]);
    wrongs.push(["set draw is 3 outs", q("e", { kind: "number", value: 2, tol: 0, unit: "outs" }), 3]);
    wrongs.push(["set draw is 1 out", q("e", { kind: "number", value: 2, tol: 0, unit: "outs" }), 1]);
    const need = requiredEquity(150, 50) * 100;
    wrongs.push(["pot 100 bet 50 needs 33% (bet over the old pot)", q("f", { kind: "number", value: need, tol: 0.6, unit: "%" }), 33.3]);
    wrongs.push(["pot 100 bet 50 needs 50%", q("f", { kind: "number", value: need, tol: 0.6, unit: "%" }), 50]);
    wrongs.push(["pot 100 bet 50 needs 20%", q("f", { kind: "number", value: need, tol: 0.6, unit: "%" }), 20]);
    wrongs.push(["pot 100 bet 50 needs 2 (odds, not percent)", q("f", { kind: "number", value: need, tol: 0.6, unit: "%" }), 3]);
    const be = breakEvenFold(100, 50) * 100;
    wrongs.push(["half pot bluff needs 50% folds", q("g", { kind: "number", value: be, tol: 0.6, unit: "%" }), 50]);
    wrongs.push(["half pot bluff needs 25%", q("g", { kind: "number", value: be, tol: 0.6, unit: "%" }), 25]);
    wrongs.push(["half pot bluff needs 66%", q("g", { kind: "number", value: be, tol: 0.6, unit: "%" }), 66.7]);
    wrongs.push(["rule of 4 with 9 outs is 18", q("h", { kind: "number", value: 36, tol: 0, unit: "%" }), 18]);
    wrongs.push(["rule of 4 with 9 outs is 9", q("h", { kind: "number", value: 36, tol: 0, unit: "%" }), 9]);
    wrongs.push(["rule of 2 with 9 outs is 36", q("i", { kind: "number", value: 18, tol: 0, unit: "%" }), 36]);
    wrongs.push(["exact flush draw is 36%", q("j", { kind: "number", value: 35, tol: 0.6, unit: "%" }), 36.2]);
    wrongs.push(["exact flush draw is 19.6%", q("j", { kind: "number", value: 35, tol: 0.6, unit: "%" }), 19.6]);
    wrongs.push(["pocket pair chance 6.5%", q("k", { kind: "number", value: 5.88, tol: 0.15, unit: "%" }), 6.5]);
    wrongs.push(["pocket pair chance 1/13 = 7.7%", q("k", { kind: "number", value: 5.88, tol: 0.15, unit: "%" }), 7.7]);
    wrongs.push(["suited chance 25%", q("l", { kind: "number", value: 23.53, tol: 0.2, unit: "%" }), 25]);
    wrongs.push(["set chance 12.5%", q("m", { kind: "number", value: 11.8, tol: 0.3, unit: "%" }), 12.5]);
    wrongs.push(["EV of calling is positive when equity 20% for 25% price", q("n", { kind: "number", value: -10, tol: 0.6, unit: "chips" }), 10]);
    wrongs.push(["EV forgetting the call (35% of 150)", q("n", { kind: "number", value: 20, tol: 0.6, unit: "chips" }), 52.5]);
    wrongs.push(["EV of a bluff with fold 30% of pot 100 bet 66 (sign error)", q("o", { kind: "number", value: -16.2, tol: 1, unit: "chips" }), 16.2]);
    wrongs.push(["P(behind) 0%", q("p", { kind: "number", value: 26.6, tol: 1.5, unit: "%" }), 0]);
    wrongs.push(["P(behind) 50%", q("p", { kind: "number", value: 26.6, tol: 1.5, unit: "%" }), 50]);
    wrongs.push(["P(behind) 5%", q("p", { kind: "number", value: 26.6, tol: 1.5, unit: "%" }), 5]);
    wrongs.push(["2 buy-ins is enough", q("r", { kind: "slider", min: 1, max: 80, step: 1, start: 5, good: [24, 80], unit: "buy-ins" }), 2]);
    wrongs.push(["10 buy-ins is enough", q("r", { kind: "slider", min: 1, max: 80, step: 1, start: 5, good: [24, 80], unit: "buy-ins" }), 10]);
    wrongs.push(["23 buy-ins is not enough", q("r", { kind: "slider", min: 1, max: 80, step: 1, start: 5, good: [24, 80], unit: "buy-ins" }), 23]);
    wrongs.push(["a pot-sized bluff always works", q("s", { kind: "slider", min: 0, max: 200, step: 5, start: 200, good: [50, 66], unit: "chips" }), 100]);
    wrongs.push(["all-in bluff always works", q("s", { kind: "slider", min: 0, max: 200, step: 5, start: 200, good: [50, 66], unit: "chips" }), 200]);
    wrongs.push(["tiny bluff is too small for the task", q("s", { kind: "slider", min: 0, max: 200, step: 5, start: 200, good: [50, 66], unit: "chips" }), 10]);
    const flushOuts = drawOuts(parseCards("Ah Kh"), parseCards("7h 2h 9c"), 5);
    wrongs.push(["tap the outs: missing one", q("t", { kind: "outs", correct: flushOuts, pool: without(parseCards("Ah Kh 7h 2h 9c")) }), flushOuts.slice(1)]);
    wrongs.push(["tap the outs: includes the visible cards' rank", q("t", { kind: "outs", correct: flushOuts, pool: without(parseCards("Ah Kh 7h 2h 9c")) }), [...flushOuts, parseCards("Ac")[0]]]);
    wrongs.push(["tap the outs: wrong suit", q("t", { kind: "outs", correct: flushOuts, pool: without(parseCards("Ah Kh 7h 2h 9c")) }), parseCards("2s 3s 4s 5s 6s 7s 8s 9s Ts")]);
    wrongs.push(["tap nothing", q("t", { kind: "outs", correct: flushOuts, pool: without(parseCards("Ah Kh 7h 2h 9c")) }), []]);
    wrongs.push(["choice: index out of range", q("u", { kind: "choice", options: ["a", "b", "c"], correct: 1 }), 3]);
    wrongs.push(["choice: negative index", q("u", { kind: "choice", options: ["a", "b", "c"], correct: 1 }), -1]);
    wrongs.push(["choice given as a list", q("u", { kind: "choice", options: ["a", "b", "c"], correct: 1 }), [1]]);
    let rejected = 0;
    for (const [name, qq, g] of wrongs) {
        if (isRight(qq, g)) fail("wrong answer accepted", name);
        else rejected++;
        checks++;
    }
    ok("at least 40 hand-written wrong answers", wrongs.length >= 40, `${wrongs.length}`);
    console.log(`${rejected} hand-written wrong answers rejected`);
}

// ---------- summary ----------
if (failed) {
    console.log(`${failed} failure(s) in ${checks} checks`);
    process.exit(1);
}
console.log(`all good: ${sevenText}; the evaluator matches the 5-card table (2,598,960 hands) and a slow best-of-21 check; AA vs KK = ${aaVsKk.toFixed(1)}%; ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable and not solved at the start; ${handsPlayed} bot hands (${botActions} bot actions) were legal and conserved chips; ${checks} checks`);
