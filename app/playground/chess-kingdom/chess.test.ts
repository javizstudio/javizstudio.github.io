// Checks the chess engine against well-known move counts (perft), the rules, and then plays every mission.
// Run with: npm run test:chess
import { START_FEN, attacked, babyBot, forcedMates, inCheck, legalMoves, makeMove, moveByName, moveName, parseFen, perft, randomBot, sqOf, status, toFen } from "./engine";
import { applyMove, hintMove, questPar, startPlay } from "./logic";
import { WORLDS, missions } from "./missions";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const names = (fen: string) => legalMoves(parseFen(fen)).map(moveName).sort();
const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

// ---------- perft: the number of positions after n moves, from published tables ----------
const PERFT: [string, string, number[]][] = [
    ["start", START_FEN, [20, 400, 8902, 197281]],
    ["kiwipete", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", [48, 2039, 97862]],
    ["endgame with pins and en passant", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43238]],
    ["promotions and castling", "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", [6, 264, 9467]],
    ["promotion with check", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", [44, 1486, 62379]],
    ["middlegame", "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10", [46, 2079, 89890]],
];
// the same position with the colours swapped and the board turned upside down must give the same counts
function mirror(fen: string) {
    const [pl, turn, cast, ep] = fen.split(" ");
    const swap = (c: string) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase());
    const rows = pl.split("/").reverse().map((r) => [...r].map((c) => (/[a-zA-Z]/.test(c) ? swap(c) : c)).join(""));
    const castling = cast === "-" ? "-" : [...cast].map(swap).sort((a, b) => ("KQkq".indexOf(a) < "KQkq".indexOf(b) ? -1 : 1)).join("");
    const epSq = ep === "-" ? "-" : ep[0] + String(9 - Number(ep[1]));
    return `${rows.join("/")} ${turn === "w" ? "b" : "w"} ${castling} ${epSq} 0 1`;
}
for (const [name, fen, counts] of PERFT) eq(`perft mirrored ${name}`, counts.slice(0, 3).map((_, i) => perft(parseFen(mirror(fen)), i + 1)), counts.slice(0, 3));
for (const [name, fen, counts] of PERFT) eq(`perft ${name}`, counts.map((_, i) => perft(parseFen(fen), i + 1)), counts);

// ---------- the rules ----------
eq("fen round trip", [START_FEN, "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1"].map((f) => toFen(parseFen(f)) === f), [true, true, true]);
eq("a bad FEN is refused", (() => { try { parseFen("8/8/8 w"); return "no error"; } catch { return "error"; } })(), "error");
eq("castling gives both sides", names("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1").filter((m) => m === "e1g1" || m === "e1c1"), ["e1c1", "e1g1"]);
eq("no castling through an attacked square", names("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1").length > 0 && names("4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1").includes("e1g1"), false);
eq("no castling out of check", names("4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1").some((m) => m === "e1g1" || m === "e1c1"), false);
eq("no castling after the rights are lost", names("r3k2r/8/8/8/8/8/8/R3K2R w - - 0 1").some((m) => m === "e1g1"), false);
eq("castling moves the rook too", (() => { const p = parseFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"); const n = makeMove(p, moveByName(p, "e1g1")!); return [n.board[sqOf("g1")], n.board[sqOf("f1")], n.board[sqOf("h1")], n.castling]; })(), ["K", "R", "", "kq"]);
eq("moving a rook loses that side's right", makeMove(parseFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"), moveByName(parseFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"), "h1h5")!).castling, "Qkq");
eq("a pawn can jump two only from its start", [names("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1").includes("e2e4"), names("4k3/8/8/8/8/4P3/8/4K3 w - - 0 1").includes("e3e5")], [true, false]);
eq("en passant is offered, and only right after the jump", [names("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1").includes("e5d6"), names("4k3/8/8/3pP3/8/8/8/4K3 w - - 0 1").includes("e5d6")], [true, false]);
eq("en passant removes the jumped pawn", (() => { const p = parseFen("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1"); const n = makeMove(p, moveByName(p, "e5d6")!); return [n.board[sqOf("d5")], n.board[sqOf("d6")]]; })(), ["", "P"]);
eq("a double step sets the en passant square", (() => { const p = parseFen("4k3/3p4/8/8/8/8/8/4K3 b - - 0 1"); return toFen(makeMove(p, moveByName(p, "d7d5")!)).split(" ")[3]; })(), "d6");
eq("promotion gives four choices", names("4k3/P7/8/8/8/8/8/4K3 w - - 0 1").filter((m) => m.startsWith("a7a8")), ["a7a8b", "a7a8n", "a7a8q", "a7a8r"]);
eq("a pinned piece cannot move off the line", names("4r3/8/8/8/8/8/4N3/4K3 w - - 0 1").some((m) => m.startsWith("e2")), false);
eq("a king cannot step next to the other king", names("8/8/8/8/8/3k4/8/3K4 w - - 0 1").some((m) => ["d1c2", "d1d2", "d1e2"].includes(m)), false);
eq("in check you must answer the check", names("4k3/8/8/8/8/8/8/r3K3 w - - 0 1"), ["e1d2", "e1e2", "e1f2"]);
eq("fool's mate", (() => { const p = parseFen("rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 1"); return status(makeMove(p, moveByName(p, "d8h4")!)); })(), "checkmate");
eq("stalemate", status(parseFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")), "stalemate");
eq("checkmate with a rook", status(parseFen("R5k1/5ppp/8/8/8/8/8/4K3 b - - 0 1")), "checkmate");
eq("attacked and inCheck", [attacked(parseFen("4k3/8/8/8/8/8/8/r3K3 w - - 0 1"), sqOf("e1"), "b"), inCheck(parseFen("4k3/8/8/8/8/8/8/r3K3 w - - 0 1"), "w"), inCheck(parseFen(START_FEN), "w")], [true, true, false]);

// ---------- the solvers and the bots ----------
eq("mate in 1 finds only the mating move", forcedMates(parseFen("6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1"), 1).map(moveName), ["a1a8"]);
eq("mate in 1 finds no move when there is none", forcedMates(parseFen(START_FEN), 1).length, 0);
eq("mate in 2", forcedMates(parseFen("6k1/8/5K2/8/8/8/8/R7 w - - 0 1"), 2).map(moveName), ["a1h1"]);
for (let seed = 1; seed <= 30; seed++) {
    const rnd = seeded(seed);
    let p = parseFen(START_FEN);
    let plies = 0;
    for (; plies < 160; plies++) {
        const moves = legalMoves(p);
        if (!moves.length) break;
        const mv = (plies % 2 ? randomBot : seed % 3 === 0 ? babyBot : randomBot)(p, rnd);
        if (!mv || !moves.some((m) => moveName(m) === moveName(mv))) {
            fail("bots play legal moves", `seed ${seed}: illegal move`);
            break;
        }
        p = makeMove(p, mv);
        const kings = p.board.filter((c) => c === "K" || c === "k").length;
        if (kings !== 2) {
            fail("kings are never captured", `seed ${seed}: ${toFen(p)}`);
            break;
        }
    }
}

// ---------- the missions ----------
eq("mission ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
for (const w of WORLDS.keys()) if (missions.filter((m) => m.world === w).length < 2) fail("worlds", `world ${w} has fewer than 2 missions`);
const answers = new Set<number>();
for (const [i, m] of missions.entries()) {
    const where = `mission ${i + 1} ${m.id}`;
    try {
        parseFen(m.fen);
    } catch (e) {
        fail(where, `bad FEN: ${e}`);
        continue;
    }
    if (!m.story || !m.goal || !m.hint || !m.learned) fail(where, "missing text");
    if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3 || m.quiz.answer < 0 || m.quiz.answer > 2) fail(where, "bad quiz");
    answers.add(m.quiz.answer);
    const start = startPlay(m);
    if (start.done) fail(where, "done at the start");
    const p0 = start.pos;

    if (m.kind === "reach") {
        const par = questPar(m);
        if (par !== m.par) fail(where, `par is ${m.par} but the shortest route is ${par}`);
        let s = startPlay(m);
        for (let n = 0; n < 30 && !s.done; n++) {
            const mv = hintMove(m, s);
            if (!mv) {
                fail(where, "no hint move");
                break;
            }
            s = applyMove(m, s, mv);
        }
        if (!s.done || s.moves !== par || s.earned !== 3) fail(where, `following the hints did not collect everything in ${par} moves (moves ${s.moves}, done ${s.done})`);
        // a long way round still passes, with fewer stars
        const wander = (() => {
            let t = startPlay(m);
            for (let n = 0; n < 60 && !t.done; n++) {
                const mv = n < 2 ? legalMoves(t.pos).find((x) => !(m.stars ?? []).includes("abcdefgh"[x.to & 7] + ((x.to >> 3) + 1))) ?? hintMove(m, t) : hintMove(m, t);
                if (mv) t = applyMove(m, t, mv);
            }
            return t;
        })();
        if (!wander.done) fail(where, "a longer route did not finish");
        if (start.pos.board.filter((c) => c !== "").length > 4 && m.id === "rook") fail(where, "too many pieces");
    } else if (m.kind === "mate1") {
        const mates = forcedMates(p0, 1);
        if (!mates.length) fail(where, "no mate in 1 exists");
        for (const mv of legalMoves(p0)) {
            const r = applyMove(m, startPlay(m), mv);
            const isMate = mates.some((x) => moveName(x) === moveName(mv));
            if (r.done !== isMate) fail(where, `${moveName(mv)} should ${isMate ? "" : "not "}complete the mission`);
            if (!isMate && (r.message === "" || toFen(r.pos) !== toFen(p0))) fail(where, "a wrong move must explain and reset");
        }
        if (forcedMates(p0, 1).length > 2) fail(where, "too many mating moves for a puzzle");
    } else if (m.kind === "mate2") {
        if (forcedMates(p0, 1).length) fail(where, "this is a mate in 1, not in 2");
        const firsts = forcedMates(p0, 2);
        if (!firsts.length) fail(where, "no mate in 2 exists");
        for (const mv of legalMoves(p0)) {
            const r = applyMove(m, startPlay(m), mv);
            const good = firsts.some((x) => moveName(x) === moveName(mv));
            if (good !== (r.phase === 2)) fail(where, `${moveName(mv)} should ${good ? "" : "not "}start a mate in 2`);
            if (good) {
                if (!r.reply) fail(where, "the bot must reply");
                const finish = forcedMates(r.pos, 1);
                if (!finish.length) fail(where, `after ${moveName(mv)} and the reply there is no mate in 1`);
                const end = applyMove(m, r, finish[0]);
                if (!end.done) fail(where, "the final mate was not accepted");
                for (const w of legalMoves(r.pos)) if (!finish.some((x) => moveName(x) === moveName(w)) && applyMove(m, r, w).done) fail(where, "a non-mate was accepted in phase 2");
            }
        }
    } else if (m.kind === "win") {
        const accepted = legalMoves(p0).filter((mv) => applyMove(m, startPlay(m), mv).done);
        if (accepted.length < 1 || accepted.length > 3) fail(where, `${accepted.length} moves accepted`);
        const hint = hintMove(m, startPlay(m))!;
        if (!applyMove(m, startPlay(m), hint).done) fail(where, "the hint is not accepted");
        const values = legalMoves(p0).length;
        if (accepted.length === values) fail(where, "every move wins: not a puzzle");
    } else if (m.kind === "escape") {
        if (!inCheck(p0, p0.turn)) fail(where, "not in check at the start");
        if (!legalMoves(p0).every((mv) => applyMove(m, startPlay(m), mv).done)) fail(where, "every legal move escapes");
    } else if (m.kind === "castle" || m.kind === "enpassant" || m.kind === "promote") {
        const want = (mv: ReturnType<typeof legalMoves>[number]) => (m.kind === "castle" ? !!mv.castle : m.kind === "enpassant" ? !!mv.ep : !!mv.promo);
        const good = legalMoves(p0).filter(want);
        if (!good.length) fail(where, "the required move does not exist");
        for (const mv of legalMoves(p0)) {
            const r = applyMove(m, startPlay(m), mv);
            if (r.done !== want(mv)) fail(where, `${moveName(mv)} gives the wrong result`);
        }
    } else if (m.kind === "play") {
        for (let seed = 1; seed <= 40; seed++) {
            const rnd = seeded(seed * 7);
            let s = startPlay(m);
            let n = 0;
            for (; n < 80 && !s.done; n++) {
                const mv = hintMove(m, s);
                if (!mv) {
                    fail(where, "the teacher has no move");
                    break;
                }
                const before = s.pos;
                s = applyMove(m, s, mv, rnd);
                if (s.pos === before) fail(where, "the board did not change");
                if (s.moves === 0 && s.message.startsWith("Stalemate")) fail(where, `the teacher stalemated the bot (seed ${seed})`);
            }
            if (!s.done) {
                fail(where, `seed ${seed}: not mated within 80 moves`);
                break;
            }
        }
    }
}
eq("quiz answers are spread over positions", answers.size, 3);
// a fresh mate-in-2 retry keeps the progress: a wrong second move goes back to the position after the reply
{
    const m = missions.find((x) => x.id === "m2-ladder")!;
    let s = startPlay(m);
    s = applyMove(m, s, forcedMates(s.pos, 2)[0]);
    const base = s.base;
    const wrong = legalMoves(s.pos).find((mv) => !forcedMates(s.pos, 1).some((x) => moveName(x) === moveName(mv)))!;
    const r = applyMove(m, s, wrong);
    eq("mate in 2: a wrong second move goes back to the position after the reply", [r.pos === base, r.phase, r.done], [true, 2, false]);
}

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${missions.length} missions in ${WORLDS.length} worlds; the engine matches published move counts on ${PERFT.length} positions`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
