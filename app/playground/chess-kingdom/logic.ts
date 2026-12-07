// The rules of each kind of chess mission, kept apart from the screen so the tests can play them.
// A mission is checked by the engine, not by a fixed answer: any move that mates is a mate, any move that wins
// as much material as the best move is a win.

import { babyBot, forcedMates, inCheck, kingSquare, legalMoves, makeMove, material, moveName, moveValues, other, parseFen, status, sqOf, type Move, type Pos } from "./engine";

export type Kind = "reach" | "escape" | "castle" | "enpassant" | "promote" | "mate1" | "win" | "mate2" | "play";

export type ChessMission = {
    id: string;
    world: number;
    icon: string;
    title: string;
    story: string;
    goal: string;
    learned: string;
    quiz: { question: string; options: string[]; answer: number };
    kind: Kind;
    fen: string;
    hint: string;
    /** reach: the stars to collect (a star can sit on an enemy piece to capture it) */
    stars?: string[];
    /** reach / play: the number of moves that earns 3 stars */
    par?: number;
};

export type Play = {
    pos: Pos;
    /** the position a retry goes back to (the start, or the one after the bot's reply in a mate in 2) */
    base: Pos;
    collected: string[];
    moves: number;
    phase: 1 | 2;
    done: boolean;
    earned: number;
    message: string;
    /** the last move, for highlighting */
    last?: Move;
    /** the bot's reply, for highlighting */
    reply?: Move;
};

export const startPlay = (m: ChessMission): Play => {
    const pos = parseFen(m.fen);
    return { pos, base: pos, collected: [], moves: 0, phase: 1, done: false, earned: 0, message: "" };
};

/** Shortest number of moves to collect every star, found by trying all move orders (breadth first). */
export function questPar(m: ChessMission): number {
    const stars = new Set(m.stars ?? []);
    const start = parseFen(m.fen);
    const color = start.turn;
    const key = (p: Pos, got: string) => p.board.join(",") + "|" + got;
    const seen = new Set([key(start, "")]);
    let layer: { pos: Pos; got: string[] }[] = [{ pos: start, got: [] }];
    for (let depth = 1; depth <= 12; depth++) {
        const next: typeof layer = [];
        for (const { pos, got } of layer) {
            for (const mv of legalMoves({ ...pos, turn: color })) {
                const sq = sqName2(mv.to);
                const g = stars.has(sq) && !got.includes(sq) ? [...got, sq].sort() : got;
                if (g.length === stars.size) return depth;
                const np = { ...makeMove({ ...pos, turn: color }, mv), turn: color };
                const k = key(np, g.join());
                if (!seen.has(k)) {
                    seen.add(k);
                    next.push({ pos: np, got: g });
                }
            }
        }
        layer = next;
    }
    return Infinity;
}
const sqName2 = (sq: number) => "abcdefgh"[sq & 7] + ((sq >> 3) + 1);

const starsFor = (moves: number, par: number) => (moves <= par ? 3 : moves <= par + 2 ? 2 : 1);

/** A move that makes progress on a "play" mission (mate with the queen or rook). Mates in up to 3, else a safe move that boxes the king in. */
export function teacherMove(p: Pos): Move | undefined {
    const moves = legalMoves(p);
    if (!moves.length) return undefined;
    for (let n = 1; n <= 3; n++) {
        const m = forcedMates(p, n)[0];
        if (m) return m;
    }
    const me = p.turn;
    const foe = other(me);
    let best: Move | undefined;
    let bestScore = -Infinity;
    for (const m of moves) {
        const next = makeMove(p, m);
        if (status(next) === "stalemate") continue;
        // never leave a piece where the enemy king takes it for free
        const k = kingSquare(next, foe);
        const lost = material(next) * (me === "w" ? 1 : -1) < material(p) * (me === "w" ? 1 : -1);
        if (lost) continue;
        const foeMoves = legalMoves(next);
        const fk = kingSquare(next, foe);
        const ok = kingSquare(next, me);
        const edge = Math.min(fk & 7, 7 - (fk & 7), fk >> 3, 7 - (fk >> 3));
        const dist = Math.max(Math.abs((fk & 7) - (ok & 7)), Math.abs((fk >> 3) - (ok >> 3)));
        const score = -foeMoves.length * 10 - edge * 6 - dist * 2 + (inCheck(next, foe) ? -3 : 0) + (k >= 0 ? 0 : 0);
        if (score > bestScore) {
            bestScore = score;
            best = m;
        }
    }
    return best ?? moves[0];
}

/** What a kind teacher would suggest right now (used by "Show me") */
export function hintMove(m: ChessMission, s: Play): Move | undefined {
    const p = s.pos;
    const moves = legalMoves(p);
    switch (m.kind) {
        case "reach": {
            // the first move of a shortest route
            const stars = new Set(m.stars ?? []);
            const color = p.turn;
            const key = (q: Pos, got: string) => q.board.join(",") + "|" + got;
            const seen = new Set([key(p, s.collected.slice().sort().join())]);
            let layer = [{ pos: p, got: s.collected.slice().sort(), first: undefined as Move | undefined }];
            for (let depth = 1; depth <= 12; depth++) {
                const next: typeof layer = [];
                for (const { pos, got, first } of layer) {
                    for (const mv of legalMoves({ ...pos, turn: color })) {
                        const sq = sqName2(mv.to);
                        const g = stars.has(sq) && !got.includes(sq) ? [...got, sq].sort() : got;
                        const f = first ?? mv;
                        if (g.length === stars.size) return f;
                        const np = { ...makeMove({ ...pos, turn: color }, mv), turn: color };
                        const k = key(np, g.join());
                        if (!seen.has(k)) {
                            seen.add(k);
                            next.push({ pos: np, got: g, first: f });
                        }
                    }
                }
                layer = next;
            }
            return undefined;
        }
        case "escape":
            return moves[0];
        case "castle":
            return moves.find((x) => x.castle);
        case "enpassant":
            return moves.find((x) => x.ep);
        case "promote":
            return moves.find((x) => x.promo?.toLowerCase() === "q");
        case "mate1":
            return forcedMates(p, 1)[0];
        case "mate2":
            return (s.phase === 1 ? forcedMates(p, 2) : forcedMates(p, 1))[0];
        case "win": {
            const v = moveValues(p, 3);
            const best = Math.max(...v.map((x) => x.value));
            return v.find((x) => x.value === best)?.move;
        }
        case "play":
            return teacherMove(p);
    }
}

/** The bot's answer to a move in a mate in 2: the first reply that is not a stalemate */
function mateReply(pos: Pos): Move | undefined {
    const replies = legalMoves(pos);
    return replies.find((r) => status(makeMove(pos, r)) !== "stalemate") ?? replies[0];
}

/** Apply the player's move to a mission. Returns the new state; wrong tries go back to `base` with a friendly message. */
export function applyMove(m: ChessMission, s: Play, move: Move, rnd: () => number = Math.random): Play {
    if (s.done) return s;
    const retry = (message: string): Play => ({ ...s, pos: s.base, collected: m.kind === "reach" ? s.collected : [], message, last: move, reply: undefined });
    const played = makeMove(s.pos, move);
    const count = s.moves + 1;
    switch (m.kind) {
        case "reach": {
            const sq = sqName2(move.to);
            const stars = m.stars ?? [];
            const collected = stars.includes(sq) && !s.collected.includes(sq) ? [...s.collected, sq] : s.collected;
            const pos = { ...played, turn: s.pos.turn };
            const done = collected.length === stars.length;
            return { ...s, pos, base: pos, collected, moves: count, done, earned: done ? starsFor(count, m.par ?? count) : 0, last: move, reply: undefined, message: done ? "⭐ You collected every star!" : collected.length > s.collected.length ? "⭐ Got one!" : "" };
        }
        case "escape":
            return { ...s, pos: played, moves: count, done: true, earned: 3, last: move, message: "Phew! You got out of check." };
        case "castle":
            return move.castle ? { ...s, pos: played, moves: count, done: true, earned: 3, last: move, message: "You castled! The king is safe and the rook is ready." } : retry("Good move, but this time castle: move the KING two squares sideways.");
        case "enpassant":
            return move.ep ? { ...s, pos: played, moves: count, done: true, earned: 3, last: move, message: "En passant! You captured the pawn as it ran past." } : retry("Not that one. Look at the pawn that just jumped two squares: capture it as if it had moved only one.");
        case "promote":
            return move.promo ? { ...s, pos: played, moves: count, done: true, earned: 3, last: move, message: "Your pawn became a queen!" } : retry("Push the pawn to the last row.");
        case "mate1": {
            const st = status(played);
            if (st === "checkmate") return { ...s, pos: played, moves: count, done: true, earned: 3, last: move, message: "Checkmate!" };
            return retry(st === "stalemate" ? "Stalemate: the king cannot move but is not in check, so it is a draw. Try again." : "That is not checkmate: the king can still escape, block or capture. Try again.");
        }
        case "win": {
            const v = moveValues(s.base, 3);
            const best = Math.max(...v.map((x) => x.value));
            const mine = v.find((x) => moveName(x.move) === moveName(move))!.value;
            if (mine >= best) return { ...s, pos: played, moves: count, done: true, earned: 3, last: move, message: "You win material!" };
            return retry("Not the best move. Look for a piece that is not protected, or a move that attacks two things at once.");
        }
        case "mate2": {
            if (status(played) === "checkmate") return { ...s, pos: played, moves: count, done: true, earned: 3, last: move, message: "Checkmate!" };
            if (s.phase === 1) {
                if (!forcedMates(s.pos, 2).some((x) => moveName(x) === moveName(move))) return retry("That does not force checkmate next move. Look for a move that leaves the king no good answer.");
                const reply = mateReply(played)!;
                const after = makeMove(played, reply);
                return { ...s, pos: after, base: after, moves: count, phase: 2, last: move, reply, message: "Now finish it: checkmate in one more move!" };
            }
            return retry("Not checkmate yet. Look at the king's escape squares.");
        }
        case "play": {
            const st = status(played);
            if (st === "checkmate") return { ...s, pos: played, moves: count, done: true, earned: starsFor(count, m.par ?? count), last: move, message: "Checkmate! You beat the Baby Bot!" };
            if (st === "stalemate") return { ...s, pos: s.base, base: s.base, moves: 0, message: "Stalemate: the bot has no move but is not in check. It is a draw! The board is reset: try again and leave the king a square to move to.", last: move, reply: undefined };
            const reply = babyBot(played, rnd);
            const after = reply ? makeMove(played, reply) : played;
            return { ...s, pos: after, moves: count, last: move, reply, message: "" };
        }
    }
}

export const goalSquares = (m: ChessMission) => (m.stars ?? []).map(sqOf);
