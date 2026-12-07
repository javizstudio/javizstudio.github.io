// Game Theory Gym: the pure engine. No React in here, so it can be tested with `npx tsx`.
// Bimatrix games, best responses, Nash equilibria, dominance, game trees, the repeated prisoner's dilemma,
// adaptive bots, auctions and group games.

export type Rng = () => number;

/** A small seeded random number generator: the same seed always gives the same numbers */
export function mulberry32(seed: number): Rng {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ---------------------------------------------------------------- bimatrix games

export type Game = { name: string; rows: string[]; cols: string[]; a: number[][]; b: number[][] };

/** cells[r][c] = [row player's payoff, column player's payoff] */
export function makeGame(name: string, rows: string[], cols: string[], cells: [number, number][][]): Game {
    return { name, rows, cols, a: cells.map((r) => r.map((c) => c[0])), b: cells.map((r) => r.map((c) => c[1])) };
}

/** Rows that are a best reply to column c (ties all count) */
export function bestRows(g: Game, c: number): number[] {
    const m = Math.max(...g.a.map((r) => r[c]));
    return g.a.map((r, i) => (r[c] === m ? i : -1)).filter((i) => i >= 0);
}
/** Columns that are a best reply to row r (ties all count) */
export function bestCols(g: Game, r: number): number[] {
    const m = Math.max(...g.b[r]);
    return g.b[r].map((v, j) => (v === m ? j : -1)).filter((j) => j >= 0);
}
/** Which payoff numbers get the "best reply" underline: row[r][c] for the row player, col[r][c] for the column player */
export function bestReplyMarks(g: Game): { row: boolean[][]; col: boolean[][] } {
    const row = g.a.map((r) => r.map(() => false));
    const col = g.a.map((r) => r.map(() => false));
    for (let c = 0; c < g.cols.length; c++) for (const r of bestRows(g, c)) row[r][c] = true;
    for (let r = 0; r < g.rows.length; r++) for (const c of bestCols(g, r)) col[r][c] = true;
    return { row, col };
}
/** Pure-strategy Nash equilibria: cells where both numbers are underlined */
export function pureNash(g: Game): [number, number][] {
    const m = bestReplyMarks(g);
    const out: [number, number][] = [];
    for (let r = 0; r < g.rows.length; r++) for (let c = 0; c < g.cols.length; c++) if (m.row[r][c] && m.col[r][c]) out.push([r, c]);
    return out;
}
/** Expected payoffs when the row player mixes x and the column player mixes y */
export function expectedPayoff(g: Game, x: number[], y: number[]): [number, number] {
    let u = 0;
    let v = 0;
    for (let i = 0; i < x.length; i++)
        for (let j = 0; j < y.length; j++) {
            u += x[i] * y[j] * g.a[i][j];
            v += x[i] * y[j] * g.b[i][j];
        }
    return [u, v];
}
/** The mix p (chance the row player plays row 0) that leaves the column player indifferent, and q (chance of column 0) for the row player */
export function mixed2x2(g: Game): { p: number; q: number } | null {
    const { a, b } = g;
    const dp = b[0][0] - b[1][0] - b[0][1] + b[1][1];
    const dq = a[0][0] - a[0][1] - a[1][0] + a[1][1];
    if (dp === 0 || dq === 0) return null;
    const p = (b[1][1] - b[1][0]) / dp;
    const q = (a[1][1] - a[0][1]) / dq;
    if (p <= 0 || p >= 1 || q <= 0 || q >= 1) return null;
    return { p, q };
}

/** Solve M z = r by Gaussian elimination with partial pivoting. Returns null if the system is singular. */
export function solveLinear(M: number[][], r: number[]): number[] | null {
    const n = r.length;
    const A = M.map((row, i) => [...row, r[i]]);
    for (let c = 0; c < n; c++) {
        let p = c;
        for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
        if (Math.abs(A[p][c]) < 1e-12) return null;
        [A[c], A[p]] = [A[p], A[c]];
        for (let i = 0; i < n; i++) {
            if (i === c) continue;
            const f = A[i][c] / A[c][c];
            for (let k = c; k <= n; k++) A[i][k] -= f * A[c][k];
        }
    }
    return A.map((row, i) => row[n] / row[i]);
}

function subsets(n: number, k: number): number[][] {
    const out: number[][] = [];
    const go = (start: number, cur: number[]) => {
        if (cur.length === k) return void out.push([...cur]);
        for (let i = start; i < n; i++) go(i + 1, [...cur, i]);
    };
    go(0, []);
    return out;
}

/** All Nash equilibria (pure and mixed) where both players use supports of the same size. Fine for non-degenerate small games. */
export function supportEnumeration(g: Game): { x: number[]; y: number[] }[] {
    const nr = g.rows.length;
    const nc = g.cols.length;
    const out: { x: number[]; y: number[] }[] = [];
    for (let k = 1; k <= Math.min(nr, nc); k++)
        for (const I of subsets(nr, k))
            for (const J of subsets(nc, k)) {
                // y over J makes every row in I earn the same v: sum_j a[i][j] y_j - v = 0, sum y = 1
                const My = I.map((i) => [...J.map((j) => g.a[i][j]), -1]);
                My.push([...J.map(() => 1), 0]);
                const sy = solveLinear(My, [...I.map(() => 0), 1]);
                const Mx = J.map((j) => [...I.map((i) => g.b[i][j]), -1]);
                Mx.push([...I.map(() => 1), 0]);
                const sx = solveLinear(Mx, [...J.map(() => 0), 1]);
                if (!sy || !sx) continue;
                const y = new Array(nc).fill(0);
                const x = new Array(nr).fill(0);
                J.forEach((j, t) => (y[j] = sy[t]));
                I.forEach((i, t) => (x[i] = sx[t]));
                if (y.some((v) => v < -1e-9) || x.some((v) => v < -1e-9)) continue;
                const [u, w] = expectedPayoff(g, x, y);
                let ok = true;
                for (let i = 0; i < nr; i++) if (expectedPayoff(g, unit(nr, i), y)[0] > u + 1e-9) ok = false;
                for (let j = 0; j < nc; j++) if (expectedPayoff(g, x, unit(nc, j))[1] > w + 1e-9) ok = false;
                if (ok) out.push({ x, y });
            }
    return out;
}
const unit = (n: number, i: number) => Array.from({ length: n }, (_, k) => (k === i ? 1 : 0));

// ---------------------------------------------------------------- strict dominance

/** Does strategy t strictly beat strategy s against every surviving move of the other player? who 0 = rows, 1 = columns */
export function dominator(g: Game, who: 0 | 1, s: number, rows: number[], cols: number[]): number {
    const pay = (mine: number, theirs: number) => (who === 0 ? g.a[mine][theirs] : g.b[theirs][mine]);
    const mineAlive = who === 0 ? rows : cols;
    const theirsAlive = who === 0 ? cols : rows;
    for (const t of mineAlive) if (t !== s && theirsAlive.every((o) => pay(t, o) > pay(s, o))) return t;
    return -1;
}
/** When s is NOT dominated: an opposing move against which s is a best reply (nothing else beats it there) */
export function whyNotDominated(g: Game, who: 0 | 1, s: number, rows: number[], cols: number[]): { against: number; best: number } | null {
    const pay = (mine: number, theirs: number) => (who === 0 ? g.a[mine][theirs] : g.b[theirs][mine]);
    const mineAlive = who === 0 ? rows : cols;
    const theirsAlive = who === 0 ? cols : rows;
    for (const o of theirsAlive) if (mineAlive.every((t) => pay(s, o) >= pay(t, o))) return { against: o, best: pay(s, o) };
    return null;
}
export type Elimination = { who: 0 | 1; s: number; by: number };
/** Iterated elimination of strictly dominated strategies. Returns the steps in a fixed order and what survives. */
export function iterateDominance(g: Game): { steps: Elimination[]; rows: number[]; cols: number[] } {
    let rows = g.rows.map((_, i) => i);
    let cols = g.cols.map((_, i) => i);
    const steps: Elimination[] = [];
    for (;;) {
        let found: Elimination | null = null;
        for (const s of rows) {
            const by = dominator(g, 0, s, rows, cols);
            if (by >= 0) {
                found = { who: 0, s, by };
                break;
            }
        }
        if (!found)
            for (const s of cols) {
                const by = dominator(g, 1, s, rows, cols);
                if (by >= 0) {
                    found = { who: 1, s, by };
                    break;
                }
            }
        if (!found) return { steps, rows, cols };
        steps.push(found);
        if (found.who === 0) rows = rows.filter((r) => r !== found!.s);
        else cols = cols.filter((c) => c !== found!.s);
    }
}

// ---------------------------------------------------------------- game trees

export type Leaf = { kind: "leaf"; pay: [number, number] };
export type Decision = { kind: "move"; id: string; player: 0 | 1; moves: { label: string; to: TNode }[] };
export type TNode = Leaf | Decision;
export const leaf = (a: number, b: number): Leaf => ({ kind: "leaf", pay: [a, b] });
export const decide = (id: string, player: 0 | 1, moves: [string, TNode][]): Decision => ({ kind: "move", id, player, moves: moves.map(([label, to]) => ({ label, to })) });

/** Backward induction: the payoffs reached with best play, and the chosen move at every decision node */
export function solveTree(n: TNode, choice: Record<string, number> = {}): { value: [number, number]; choice: Record<string, number> } {
    if (n.kind === "leaf") return { value: n.pay, choice };
    const vals = n.moves.map((m) => solveTree(m.to, choice).value);
    let best = 0;
    vals.forEach((v, i) => {
        if (v[n.player] > vals[best][n.player]) best = i;
    });
    choice[n.id] = best;
    return { value: vals[best], choice };
}
/** The payoffs you get from each move at node n if everybody plays best from there on */
export function moveValues(n: Decision): [number, number][] {
    return n.moves.map((m) => solveTree(m.to).value);
}
/** Decision nodes whose decision nodes below are all in `done`, and that are not done themselves */
export function readyNodes(root: TNode, done: Set<string>): string[] {
    const out: string[] = [];
    const walk = (n: TNode) => {
        if (n.kind === "leaf") return;
        n.moves.forEach((m) => walk(m.to));
        const below = decisions(n).slice(1);
        if (!done.has(n.id) && below.every((d) => done.has(d.id))) out.push(n.id);
    };
    walk(root);
    return out;
}
export function decisions(n: TNode): Decision[] {
    return n.kind === "leaf" ? [] : [n, ...n.moves.flatMap((m) => decisions(m.to))];
}
export type Placed = { node: TNode; depth: number; row: number; parent?: { node: Decision; move: number } };
/** Left-to-right layout: depth is the column, leaves take consecutive rows, parents sit in the middle of their children */
export function layoutTree(root: TNode): { placed: Placed[]; depth: number; rows: number } {
    const placed: Placed[] = [];
    let next = 0;
    let maxDepth = 0;
    const walk = (n: TNode, depth: number, parent?: Placed["parent"]): number => {
        maxDepth = Math.max(maxDepth, depth);
        let row: number;
        const idx = placed.length;
        placed.push({ node: n, depth, row: 0, parent });
        if (n.kind === "leaf") row = next++;
        else {
            const rs = n.moves.map((m, i) => walk(m.to, depth + 1, { node: n, move: i }));
            row = (Math.min(...rs) + Math.max(...rs)) / 2;
        }
        placed[idx].row = row;
        return row;
    };
    walk(root, 0);
    return { placed, depth: maxDepth, rows: next };
}

// ---------------------------------------------------------------- repeated prisoner's dilemma

export type Move = "C" | "D";
export const PD = { T: 5, R: 3, P: 1, S: 0 } as const;
export const pdPay = (me: Move, them: Move): number => (me === "C" ? (them === "C" ? PD.R : PD.S) : them === "C" ? PD.T : PD.P);
export type History = { mine: Move[]; theirs: Move[] };
export type Strategy = { id: string; name: string; blurb: string; play: (h: History, rng: Rng) => Move };

const last = <T,>(a: T[]): T => a[a.length - 1];
export const BOTS: Strategy[] = [
    { id: "allc", name: "Always Cooperate", blurb: "Cooperates every round, whatever you do.", play: () => "C" },
    { id: "alld", name: "Always Defect", blurb: "Defects every round, whatever you do.", play: () => "D" },
    { id: "tft", name: "Tit-for-Tat", blurb: "Starts nice, then copies your last move.", play: (h) => (h.theirs.length ? last(h.theirs) : "C") },
    { id: "grudger", name: "Grudger", blurb: "Cooperates until you defect once. Then it defects forever.", play: (h) => (h.theirs.includes("D") ? "D" : "C") },
    { id: "random", name: "Random", blurb: "Flips a fair coin every round.", play: (_h, rng) => (rng() < 0.5 ? "C" : "D") },
    { id: "pavlov", name: "Pavlov", blurb: "Win-stay, lose-shift: repeats its move if it scored 3 or 5, switches if it scored 0 or 1.", play: (h) => (h.mine.length === 0 ? "C" : last(h.theirs) === "C" ? last(h.mine) : last(h.mine) === "C" ? "D" : "C") },
    { id: "tf2t", name: "Tit-for-Two-Tats", blurb: "Only hits back after you defect twice in a row.", play: (h) => (h.theirs.length >= 2 && h.theirs[h.theirs.length - 1] === "D" && h.theirs[h.theirs.length - 2] === "D" ? "D" : "C") },
];
export const botById = (id: string): Strategy => BOTS.find((b) => b.id === id)!;

export type Rules = { first: Move; onCoop: Move; onDefect: Move; forgive: number; grudge: number };
export const START_RULES: Rules = { first: "C", onCoop: "C", onDefect: "C", forgive: 0, grudge: 0 };
/** A strategy built from the rule blocks. grudge = 0 means off; grudge = k means "after k defections in total, defect forever". */
export function ruleStrategy(r: Rules, name = "You"): Strategy {
    return {
        id: "you",
        name,
        blurb: "Your own strategy.",
        play: (h, rng) => {
            if (!h.theirs.length) return r.first;
            if (r.grudge > 0 && h.theirs.filter((m) => m === "D").length >= r.grudge) return "D";
            if (last(h.theirs) === "C") return r.onCoop;
            if (r.onDefect === "D" && r.forgive > 0 && rng() < r.forgive) return "C";
            return r.onDefect;
        },
    };
}

export type MatchResult = { a: number; b: number; movesA: Move[]; movesB: Move[] };
/** Plays two strategies against each other. With noise, every move is flipped by mistake with that probability. */
export function playMatch(sa: Strategy, sb: Strategy, rounds: number, rng: Rng, noise = 0): MatchResult {
    const ha: History = { mine: [], theirs: [] };
    const hb: History = { mine: [], theirs: [] };
    let a = 0;
    let b = 0;
    for (let t = 0; t < rounds; t++) {
        let ma = sa.play(ha, rng);
        let mb = sb.play(hb, rng);
        if (noise > 0) {
            if (rng() < noise) ma = ma === "C" ? "D" : "C";
            if (rng() < noise) mb = mb === "C" ? "D" : "C";
        }
        a += pdPay(ma, mb);
        b += pdPay(mb, ma);
        ha.mine.push(ma);
        ha.theirs.push(mb);
        hb.mine.push(mb);
        hb.theirs.push(ma);
    }
    return { a, b, movesA: ha.mine, movesB: hb.mine };
}
/** A human's moves against a bot. Replays from the start, so a Random bot gives the same coin flips each time. */
export function replayHuman(bot: Strategy, mine: Move[], seed: number): { you: number; bot: number; theirs: Move[] } {
    const rng = mulberry32(seed);
    const h: History = { mine: [], theirs: [] };
    const hb: History = { mine: [], theirs: [] };
    let you = 0;
    let them = 0;
    for (const m of mine) {
        const t = bot.play(hb, rng);
        you += pdPay(m, t);
        them += pdPay(t, m);
        h.mine.push(m);
        h.theirs.push(t);
        hb.mine.push(t);
        hb.theirs.push(m);
    }
    return { you, bot: them, theirs: h.theirs };
}

export type Standing = { id: string; name: string; avg: number; total: number; rank: number };
/** Axelrod-style round robin: everybody plays everybody once (and themselves once), repeated `reps` times with different luck. */
export function tournament(players: Strategy[], rounds: number, noise: number, seed: number, reps: number): Standing[] {
    const total = players.map(() => 0);
    const games = players.map(() => 0);
    for (let rep = 0; rep < reps; rep++)
        for (let i = 0; i < players.length; i++)
            for (let j = i; j < players.length; j++) {
                const r = playMatch(players[i], players[j], rounds, mulberry32(seed + 7919 * i + 104729 * j + 1299709 * rep), noise);
                total[i] += r.a;
                games[i]++;
                if (j !== i) {
                    total[j] += r.b;
                    games[j]++;
                }
            }
    const rows = players.map((p, i) => ({ id: p.id, name: p.name, total: total[i], avg: total[i] / games[i] / rounds, rank: 0 }));
    rows.sort((x, y) => y.total - x.total);
    rows.forEach((r, i) => (r.rank = i > 0 && rows[i - 1].total === r.total ? rows[i - 1].rank : i + 1));
    return rows;
}

// ---------------------------------------------------------------- adaptive bots (mixed strategies)

/** The chance the bot plays each of its moves: a soft best reply to the player's smoothed move frequencies */
export function adaptiveProbs(botPay: number[][], counts: number[], prior: number[], sharpness: number): number[] {
    const total = counts.reduce((s, v, i) => s + v + prior[i], 0);
    const freq = counts.map((c, i) => (c + prior[i]) / total);
    const u = botPay.map((row) => row.reduce((s, v, j) => s + v * freq[j], 0));
    const mx = Math.max(...u);
    const w = u.map((x) => Math.exp(sharpness * (x - mx)));
    const z = w.reduce((s, v) => s + v, 0);
    return w.map((v) => v / z);
}
export const sample = (probs: number[], rng: Rng): number => {
    let x = rng();
    for (let i = 0; i < probs.length; i++) {
        x -= probs[i];
        if (x < 0) return i;
    }
    return probs.length - 1;
};
/** Expected payoff for the player, per pure move, against the bot's current mix. */
export const playerValues = (youPay: number[][], botProbs: number[]): number[] => youPay.map((row) => row.reduce((s, v, j) => s + v * botProbs[j], 0));

/** One opponent line for the indifference chart: expected payoff of pure response j against a row mix (p on row 0) */
export function opponentLine(g: Game, j: number, p: number): number {
    return p * g.b[0][j] + (1 - p) * g.b[1][j];
}

// ---------------------------------------------------------------- the 2/3 of the average game

export type Crowd = { picks: number[]; levels: number[] };
/** A crowd where level-k thinkers pick 50 * (2/3)^k plus a little noise. Level 0 picks uniformly at random. */
export function makeCrowd(mix: number[], size: number, seed: number): Crowd {
    const rng = mulberry32(seed);
    const picks: number[] = [];
    const levels: number[] = [];
    const total = mix.reduce((s, v) => s + v, 0);
    for (let i = 0; i < size; i++) {
        let x = rng() * total;
        let k = 0;
        while (k < mix.length - 1 && (x -= mix[k]) >= 0) k++;
        const base = k === 0 ? rng() * 100 : 50 * Math.pow(2 / 3, k) + (rng() - 0.5) * 6;
        picks.push(Math.max(0, Math.min(100, Math.round(base * 10) / 10)));
        levels.push(k);
    }
    return { picks, levels };
}
export function twoThirds(picks: number[], guess: number): { avg: number; target: number; error: number; winner: boolean } {
    const avg = (picks.reduce((s, v) => s + v, 0) + guess) / (picks.length + 1);
    const target = (2 / 3) * avg;
    const error = Math.abs(guess - target);
    return { avg, target, error, winner: picks.every((p) => Math.abs(p - target) > error) };
}

// ---------------------------------------------------------------- auctions

/** Sealed-bid second-price auction: highest bid wins and pays the second-highest bid. Ties go to the lower index. */
export function secondPrice(bids: number[]): { winner: number; price: number } {
    let w = 0;
    bids.forEach((b, i) => {
        if (b > bids[w]) w = i;
    });
    const rest = bids.filter((_, i) => i !== w);
    return { winner: w, price: Math.max(...rest) };
}
export function firstPrice(bids: number[]): { winner: number; price: number } {
    let w = 0;
    bids.forEach((b, i) => {
        if (b > bids[w]) w = i;
    });
    return { winner: w, price: bids[w] };
}
/** Private values uniform on 0..100, one row per auction, one column per bidder */
export function drawValues(n: number, count: number, seed: number): number[][] {
    const rng = mulberry32(seed);
    return Array.from({ length: count }, () => Array.from({ length: n }, () => Math.round(rng() * 1000) / 10));
}
/** Equilibrium bid in a first-price auction with n bidders and values uniform on 0..100 */
export const equilibriumBid = (value: number, n: number): number => (value * (n - 1)) / n;

/** You (bidder 0) bid shade * value. The other n - 1 bots bid the equilibrium amount. Returns your average profit per auction. */
export function firstPriceProfit(draws: number[][], shade: number): { profit: number; winRate: number } {
    let sum = 0;
    let wins = 0;
    for (const v of draws) {
        const n = v.length;
        const bids = v.map((x, i) => (i === 0 ? x * shade : equilibriumBid(x, n)));
        const r = firstPrice(bids);
        if (r.winner === 0) {
            sum += v[0] - r.price;
            wins++;
        }
    }
    return { profit: sum / draws.length, winRate: wins / draws.length };
}
/** The shade (0.01 steps) with the highest average profit on these draws */
export function bestShade(draws: number[][]): { shade: number; profit: number } {
    let best = { shade: 0, profit: -Infinity };
    for (let s = 0; s <= 100; s++) {
        const p = firstPriceProfit(draws, s / 100).profit;
        if (p > best.profit) best = { shade: s / 100, profit: p };
    }
    return best;
}

export const CURSE = { low: 50, high: 150, noise: 20, bidders: 4 };
/** Common-value auction: the item is worth V (50..150) to everybody. Each bidder sees V plus an error of up to +-20. */
export function drawCommon(count: number, seed: number, n = CURSE.bidders): { value: number; signals: number[] }[] {
    const rng = mulberry32(seed);
    return Array.from({ length: count }, () => {
        const value = CURSE.low + rng() * (CURSE.high - CURSE.low);
        return { value, signals: Array.from({ length: n }, () => value + (rng() * 2 - 1) * CURSE.noise) };
    });
}
/** Everybody bids their own signal. How much does the winner overpay on average? */
export function naiveOverpay(draws: { value: number; signals: number[] }[]): number {
    let sum = 0;
    for (const d of draws) sum += Math.max(...d.signals) - d.value;
    return sum / draws.length;
}
/** You (bidder 0) bid your signal minus a margin. The others bid their signals minus botMargin. Average profit per auction, first-price. */
export function curseProfit(draws: { value: number; signals: number[] }[], margin: number, botMargin = 0): { profit: number; winRate: number; winnerOverpay: number } {
    let sum = 0;
    let wins = 0;
    let over = 0;
    for (const d of draws) {
        const bids = d.signals.map((s, i) => (i === 0 ? s - margin : s - botMargin));
        const r = firstPrice(bids);
        over += r.price - d.value;
        if (r.winner === 0) {
            sum += d.value - r.price;
            wins++;
        }
    }
    return { profit: sum / draws.length, winRate: wins / draws.length, winnerOverpay: over / draws.length };
}

// ---------------------------------------------------------------- groups: public goods, commons, stag hunt

export type PublicGoods = { endowment: number; multiplier: number; players: number };
/** Each player keeps what they do not give, and everybody gets an equal share of the pot times the multiplier. */
export function publicGoodsPayoffs(give: number[], p: PublicGoods): number[] {
    const pot = give.reduce((s, v) => s + v, 0) * p.multiplier;
    return give.map((g) => p.endowment - g + pot / give.length);
}
export type GroupBot = "conditional" | "freerider" | "generous";
export function groupBotGive(kind: GroupBot, othersLast: number[] | null, p: PublicGoods): number {
    if (kind === "freerider") return 0;
    if (kind === "generous") return Math.round(p.endowment * 0.75);
    if (!othersLast) return Math.round(p.endowment / 2);
    return Math.round(othersLast.reduce((s, v) => s + v, 0) / othersLast.length);
}
/** Plays a public goods game. `mine` is what you give each round. Bots see what everybody else gave last round. */
export function runPublicGoods(bots: GroupBot[], mine: number[], p: PublicGoods): { you: number[]; total: number; group: number; gives: number[][] } {
    const gives: number[][] = [];
    let prev: number[] | null = null;
    const you: number[] = [];
    let group = 0;
    for (const m of mine) {
        const round = [m, ...bots.map((b, i) => groupBotGive(b, prev ? prev.filter((_, k) => k !== i + 1) : null, p))];
        gives.push(round);
        const pay = publicGoodsPayoffs(round, p);
        you.push(pay[0]);
        group += pay.reduce((s, v) => s + v, 0);
        prev = round;
    }
    return { you, total: you.reduce((s, v) => s + v, 0), group, gives };
}

export type Commons = { capacity: number; growth: number; start: number; fishers: number };
/** One season: everybody asks for a catch. If the lake cannot supply it all, it is shared in proportion. Then the fish that are left breed. */
export function commonsStep(stock: number, asks: number[], c: Commons): { got: number[]; stock: number } {
    const want = asks.reduce((s, v) => s + v, 0);
    const scale = want > stock ? stock / want : 1;
    const got = asks.map((a) => a * scale);
    const left = stock - got.reduce((s, v) => s + v, 0);
    const next = Math.min(c.capacity, left + c.growth * left * (1 - left / c.capacity));
    return { got, stock: next };
}
/** Plays the fishing seasons: you ask for `mine[t]`, the other fishers ask for their fixed amounts. */
export function runCommons(mine: number[], others: number[], c: Commons): { catches: number[]; stocks: number[]; total: number } {
    let stock = c.start;
    const catches: number[] = [];
    const stocks: number[] = [stock];
    for (const m of mine) {
        const r = commonsStep(stock, [m, ...others], c);
        catches.push(r.got[0]);
        stock = r.stock;
        stocks.push(stock);
    }
    return { catches, stocks, total: catches.reduce((s, v) => s + v, 0) };
}

export type Hunt = "S" | "H";
export const HUNT = { SS: 6, SH: 0, HS: 3, HH: 3 };
export const huntPay = (me: Hunt, them: Hunt): number => (me === "S" ? (them === "S" ? HUNT.SS : HUNT.SH) : them === "S" ? HUNT.HS : HUNT.HH);
/** The careful partner hunts hare until you have hunted stag twice in a row. After that it trusts you and hunts stag. */
export const trustPartner = (mine: Hunt[]): Hunt => (mine.length >= 2 && mine[mine.length - 1] === "S" && mine[mine.length - 2] === "S" ? "S" : "H");
export function runHunt(mine: Hunt[]): { you: number; partner: Hunt[]; total: number } {
    const partner: Hunt[] = [];
    let total = 0;
    mine.forEach((m, i) => {
        const p = trustPartner(mine.slice(0, i));
        partner.push(p);
        total += huntPay(m, p);
    });
    return { you: total, partner, total };
}
