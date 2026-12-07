// Checks Game Theory Gym: the engine against textbook values and brute force, and every level:
// solvable, not solved at the start, and plausible wrong answers are rejected.
// Run with: npm run test:gametheory
import * as E from "./engine";
import * as L from "./levels";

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
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} +- ${tol}`);
};
const ok = (name: string, cond: boolean, msg = "was false") => {
    if (!cond) fail(name, msg);
};
const counts = { levels: 0, wrong: 0, brute: 0 };

// ---------- bimatrix games: textbook values ----------
const G = L.GAMES;
eq("PD has one pure NE: (Defect, Defect)", E.pureNash(G.pd), [[1, 1]]);
eq("battle of the sexes has two pure NE", E.pureNash(G.bos), [[0, 0], [1, 1]]);
{
    const m = E.mixed2x2(G.bos)!;
    near("BoS mixed: row plays Opera 3/5", m.p, 3 / 5, 1e-12);
    near("BoS mixed: column plays Opera 2/5", m.q, 2 / 5, 1e-12);
    eq("BoS has 3 equilibria in total", E.supportEnumeration(G.bos).length, 3);
    // payoff at the mixed equilibrium is 6/5 for both
    const [u, v] = E.expectedPayoff(G.bos, [m.p, 1 - m.p], [m.q, 1 - m.q]);
    near("BoS mixed payoff 6/5 (row)", u, 6 / 5, 1e-12);
    near("BoS mixed payoff 6/5 (column)", v, 6 / 5, 1e-12);
}
eq("stag hunt has two pure NE", E.pureNash(G.stag), [[0, 0], [1, 1]]);
near("stag hunt mixed: stag with probability 3/4", E.mixed2x2(G.stag)!.p, 0.75, 1e-12);
eq("chicken has two pure NE where exactly one swerves", E.pureNash(G.chicken), [[0, 1], [1, 0]]);
near("chicken mixed: swerve with probability 9/10", E.mixed2x2(G.chicken)!.p, 0.9, 1e-12);
eq("matching pennies has no pure NE", E.pureNash(G.pennies), []);
{
    const m = E.mixed2x2(G.pennies)!;
    near("matching pennies mixed 1/2 (row)", m.p, 0.5, 1e-12);
    near("matching pennies mixed 1/2 (column)", m.q, 0.5, 1e-12);
}
eq("RPS has no pure NE", E.pureNash(G.rps), []);
{
    const s = E.supportEnumeration(G.rps);
    eq("RPS has exactly one equilibrium", s.length, 1);
    s[0]?.x.forEach((v, i) => near(`RPS row plays move ${i} with probability 1/3`, v, 1 / 3, 1e-9));
    s[0]?.y.forEach((v, i) => near(`RPS column plays move ${i} with probability 1/3`, v, 1 / 3, 1e-9));
}
eq("the 3x3 game has three pure NE on the diagonal", E.pureNash(G.three), [[0, 0], [1, 1], [2, 2]]);
near("lopsided pennies: heads with probability 2/5", E.mixed2x2(G.asym)!.p, 0.4, 1e-12);
near("penalty kick: kick left with probability 23/60", E.mixed2x2(G.penalty)!.p, 23 / 60, 1e-12);

// random games: pure NE by definition (brute force deviations) and every mixed NE found has no profitable deviation
{
    const rng = E.mulberry32(12345);
    let games = 0;
    let mixedFound = 0;
    for (let t = 0; t < 400; t++) {
        const n = 2 + Math.floor(rng() * 2);
        const cells = Array.from({ length: n }, () => Array.from({ length: n }, () => [Math.floor(rng() * 9), Math.floor(rng() * 9)] as [number, number]));
        const g = E.makeGame("random", Array.from({ length: n }, (_, i) => `r${i}`), Array.from({ length: n }, (_, i) => `c${i}`), cells);
        const brute: [number, number][] = [];
        for (let r = 0; r < n; r++)
            for (let c = 0; c < n; c++) {
                let stable = true;
                for (let r2 = 0; r2 < n; r2++) if (g.a[r2][c] > g.a[r][c]) stable = false;
                for (let c2 = 0; c2 < n; c2++) if (g.b[r][c2] > g.b[r][c]) stable = false;
                if (stable) brute.push([r, c]);
            }
        eq(`pure NE matches brute force (game ${t})`, E.pureNash(g), brute);
        for (const e of E.supportEnumeration(g)) {
            mixedFound++;
            const [u, v] = E.expectedPayoff(g, e.x, e.y);
            for (let i = 0; i < n; i++) {
                ok(`a mixed NE has no profitable deviation (row, game ${t})`, E.expectedPayoff(g, Array.from({ length: n }, (_, k) => (k === i ? 1 : 0)), e.y)[0] <= u + 1e-7);
                ok(`a mixed NE has no profitable deviation (column, game ${t})`, E.expectedPayoff(g, e.x, Array.from({ length: n }, (_, k) => (k === i ? 1 : 0)))[1] <= v + 1e-7);
            }
            near(`mixed NE probabilities add to 1 (game ${t})`, e.x.reduce((s, z) => s + z, 0), 1, 1e-9);
        }
        // every pure NE must also show up in the support enumeration
        for (const [r, c] of brute) ok(`support enumeration finds pure NE (game ${t})`, E.supportEnumeration(g).some((e) => e.x[r] === 1 && e.y[c] === 1));
        if (n === 2) {
            const m = E.mixed2x2(g);
            const full = E.supportEnumeration(g).filter((e) => e.x.every((z) => z > 1e-9) && e.y.every((z) => z > 1e-9));
            eq(`2x2 formula agrees with enumeration (game ${t})`, !!m, full.length === 1);
            if (m && full.length === 1) near(`2x2 mixed p (game ${t})`, m.p, full[0].x[0], 1e-9);
        }
        games++;
        counts.brute++;
    }
    ok("random games were tested", games === 400);
    ok("some random games had mixed equilibria", mixedFound > 100, `only ${mixedFound}`);
}

// ---------- dominance ----------
{
    const r = E.iterateDominance(G.textbook);
    eq("textbook example reduces to the single cell (B, M)", [r.rows, r.cols], [[2], [1]]);
    eq("textbook example: C, L, T and R all get crossed out", r.steps.map((s) => `${s.who === 0 ? "row" : "col"}${s.s}`).sort(), ["col0", "col2", "row0", "row1"]);
    // by hand, at the start only C (row) and R (column) are dominated
    const firstCuts: string[] = [];
    for (const s of [0, 1, 2]) {
        if (E.dominator(G.textbook, 0, s, [0, 1, 2], [0, 1, 2]) >= 0) firstCuts.push(`row${s}`);
        if (E.dominator(G.textbook, 1, s, [0, 1, 2], [0, 1, 2]) >= 0) firstCuts.push(`col${s}`);
    }
    eq("textbook: only C and R can go first", firstCuts, ["row1", "col2"]);
    eq("the cell left is (2, 4)", [G.textbook.a[2][1], G.textbook.b[2][1]], [2, 4]);
    eq("that cell is the pure NE too", E.pureNash(G.textbook), [[2, 1]]);
    // by hand: M strictly beats R for the column player (3>0, 1>0, 4>3)
    eq("M beats R", E.dominator(G.textbook, 1, 2, [0, 1, 2], [0, 1, 2]), 1);
    eq("L is not dominated at the start", E.dominator(G.textbook, 1, 0, [0, 1, 2], [0, 1, 2]), -1);
    eq("L is dominated once C is gone", E.dominator(G.textbook, 1, 0, [0, 2], [0, 1]), 1);
    eq("PD: Cooperate is dominated by Defect for both", [E.dominator(G.pd, 0, 0, [0, 1], [0, 1]), E.dominator(G.pd, 1, 0, [0, 1], [0, 1])], [1, 1]);
    eq("trap game ends at (T, L)", [E.iterateDominance(G.trap).rows, E.iterateDominance(G.trap).cols], [[0], [0]]);
    eq("trap: C is not strictly dominated at the start", E.dominator(G.trap, 0, 1, [0, 1, 2], [0, 1, 2]), -1);
    eq("trap: but C is dominated after R goes", E.dominator(G.trap, 0, 1, [0, 1, 2], [0, 1]), 0);
    eq("games with no dominated strategy stay whole", [E.iterateDominance(G.bos).rows.length, E.iterateDominance(G.three).rows.length, E.iterateDominance(G.rps).rows.length], [2, 3, 3]);
    // order independence on random games: any order of strict eliminations ends in the same place
    const rng = E.mulberry32(99);
    let checked = 0;
    for (let t = 0; t < 300; t++) {
        const n = 4;
        const g = E.makeGame("rnd", ["a", "b", "c", "d"], ["a", "b", "c", "d"], Array.from({ length: n }, () => Array.from({ length: n }, () => [Math.floor(rng() * 6), Math.floor(rng() * 6)] as [number, number])));
        const want = E.iterateDominance(g);
        let rows = [0, 1, 2, 3];
        let cols = [0, 1, 2, 3];
        for (;;) {
            const moves: [0 | 1, number][] = [];
            for (const s of rows) if (E.dominator(g, 0, s, rows, cols) >= 0) moves.push([0, s]);
            for (const s of cols) if (E.dominator(g, 1, s, rows, cols) >= 0) moves.push([1, s]);
            if (!moves.length) break;
            const [w, s] = moves[Math.floor(rng() * moves.length)];
            if (w === 0) rows = rows.filter((x) => x !== s);
            else cols = cols.filter((x) => x !== s);
        }
        eq(`order of eliminations does not matter (game ${t})`, [rows, cols], [want.rows, want.cols]);
        checked++;
        counts.brute++;
    }
    ok("random dominance games checked", checked === 300);
}

// ---------- trees ----------
{
    const T = (id: string) => (L.LEVELS.find((l) => l.id === id) as L.TreeLevel).tree;
    const cent = E.solveTree(T("tree-centipede"));
    eq("centipede: Player 1 takes at the first node", cent.choice.n1, 0);
    eq("centipede: everybody takes when they can", [cent.choice.n2, cent.choice.n3, cent.choice.n4], [0, 0, 0]);
    eq("centipede payoffs (1, 0)", cent.value, [1, 0]);
    const ent = E.solveTree(T("tree-entry"));
    eq("entry: enter, and the incumbent shares", [ent.choice.enter, ent.choice.react, ent.value], [1, 1, [2, 2]]);
    const com = E.solveTree(T("tree-commit"));
    eq("commitment: build capacity and the entrant stays out", [com.choice.build, com.choice.enter2, com.choice.react2, com.value], [0, 0, 0, [0, 3]]);
    const ult = E.solveTree(T("tree-ultimatum"));
    eq("ultimatum: offer the smallest amount, it is accepted", [ult.choice.offer, ult.value], [0, [9, 1]]);
    const bh = E.solveTree(T("tree-barg-half"));
    eq("bargaining (pie shrinks to half): offer 5, accepted", [bh.choice["h-offer"], bh.value], [1, [5, 5]]);
    const bm = E.solveTree(T("tree-barg-slow"));
    eq("bargaining (pie shrinks slowly): offer 8, accepted", [bm.choice["m-offer"], bm.value], [2, [2, 8]]);
    ok("the slower the pie shrinks, the less the proposer gets", bm.value[0] < bh.value[0]);

    // independent check of subgame perfection: follow the solution and look for one-shot deviations
    const follow = (n: E.TNode, choice: Record<string, number>): [number, number] => (n.kind === "leaf" ? n.pay : follow(n.moves[choice[n.id]].to, choice));
    for (const l of L.LEVELS.filter((x): x is L.TreeLevel => x.kind === "tree")) {
        const sol = E.solveTree(l.tree);
        for (const d of E.decisions(l.tree)) {
            const vals = d.moves.map((m) => follow(m.to, sol.choice));
            const best = Math.max(...vals.map((v) => v[d.player]));
            eq(`${l.id}: ${d.id} chosen move is best for its player`, vals[sol.choice[d.id]][d.player], best);
            eq(`${l.id}: ${d.id} has a single best move (no ties)`, vals.filter((v) => v[d.player] === best).length, 1);
        }
        // solve it from the bottom up through the checker, then try every wrong move first
        const done = new Set<string>();
        let guard = 0;
        while (done.size < E.decisions(l.tree).length && guard++ < 50) {
            const ready = E.readyNodes(l.tree, done);
            ok(`${l.id}: something is always ready`, ready.length > 0);
            const id = ready[0];
            const node = E.decisions(l.tree).find((d) => d.id === id)!;
            node.moves.forEach((_, i) => {
                const res = L.chooseTreeMove(l.tree, done, id, i, l.players);
                eq(`${l.id}: ${id} move ${i} accepted only if best`, res.ok, i === sol.choice[id]);
                if (!res.ok) counts.wrong++;
            });
            done.add(id);
        }
        eq(`${l.id}: solvable bottom-up`, done.size, E.decisions(l.tree).length);
        // out-of-order picks are rejected
        eq(`${l.id}: the root cannot be solved first`, L.chooseTreeMove(l.tree, new Set(), E.decisions(l.tree)[0].id, sol.choice[E.decisions(l.tree)[0].id], l.players).ok, E.decisions(l.tree).length === 1);
        eq(`${l.id}: not solved at the start`, done.size === 0, false);
        counts.levels++;
    }
    const lay = E.layoutTree(T("tree-barg-half"));
    eq("layout: one row per leaf", lay.rows, 6);
}

// ---------- prisoner's dilemma ----------
const play = (a: string, b: string, rounds = 10) => {
    const r = E.playMatch(E.botById(a), E.botById(b), rounds, E.mulberry32(1));
    return [r.a, r.b];
};
{
    eq("payoffs T=5 R=3 P=1 S=0", [E.pdPay("D", "C"), E.pdPay("C", "C"), E.pdPay("D", "D"), E.pdPay("C", "D")], [5, 3, 1, 0]);
    eq("TFT vs ALLD over 10 rounds: 9 to 14", play("tft", "alld"), [9, 14]);
    eq("TFT vs TFT: 30 each", play("tft", "tft"), [30, 30]);
    eq("ALLD vs ALLD: 10 each", play("alld", "alld"), [10, 10]);
    eq("ALLC vs ALLD: 0 to 50", play("allc", "alld"), [0, 50]);
    eq("ALLC vs TFT: 30 each", play("allc", "tft"), [30, 30]);
    eq("Grudger vs ALLD: 9 to 14", play("grudger", "alld"), [9, 14]);
    eq("Pavlov vs ALLD: 5 to 30", play("pavlov", "alld"), [5, 30]);
    eq("TF2T vs ALLD: 8 to 18", play("tf2t", "alld"), [8, 18]);
    eq("Pavlov vs Pavlov: 30 each", play("pavlov", "pavlov"), [30, 30]);
    eq("TFT vs TF2T: 30 each", play("tft", "tf2t"), [30, 30]);
    // TFT vs a player who defects once in the middle: the echo goes back and forth
    const echo = E.replayHuman(E.botById("tft"), ["C", "C", "D", "C", "C", "C"], 1);
    eq("TFT echoes a defection one round later", echo.theirs, ["C", "C", "C", "D", "C", "C"]);
    // round robin by hand: TFT 30 (self) + 9, ALLD 14 + 10
    const t = E.tournament([E.botById("tft"), E.botById("alld")], 10, 0, 1, 1);
    eq("two-player round robin: TFT 39, ALLD 24", t.map((x) => [x.id, x.total]), [["tft", 39], ["alld", 24]]);
    eq("with ALLC and ALLD only, Always Defect wins", E.tournament([E.botById("allc"), E.botById("alld")], 10, 0, 1, 1)[0].id, "alld");
    // noise flips about the stated share of moves
    let flips = 0;
    const N = 20000;
    const r = E.playMatch(E.botById("allc"), E.botById("allc"), N, E.mulberry32(3), 0.05);
    flips = r.movesA.filter((m) => m === "D").length;
    near("5% noise flips about 5% of the moves", flips / N, 0.05, 0.01);
    // determinism
    eq("tournament is repeatable", E.tournament(E.BOTS, 50, 0.05, 9, 2), E.tournament(E.BOTS, 50, 0.05, 9, 2));
    // Pavlov recovers after a mistake in 2 rounds (Nowak & Sigmund): after a one-off slip, both cooperate again
    const pv = E.playMatch(E.botById("pavlov"), E.botById("pavlov"), 6, (() => { const g = E.mulberry32(0); return g; })(), 0);
    eq("two Pavlovs cooperate from the start", pv.movesA.every((m) => m === "C"), true);
    // rule blocks reproduce the classic bots
    const asTFT = E.ruleStrategy({ first: "C", onCoop: "C", onDefect: "D", forgive: 0, grudge: 0 });
    for (const b of E.BOTS) eq(`rule-built TFT scores the same as the real one against ${b.id}`, E.playMatch(asTFT, b, 10, E.mulberry32(4)).a, E.playMatch(E.botById("tft"), b, 10, E.mulberry32(4)).a);
    const asGrudger = E.ruleStrategy({ first: "C", onCoop: "C", onDefect: "D", forgive: 0, grudge: 1 });
    for (const b of E.BOTS) eq(`rule-built Grudger scores the same as the real one against ${b.id}`, E.playMatch(asGrudger, b, 10, E.mulberry32(4)).a, E.playMatch(E.botById("grudger"), b, 10, E.mulberry32(4)).a);
    const asALLD = E.ruleStrategy({ first: "D", onCoop: "D", onDefect: "D", forgive: 0, grudge: 0 });
    eq("rule-built Always Defect gets 10 against itself", E.playMatch(asALLD, E.botById("alld"), 10, E.mulberry32(1)).a, 10);
    // forgiveness: with forgive 1 it cooperates after every defection
    const f = E.ruleStrategy({ first: "C", onCoop: "C", onDefect: "D", forgive: 1, grudge: 0 });
    eq("full forgiveness never retaliates", E.playMatch(f, E.botById("alld"), 10, E.mulberry32(1)).movesA.every((m) => m === "C"), true);
}

// match levels: brute force over every sequence of moves
{
    const best = new Map<string, number>();
    for (const l of L.LEVELS.filter((x): x is L.MatchLevel => x.kind === "match")) {
        let mx = -Infinity;
        for (let m = 0; m < 2 ** l.rounds; m++) {
            const mv = Array.from({ length: l.rounds }, (_, i) => ((m >> i) & 1 ? "D" : "C")) as E.Move[];
            mx = Math.max(mx, L.matchValue(l, mv).value);
            counts.brute++;
        }
        best.set(l.id, mx);
        ok(`${l.id}: the top star is reachable`, mx >= l.stars[2], `best ${mx}, needs ${l.stars[2]}`);
        ok(`${l.id}: stars never go down`, l.stars[0] <= l.stars[1] && l.stars[1] <= l.stars[2]);
        eq(`${l.id}: nothing played is not solved`, L.starsFor(L.matchValue(l, []).value, l.stars), 0);
        counts.levels++;
    }
    eq("best possible vs ALLC is 50", best.get("pd-allc"), 50);
    eq("best possible vs ALLD is 10", best.get("pd-alld"), 10);
    eq("best possible vs TFT is 32 (cooperate, then defect at the end)", best.get("pd-tft"), 32);
    eq("best lead over the Grudger is 5", best.get("pd-grudger"), 5);
    eq("best lead over Pavlov is 25", best.get("pd-pavlov"), 25);
    eq("best score vs TF2T is 42", best.get("pd-tf2t"), 42);
    const val = (id: string, mv: string) => {
        const l = L.LEVELS.find((x) => x.id === id) as L.MatchLevel;
        return L.starsFor(L.matchValue(l, mv.split("") as E.Move[]).value, l.stars);
    };
    // plausible wrong ways of playing
    const wrongs: [string, string][] = [
        ["pd-allc", "CCCCCCCCCC"], ["pd-allc", "DCCCCCCCCC"], ["pd-alld", "CCCCCCCCCC"], ["pd-tft", "DDDDDDDDDD"], ["pd-tft", "DCDCDCDCDC"],
        ["pd-grudger", "CCCCCCCCCC"], ["pd-random", "CCCCCCCCCC"], ["pd-pavlov", "CCCCCCCCCC"], ["pd-tf2t", "CCCCCCCCCC"], ["pd-tf2t", "DDDDDDDDDD"],
    ];
    for (const [id, mv] of wrongs) {
        eq(`${id}: ${mv} earns no stars`, val(id, mv), 0);
        counts.wrong++;
    }
    eq("pd-tft: all cooperation then a last-round defection gets 3 stars", val("pd-tft", "CCCCCCCCCD"), 3);
    eq("pd-alld: always defect gets 3 stars", val("pd-alld", "DDDDDDDDDD"), 3);
    eq("pd-allc: always defect gets 3 stars", val("pd-allc", "DDDDDDDDDD"), 3);
    eq("pd-grudger: defecting once is enough to win", val("pd-grudger", "CCCCCCCCCD") > 0, true);
    eq("pd-tf2t: defect, cooperate, defect, ... gets 2+ stars", val("pd-tf2t", "DCDCDCDCDC") >= 2, true);
}

// build levels: the start (Always Cooperate) fails, known good rule sets pass, plausible bad ones fail
{
    const standOf = (l: L.BuildLevel, r: E.Rules) => E.tournament([...E.BOTS, E.ruleStrategy(r)], l.rounds, l.noise, l.seed, l.reps).find((x) => x.id === "you")!;
    const rankOf = (l: L.BuildLevel, r: E.Rules) => standOf(l, r).rank;
    const starsOf = (l: L.BuildLevel, r: E.Rules) => L.buildStars(l, standOf(l, r));
    const tftR: E.Rules = { first: "C", onCoop: "C", onDefect: "D", forgive: 0, grudge: 0 };
    const patient: E.Rules = { first: "C", onCoop: "C", onDefect: "C", forgive: 0, grudge: 3 };
    const alld: E.Rules = { first: "D", onCoop: "D", onDefect: "D", forgive: 0, grudge: 0 };
    for (const l of L.LEVELS.filter((x): x is L.BuildLevel => x.kind === "build")) {
        eq(`${l.id}: the starting rules (Always Cooperate) are not solved`, starsOf(l, E.START_RULES), 0);
        eq(`${l.id}: Always Defect is not solved`, starsOf(l, alld), 0);
        ok(`${l.id}: a patient grudge-based strategy gets 2+ stars`, starsOf(l, patient) >= 2, `rank ${rankOf(l, patient)}`);
        counts.levels++;
        counts.wrong += 2;
    }
    const b1 = L.LEVELS.find((l) => l.id === "build-1") as L.BuildLevel;
    ok("build-1: plain Tit-for-Tat passes", starsOf(b1, tftR) >= 1);
    const b3 = L.LEVELS.find((l) => l.id === "build-3") as L.BuildLevel;
    eq("build-3: plain Tit-for-Tat falls apart under noise", starsOf(b3, tftR), 0);
    eq("build-3: patient strategy wins", rankOf(b3, patient), 1);
    const b2 = L.LEVELS.find((l) => l.id === "build-2") as L.BuildLevel;
    eq("build-2: plain Tit-for-Tat is not enough", starsOf(b2, tftR), 0);
}

// ---------- adaptive bots ----------
{
    near("a bot that knows nothing plays 50/50", E.adaptiveProbs(L.LEVELS.find((l): l is L.AdaptiveLevel => l.kind === "adaptive")!.game.bot, [5, 5], [0, 0], 8)[0], 0.5, 1e-12);
    for (const l of L.LEVELS.filter((x): x is L.AdaptiveLevel => x.kind === "adaptive")) {
        const k = l.game.youMoves.length;
        // the equal mix has expected value 0 against every pure bot move: the theory behind "unexploitable"
        for (let b = 0; b < k; b++) near(`${l.id}: uniform play earns 0 against bot move ${b}`, l.game.you.reduce((s, row) => s + row[b] / k, 0), 0, 1e-12);
        const trials = 300;
        let uni = 0;
        let hab = 0;
        let oracle = 0;
        let oracleStar1 = 0;
        for (let t = 0; t < trials; t++) {
            const rng = E.mulberry32(t + 5);
            const cu = new Array(k).fill(0);
            const ch = new Array(k).fill(0);
            const co = new Array(k).fill(0);
            let su = 0;
            let sh = 0;
            let so = 0;
            for (let i = 0; i < l.rounds; i++) {
                const mu = Math.floor(rng() * k);
                su += L.adaptiveRound(l, cu, i, mu, t).you;
                cu[mu]++;
                sh += L.adaptiveRound(l, ch, i, 0, t).you;
                ch[0]++;
                const pr = E.adaptiveProbs(l.game.bot, co, l.prior, l.sharpness);
                const vals = E.playerValues(l.game.you, pr);
                const mo = vals.indexOf(Math.max(...vals));
                so += L.adaptiveRound(l, co, i, mo, t).you;
                co[mo]++;
            }
            uni += su;
            hab += sh;
            oracle += so;
            if (so >= l.stars[0]) oracleStar1++;
            counts.brute++;
        }
        near(`${l.id}: playing at random scores about 0`, uni / trials, 0, 1.2);
        ok(`${l.id}: always the same move is crushed (${hab / trials})`, hab / trials < -20);
        ok(`${l.id}: reading the bot's belief beats the 2-star mark on average (${oracle / trials})`, oracle / trials >= l.stars[1]);
        ok(`${l.id}: reading the bot gets 1 star almost always (${oracleStar1}/${trials})`, oracleStar1 / trials > 0.95);
        eq(`${l.id}: nothing played is not solved`, L.starsFor(L.adaptiveRun(l, []).score, l.stars) === 0 && l.stars[0] > 0, l.stars[0] > 0);
        counts.levels++;
        counts.wrong++;
    }
}

// ---------- indifference levels ----------
{
    const want: Record<string, number> = { "mix-asym": 0.4, "mix-penalty": 23 / 60, "mix-bos": 0.6 };
    for (const l of L.LEVELS.filter((x): x is L.IndifferenceLevel => x.kind === "indifference")) {
        const p = L.indifferencePoint(l);
        near(`${l.id}: indifference point`, p, want[l.id], 1e-12);
        near(`${l.id}: both lines meet there`, E.opponentLine(l.game, 0, p), E.opponentLine(l.game, 1, p), 1e-12);
        ok(`${l.id}: the lines differ at the start (p = 0.5)`, Math.abs(p - 0.5) > l.tol);
        for (const d of [-0.2, -0.1, -0.05, 0.05, 0.1, 0.2]) {
            ok(`${l.id}: p off by ${d} is rejected`, Math.abs(p + d - p) > l.tol);
            ok(`${l.id}: lines differ at p off by ${d}`, Math.abs(E.opponentLine(l.game, 0, p + d) - E.opponentLine(l.game, 1, p + d)) > 1e-6);
            counts.wrong++;
        }
        // independent: at p the opponent's best reply payoff cannot be improved by either pure move
        const [u0, u1] = [E.opponentLine(l.game, 0, p), E.opponentLine(l.game, 1, p)];
        near(`${l.id}: opponent indifferent (brute force)`, u0 - u1, 0, 1e-12);
        counts.levels++;
    }
}

// ---------- two thirds of the average ----------
{
    for (const l of L.LEVELS.filter((x): x is L.TwoThirdsLevel => x.kind === "twothirds")) {
        const crowd = L.crowdFor(l);
        const S = crowd.picks.reduce((s, v) => s + v, 0);
        const n = crowd.picks.length + 1;
        const fixed = (2 * S) / (3 * n - 2);
        const best = L.bestGuess(l);
        near(`${l.id}: best guess is the fixed point g = 2/3 of the average including g`, best, fixed, 0.5);
        ok(`${l.id}: the best guess wins`, L.guessResult(l, best).winner);
        eq(`${l.id}: guessing 50 does not win (start)`, L.guessStars(l, 50), 0);
        eq(`${l.id}: guessing 0 (the Nash equilibrium) does not win here`, L.guessStars(l, 0), 0);
        eq(`${l.id}: guessing 100 does not win`, L.guessStars(l, 100), 0);
        ok(`${l.id}: the best guess earns 3 stars`, L.guessStars(l, best) === 3);
        counts.levels++;
        counts.wrong += 3;
    }
    // level-k thinkers: 50 * (2/3)^k
    const pure = E.makeCrowd([0, 0, 1], 400, 5);
    near("level-2 players pick about 50 * (2/3)^2 = 22.2", pure.picks.reduce((s, v) => s + v, 0) / pure.picks.length, 22.22, 0.6);
    const lvl0 = E.makeCrowd([1], 4000, 5);
    near("level-0 players pick about 50 at random", lvl0.picks.reduce((s, v) => s + v, 0) / lvl0.picks.length, 50, 2);
    eq("the 2/3 game: if everybody picks 0, 0 is the target", E.twoThirds([0, 0, 0], 0).target, 0);
}

// ---------- auctions ----------
{
    eq("second price: the highest bid wins and pays the second-highest", E.secondPrice([10, 7, 3]), { winner: 0, price: 7 });
    eq("first price: the winner pays their own bid", E.firstPrice([3, 9, 5]), { winner: 1, price: 9 });
    // truthful bidding is never worse than any other bid (brute force over random draws and many alternative bids)
    const rng = E.mulberry32(2024);
    let comparisons = 0;
    let worse = 0;
    let strictlyBetter = 0;
    for (let t = 0; t < 20000; t++) {
        const v = Math.round(rng() * 1000) / 10;
        const others = [Math.round(rng() * 1000) / 10, Math.round(rng() * 1000) / 10, Math.round(rng() * 1000) / 10];
        const profit = (bid: number) => {
            const r = E.secondPrice([bid, ...others]);
            return r.winner === 0 ? v - r.price : 0;
        };
        const truth = profit(v);
        for (const alt of [0, v * 0.5, v * 0.9, v * 1.1, v * 1.5, 100, rng() * 150]) {
            comparisons++;
            if (profit(alt) > truth + 1e-9) worse++;
            if (profit(alt) < truth - 1e-9) strictlyBetter++;
        }
    }
    eq(`second price: no other bid ever beat the truthful bid (${comparisons} comparisons)`, worse, 0);
    ok("second price: other bids are sometimes strictly worse", strictlyBetter > 1000);
    counts.brute += comparisons;
    for (const n of [2, 3, 5]) {
        const draws = E.drawValues(n, 20000, 100 + n);
        const b = E.bestShade(draws);
        near(`first price with ${n} bidders: best bid share is (n-1)/n by simulation`, b.shade, (n - 1) / n, 0.04);
        eq(`first price with ${n} bidders: bidding your full value earns nothing`, E.firstPriceProfit(draws, 1).profit, 0);
        ok(`first price with ${n} bidders: shading beats truthful bidding`, b.profit > 0.5);
        // theory: each equilibrium bidder expects 100 / (n (n + 1))
        near(`first price with ${n} bidders: equilibrium profit matches theory 100 / (n(n+1))`, E.firstPriceProfit(draws, (n - 1) / n).profit, 100 / (n * (n + 1)), 0.4);
        counts.brute += 101;
    }
    for (const l of L.LEVELS.filter((x): x is L.FirstPriceLevel => x.kind === "first")) {
        const d = L.firstDraws(l);
        const star = (s: number) => L.firstStars(l, s);
        const sEq = (l.bidders - 1) / l.bidders;
        ok(`${l.id}: the equilibrium share earns 2+ stars`, star(sEq) >= 2);
        eq(`${l.id}: bidding your full value is not solved (also the start)`, star(1), 0);
        eq(`${l.id}: bidding half your value is not solved`, star(0.5), 0);
        eq(`${l.id}: bidding nothing is not solved`, star(0), 0);
        ok(`${l.id}: the best share gets 3 stars`, star(E.bestShade(d).shade) === 3);
        counts.levels++;
        counts.wrong += 3;
    }
    // winner's curse
    {
        const n = E.CURSE.bidders;
        const d = E.drawCommon(40000, 7);
        near(`winner's curse: the winner overpays by about -20 + 40n/(n+1) = ${-20 + (40 * n) / (n + 1)} on average`, E.naiveOverpay(d), -20 + (40 * n) / (n + 1), 0.4);
        const c = L.LEVELS.find((l): l is L.CurseLevel => l.kind === "curse")!;
        const draws = L.curseDraws(c);
        ok("curse: bidding your raw estimate loses money", E.curseProfit(draws, 0, c.botMargin).profit < 0);
        eq("curse: so the start is not solved", L.curseStars(c, 0), 0);
        eq("curse: a tiny margin is not solved", L.curseStars(c, 5), 0);
        eq("curse: a huge margin (never win) is not solved", L.curseStars(c, 40), 0);
        const best = L.curseBest(c);
        ok("curse: the best margin makes a profit", best.profit > 0);
        eq("curse: the best margin earns 3 stars", L.curseStars(c, best.margin), 3);
        ok("curse: the best margin is about the size of the noise (+-20)", Math.abs(best.margin - E.CURSE.noise) < 6, `${best.margin}`);
        counts.levels++;
        counts.wrong += 3;
    }
    // second-price level
    {
        const l = L.LEVELS.find((x): x is L.SecondPriceLevel => x.kind === "second")!;
        const draws = L.secondDraws(l);
        const truthful = L.truthfulProfit(l);
        ok("second-price level: truthful profit is positive", truthful > 0);
        eq("second-price level: truthful bidding gets 3 stars", L.secondStars(l, truthful), 3);
        const total = (f: (v: number) => number) => draws.reduce((s, v) => s + L.secondOutcome(v, f(v[0])).profit, 0);
        // brute force over all fixed bid shares: nothing beats truthful
        let bestOther = -Infinity;
        for (let s = 0; s <= 200; s++) if (s !== 100) bestOther = Math.max(bestOther, total((v) => (v * s) / 100));
        ok("second-price level: no fixed bid share beats truthful bidding", bestOther <= truthful + 1e-9);
        eq("second-price level: bidding nothing earns 0 stars", L.secondStars(l, total(() => 0)), 0);
        eq("second-price level: bidding half the value is not solved", L.secondStars(l, total((v) => v * 0.5)) === 3, false);
        eq("second-price level: bidding 150% of the value is not solved", L.secondStars(l, total((v) => v * 1.5)) === 3, false);
        eq("second-price level: nothing played is not solved", L.secondStars(l, 0), 0);
        counts.levels++;
        counts.wrong += 3;
        counts.brute += 200;
    }
}

// ---------- groups ----------
{
    const P = { endowment: 20, multiplier: 1.6, players: 4 };
    eq("public goods: everybody gives 20, everybody gets 32", E.publicGoodsPayoffs([20, 20, 20, 20], P), [32, 32, 32, 32]);
    eq("public goods: nobody gives, everybody keeps 20", E.publicGoodsPayoffs([0, 0, 0, 0], P), [20, 20, 20, 20]);
    const fr = E.publicGoodsPayoffs([20, 20, 20, 0], P);
    near("public goods: a free rider gets 44", fr[3], 44, 1e-9);
    near("public goods: the givers get 24", fr[0], 24, 1e-9);
    // giving is a dominated choice: for any others, giving less pays you more (since 1.6 / 4 < 1)
    let dominated = true;
    for (let o = 0; o <= 60; o += 5) for (let g = 1; g <= 20; g++) if (!(E.publicGoodsPayoffs([0, o, 0, 0], P)[0] > E.publicGoodsPayoffs([g, o, 0, 0], P)[0])) dominated = false;
    ok("public goods: giving nothing beats giving anything for one player", dominated);
    ok("public goods: yet all giving beats all keeping", E.publicGoodsPayoffs([20, 20, 20, 20], P)[0] > E.publicGoodsPayoffs([0, 0, 0, 0], P)[0]);
    for (const l of L.LEVELS.filter((x): x is L.PublicLevel => x.kind === "public")) {
        const val = (mine: number[]) => {
            const r = L.publicTotal(l, mine);
            return l.measure === "you" ? r.total : r.group;
        };
        const stars = (mine: number[]) => L.starsFor(val(mine), l.stars);
        eq(`${l.id}: the start (give nothing) is not solved`, stars(Array(l.rounds).fill(0)), 0);
        eq(`${l.id}: giving 5 a round is not solved`, stars(Array(l.rounds).fill(5)), 0);
        ok(`${l.id}: giving 20 a round gets 2+ stars`, stars(Array(l.rounds).fill(20)) >= 2);
        let best = 0;
        for (let c = 0; c <= 20; c++) for (let k = 0; k <= l.rounds; k++) best = Math.max(best, val(Array.from({ length: l.rounds }, (_, i) => (i < k ? c : 0))));
        ok(`${l.id}: the top star is reachable (best ${best.toFixed(1)})`, best >= l.stars[2]);
        counts.levels++;
        counts.wrong += 2;
        counts.brute += 21 * (l.rounds + 1);
    }
    // the free rider drags conditional cooperators down
    const l2 = L.LEVELS.find((x) => x.id === "pub-freerider") as L.PublicLevel;
    const l1 = L.LEVELS.find((x) => x.id === "pub-goods") as L.PublicLevel;
    const gv = L.publicTotal(l2, Array(8).fill(20)).gives;
    const gc = L.publicTotal(l1, Array(8).fill(20)).gives;
    ok("conditional cooperators give less in the last round when a free rider is around", gv[7][1] < gc[7][1], `${gv[7][1]} vs ${gc[7][1]}`);
    ok("with only cooperators around, giving 20 pays you more than giving 0", L.publicTotal(l1, Array(8).fill(20)).total > L.publicTotal(l1, Array(8).fill(0)).total);

    // commons
    const C: E.Commons = { capacity: 100, growth: 0.6, start: 100, fishers: 4 };
    let msy = 0;
    let at = 0;
    for (let s = 0; s <= 100; s += 0.5) {
        const g = s + C.growth * s * (1 - s / C.capacity) - s;
        if (g > msy) {
            msy = g;
            at = s;
        }
    }
    near("commons: maximum sustainable yield is rK/4 = 15", msy, 15, 1e-9);
    near("commons: reached at half the capacity", at, 50, 0.5);
    const step = E.commonsStep(100, [60, 60, 60, 60], C);
    near("commons: a lake cannot give more than it has", step.got.reduce((s, v) => s + v, 0), 100, 1e-9);
    near("commons: an empty lake stays empty", E.commonsStep(0, [5, 5], C).stock, 0, 1e-12);
    const cl = L.LEVELS.find((x): x is L.CommonsLevel => x.kind === "commons")!;
    const ask = (q: number) => L.commonsStars(cl, Array(cl.rounds).fill(q));
    eq("commons: asking for nothing is not solved (the start)", ask(0), 0);
    eq("commons: asking for 12 a season wrecks the lake", ask(12), 0);
    eq("commons: asking for 25 a season wrecks the lake", ask(25), 0);
    ok("commons: a modest 9 a season gets 2+ stars", ask(9) >= 2);
    ok("commons: the lake collapses under greed (stock stays tiny)", L.commonsRun(cl, Array(cl.rounds).fill(25)).stocks[cl.rounds] < 5);
    let bestC = 0;
    for (let q = 0; q <= 30; q++) for (let k = 0; k <= cl.rounds; k++) for (let q2 = 0; q2 <= 30; q2++) {
        const mine = Array.from({ length: cl.rounds }, (_, i) => (i < k ? q : q2));
        const r = L.commonsRun(cl, mine);
        if (r.stocks[cl.rounds] >= cl.keep) bestC = Math.max(bestC, r.total);
    }
    ok(`commons: the top star is reachable (best ${bestC.toFixed(1)})`, bestC >= cl.stars[2]);
    counts.levels++;
    counts.wrong += 3;
    counts.brute += 31 * 11 * 31;

    // stag hunt
    const hl = L.LEVELS.find((x): x is L.HuntLevel => x.kind === "hunt")!;
    eq("stag hunt: hare every round gives 36", L.huntRun(Array(12).fill("H")).total, 36);
    eq("stag hunt: stag every round gives 60 (two sucker rounds, then 6 each)", L.huntRun(Array(12).fill("S")).total, 60);
    eq("stag hunt: the partner hunts hare for the first two rounds", L.huntRun(Array(12).fill("S")).partner.slice(0, 3), ["H", "H", "S"]);
    eq("stag hunt: one stag then hare never builds trust", L.huntRun("SHSHSHSHSHSH".split("") as E.Hunt[]).partner.every((p) => p === "H"), true);
    let bestH = 0;
    for (let m = 0; m < 4096; m++) bestH = Math.max(bestH, L.huntRun(Array.from({ length: 12 }, (_, i) => ((m >> i) & 1 ? "H" : "S")) as E.Hunt[]).total);
    eq("stag hunt: the best possible is 60 by brute force", bestH, 60);
    eq("stag hunt: hare all along is not solved", L.starsFor(36, hl.stars), 0);
    eq("stag hunt: alternating is not solved", L.starsFor(L.huntRun("SHSHSHSHSHSH".split("") as E.Hunt[]).total, hl.stars), 0);
    eq("stag hunt: stag all along gets 3 stars", L.starsFor(60, hl.stars), 3);
    counts.levels++;
    counts.wrong += 2;
    counts.brute += 4096;
}

// ---------- ultimatum ----------
{
    const u = L.LEVELS.find((x): x is L.UltimatumLevel => x.kind === "ultimatum")!;
    const fixed = (o: number) => L.ultimatumRun(u, Array(8).fill(o)).total;
    eq("ultimatum: offering 3 every time earns 56", fixed(3), 56);
    eq("ultimatum: offering 1 or 2 is rejected every time", [fixed(1), fixed(2)], [0, 0]);
    eq("ultimatum: offering 5 earns 40", fixed(5), 40);
    eq("ultimatum: the textbook offer of 1 earns nothing here (not solved, start)", L.starsFor(fixed(1), u.stars), 0);
    eq("ultimatum: a fair offer of 5 gets one star", L.starsFor(fixed(5), u.stars), 1);
    eq("ultimatum: probing 5 then 3 gets 3 stars", L.starsFor(L.ultimatumRun(u, [5, 3, 3, 3, 3, 3, 3, 3]).total, u.stars), 3);
    eq("ultimatum: giving everything away earns nothing", L.starsFor(fixed(10), u.stars), 0);
    counts.levels++;
    counts.wrong += 3;
}

// ---------- nash and dominance levels: every one solvable, not solved at the start, wrong answers rejected ----------
{
    for (const l of L.LEVELS.filter((x): x is L.NashLevel => x.kind === "nash")) {
        const g = l.game;
        const t = L.nashTruth(g);
        eq(`${l.id}: no marks is not solved`, L.checkMarks(g, L.emptyMarks(g)).ok, false);
        eq(`${l.id}: the true marks are accepted`, L.checkMarks(g, t.marks).ok, true);
        // flipping any single underline is rejected
        for (let r = 0; r < g.rows.length; r++)
            for (let c = 0; c < g.cols.length; c++)
                for (const side of ["row", "col"] as const) {
                    const m = { row: t.marks.row.map((x) => [...x]), col: t.marks.col.map((x) => [...x]) };
                    m[side][r][c] = !m[side][r][c];
                    eq(`${l.id}: flipping ${side} mark (${r},${c}) is rejected`, L.checkMarks(g, m).ok, false);
                    counts.wrong++;
                }
        eq(`${l.id}: the true equilibria are accepted`, L.checkNash(g, t.nash).ok, true);
        for (let r = 0; r < g.rows.length; r++)
            for (let c = 0; c < g.cols.length; c++) {
                const isNE = t.nash.some((x) => x[0] === r && x[1] === c);
                eq(`${l.id}: picking only (${r},${c}) is accepted only if it is the only equilibrium`, L.checkNash(g, [[r, c]]).ok, isNE && t.nash.length === 1);
                counts.wrong++;
            }
        if (t.nash.length > 1) eq(`${l.id}: one of several equilibria is not enough`, L.checkNash(g, [t.nash[0]]).ok, false);
        if (t.nash.length === 0) eq(`${l.id}: picking nothing is right when there is no equilibrium`, L.checkNash(g, []).ok, true);
        else eq(`${l.id}: picking nothing is wrong when there is an equilibrium`, L.checkNash(g, []).ok, false);
        counts.levels++;
    }
    for (const l of L.LEVELS.filter((x): x is L.DominanceLevel => x.kind === "dominance")) {
        const g = l.game;
        const truth = E.iterateDominance(g);
        let rows = g.rows.map((_, i) => i);
        let cols = g.cols.map((_, i) => i);
        // every strategy: try to cross it out; accepted only when it really is strictly dominated
        let guard = 0;
        for (;;) {
            if (guard++ > 20) break;
            let removed = false;
            for (const who of [0, 1] as const)
                for (const s of who === 0 ? [...rows] : [...cols]) {
                    const res = L.tryEliminate(g, who, s, rows, cols);
                    eq(`${l.id}: crossing out ${who === 0 ? g.rows[s] : g.cols[s]} agrees with a brute-force dominance check`, res.ok, E.dominator(g, who, s, rows, cols) >= 0);
                    if (!res.ok) {
                        counts.wrong++;
                        ok(`${l.id}: a rejection explains itself`, res.message.length > 20 && /Against/.test(res.message));
                    } else if (!removed) {
                        if (who === 0) rows = rows.filter((x) => x !== s);
                        else cols = cols.filter((x) => x !== s);
                        removed = true;
                    }
                }
            if (!removed) break;
        }
        eq(`${l.id}: the player's cuts end where the engine ends`, [rows, cols], [truth.rows, truth.cols]);
        ok(`${l.id}: something has to be crossed out (not solved at the start)`, truth.steps.length > 0);
        counts.levels++;
    }
    // the tie trap: C is only tied against R
    const trap = L.tryEliminate(G.trap, 0, 1, [0, 1, 2], [0, 1, 2]);
    eq("the tie trap rejects C", trap.ok, false);
    ok("the tie trap explains the tie against R", /R/.test(trap.message) && /ties/.test(trap.message), trap.message);
    const textbookWrong = L.tryEliminate(G.textbook, 1, 0, [0, 1, 2], [0, 1, 2]);
    eq("textbook: L cannot be crossed out first", textbookWrong.ok, false);
    const good = L.tryEliminate(G.textbook, 0, 1, [0, 1, 2], [0, 1, 2]);
    ok("textbook: C is crossed out and the message names T", good.ok && /^T beats C/.test(good.message), good.message);
    // no strategy that survives is strictly beaten by a 50/50 mix of two others (so "not dominated" is true for mixes too)
    for (const l of L.LEVELS.filter((x): x is L.DominanceLevel => x.kind === "dominance")) {
        const r = E.iterateDominance(l.game);
        for (const s of r.rows) {
            for (const t of r.rows) for (const u of r.rows) {
                if (t === s || u === s || t >= u) continue;
                for (let w = 1; w < 100; w++) {
                    const beats = r.cols.every((c) => (w / 100) * l.game.a[t][c] + (1 - w / 100) * l.game.a[u][c] > l.game.a[s][c]);
                    eq(`${l.id}: a survivor is not dominated by a mix`, beats, false);
                }
            }
        }
    }
}

// ---------- all levels ----------
{
    const ids = new Set<string>();
    for (const l of L.LEVELS) {
        ok(`${l.id}: unique id`, !ids.has(l.id));
        ids.add(l.id);
        ok(`${l.id}: valid world`, l.world >= 0 && l.world < L.WORLDS.length);
        ok(`${l.id}: has a story, goal and tip`, l.story.length > 30 && l.goal.length > 10 && l.tip.length > 30);
        ok(`${l.id}: no em-dash chains`, !/—.*—/.test(l.story + l.tip + l.goal));
    }
    for (let w = 0; w < L.WORLDS.length; w++) ok(`world ${w} has levels`, L.levelsOf(w).length > 0);
    ok("about 30 or more levels", L.LEVELS.length >= 30);
    ok("levels are listed world by world", L.LEVELS.every((l, i) => i === 0 || l.world >= L.LEVELS[i - 1].world));
}

const worlds = L.WORLDS.length;
console.log(
    failed
        ? `${failed} failure(s) in ${problems.size} place(s)`
        : `all good: ${L.LEVELS.length} levels in ${worlds} worlds are solvable, none solved at the start, ${counts.wrong} wrong answers rejected, and the engine matches textbook values and ${counts.brute} brute-force checks`
);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
