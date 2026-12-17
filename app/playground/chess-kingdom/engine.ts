// A small chess engine: legal moves (check, castling, en passant, promotion), checkmate and stalemate,
// a solver for "mate in n", a material search for tactics puzzles, and a gentle "baby bot". No React here.
// Squares are numbers 0..63: 0 = a1, 7 = h1, 56 = a8, 63 = h8. Pieces are letters: capital = white, small = black.

export type Color = "w" | "b";
export type Pos = {
    board: string[]; // 64 items, "" for an empty square
    turn: Color;
    /** castling rights: any of K Q k q */
    castling: string;
    /** square a pawn can be captured on by en passant, or -1 */
    ep: number;
    halfmove: number;
    fullmove: number;
};
export type Move = { from: number; to: number; piece: string; captured: string; promo?: string; castle?: "K" | "Q"; ep?: boolean; double?: boolean };

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export const file = (sq: number) => sq & 7;
export const rank = (sq: number) => sq >> 3;
export const sqName = (sq: number) => "abcdefgh"[file(sq)] + (rank(sq) + 1);
export const sqOf = (name: string) => {
    const f = "abcdefgh".indexOf(name[0]);
    const r = Number(name[1]) - 1;
    if (f < 0 || !(r >= 0 && r < 8) || name.length !== 2) throw new Error(`bad square ${name}`);
    return r * 8 + f;
};
export const colorOf = (p: string): Color | null => (p === "" ? null : p === p.toUpperCase() ? "w" : "b");
export const other = (c: Color): Color => (c === "w" ? "b" : "w");
export const moveName = (m: Move) => sqName(m.from) + sqName(m.to) + (m.promo ? m.promo.toLowerCase() : "");

export function parseFen(fen: string): Pos {
    const [placement, turn = "w", castling = "-", ep = "-", half = "0", full = "1"] = fen.trim().split(/\s+/);
    const rows = placement.split("/");
    if (rows.length !== 8) throw new Error(`bad FEN: ${fen}`);
    const board: string[] = Array(64).fill("");
    rows.forEach((row, i) => {
        let f = 0;
        for (const ch of row) {
            if (/\d/.test(ch)) f += Number(ch);
            else {
                if (!/[pnbrqkPNBRQK]/.test(ch)) throw new Error(`bad piece ${ch} in FEN`);
                board[(7 - i) * 8 + f++] = ch;
            }
        }
        if (f !== 8) throw new Error(`bad row ${row} in FEN`);
    });
    return { board, turn: turn === "b" ? "b" : "w", castling: castling === "-" ? "" : castling, ep: ep === "-" ? -1 : sqOf(ep), halfmove: Number(half), fullmove: Number(full) };
}

export function toFen(p: Pos): string {
    const rows: string[] = [];
    for (let r = 7; r >= 0; r--) {
        let row = "";
        let empty = 0;
        for (let f = 0; f < 8; f++) {
            const c = p.board[r * 8 + f];
            if (c === "") empty++;
            else {
                if (empty) row += empty;
                empty = 0;
                row += c;
            }
        }
        rows.push(row + (empty || ""));
    }
    return `${rows.join("/")} ${p.turn} ${p.castling || "-"} ${p.ep < 0 ? "-" : sqName(p.ep)} ${p.halfmove} ${p.fullmove}`;
}

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const at = (f: number, r: number) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1);

/** Is square `sq` attacked by a piece of colour `by`? */
export function attacked(p: Pos, sq: number, by: Color): boolean {
    const f = file(sq);
    const r = rank(sq);
    const own = (ch: string) => (by === "w" ? ch.toUpperCase() : ch.toLowerCase());
    for (const [df, dr] of KNIGHT) {
        const s = at(f + df, r + dr);
        if (s >= 0 && p.board[s] === own("n")) return true;
    }
    for (const [df, dr] of KING) {
        const s = at(f + df, r + dr);
        if (s >= 0 && p.board[s] === own("k")) return true;
    }
    // a pawn attacks diagonally forward, so it stands one rank BEHIND the square it attacks
    const pr = by === "w" ? r - 1 : r + 1;
    for (const df of [-1, 1]) {
        const s = at(f + df, pr);
        if (s >= 0 && p.board[s] === own("p")) return true;
    }
    for (const [dirs, kinds] of [[DIAG, "bq"], [ORTHO, "rq"]] as const) {
        for (const [df, dr] of dirs) {
            let cf = f + df;
            let cr = r + dr;
            while (at(cf, cr) >= 0) {
                const c = p.board[cr * 8 + cf];
                if (c !== "") {
                    if (c === own(kinds[0]) || c === own(kinds[1])) return true;
                    break;
                }
                cf += df;
                cr += dr;
            }
        }
    }
    return false;
}

export const kingSquare = (p: Pos, c: Color) => p.board.indexOf(c === "w" ? "K" : "k");
export const inCheck = (p: Pos, c: Color) => {
    const k = kingSquare(p, c);
    return k >= 0 && attacked(p, k, other(c));
};

function pseudoMoves(p: Pos): Move[] {
    const out: Move[] = [];
    const me = p.turn;
    const add = (from: number, to: number, extra: Partial<Move> = {}) => out.push({ from, to, piece: p.board[from], captured: p.board[to], ...extra });
    for (let from = 0; from < 64; from++) {
        const piece = p.board[from];
        if (piece === "" || colorOf(piece) !== me) continue;
        const kind = piece.toLowerCase();
        const f = file(from);
        const r = rank(from);
        if (kind === "p") {
            const dir = me === "w" ? 1 : -1;
            const startRank = me === "w" ? 1 : 6;
            const lastRank = me === "w" ? 7 : 0;
            const push = (to: number, extra: Partial<Move> = {}) => {
                if (rank(to) === lastRank) for (const pr of ["q", "r", "b", "n"]) add(from, to, { ...extra, promo: me === "w" ? pr.toUpperCase() : pr });
                else add(from, to, extra);
            };
            const one = at(f, r + dir);
            if (one >= 0 && p.board[one] === "") {
                push(one);
                const two = at(f, r + 2 * dir);
                if (r === startRank && p.board[two] === "") add(from, two, { double: true });
            }
            for (const df of [-1, 1]) {
                const to = at(f + df, r + dir);
                if (to < 0) continue;
                if (p.board[to] !== "" && colorOf(p.board[to]) !== me) push(to);
                else if (to === p.ep && p.board[to] === "") out.push({ from, to, piece, captured: me === "w" ? "p" : "P", ep: true });
            }
        } else if (kind === "n" || kind === "k") {
            for (const [df, dr] of kind === "n" ? KNIGHT : KING) {
                const to = at(f + df, r + dr);
                if (to >= 0 && colorOf(p.board[to]) !== me) add(from, to);
            }
            if (kind === "k") {
                const home = me === "w" ? 4 : 60;
                if (from === home && !attacked(p, from, other(me))) {
                    const rook = me === "w" ? "R" : "r";
                    const ks = me === "w" ? "K" : "k";
                    const qs = me === "w" ? "Q" : "q";
                    if (p.castling.includes(ks) && p.board[home + 3] === rook && p.board[home + 1] === "" && p.board[home + 2] === "" && !attacked(p, home + 1, other(me)) && !attacked(p, home + 2, other(me))) add(from, home + 2, { castle: "K" });
                    if (p.castling.includes(qs) && p.board[home - 4] === rook && p.board[home - 1] === "" && p.board[home - 2] === "" && p.board[home - 3] === "" && !attacked(p, home - 1, other(me)) && !attacked(p, home - 2, other(me))) add(from, home - 2, { castle: "Q" });
                }
            }
        } else {
            const dirs = kind === "b" ? DIAG : kind === "r" ? ORTHO : [...DIAG, ...ORTHO];
            for (const [df, dr] of dirs) {
                let cf = f + df;
                let cr = r + dr;
                while (at(cf, cr) >= 0) {
                    const to = cr * 8 + cf;
                    const c = p.board[to];
                    if (c === "") add(from, to);
                    else {
                        if (colorOf(c) !== me) add(from, to);
                        break;
                    }
                    cf += df;
                    cr += dr;
                }
            }
        }
    }
    return out;
}

export function makeMove(p: Pos, m: Move): Pos {
    const board = p.board.slice();
    board[m.to] = m.promo ?? m.piece;
    board[m.from] = "";
    if (m.ep) board[m.to + (p.turn === "w" ? -8 : 8)] = "";
    if (m.castle) {
        const home = p.turn === "w" ? 4 : 60;
        if (m.castle === "K") {
            board[home + 1] = board[home + 3];
            board[home + 3] = "";
        } else {
            board[home - 1] = board[home - 4];
            board[home - 4] = "";
        }
    }
    let castling = p.castling;
    const drop = (rights: string) => {
        for (const c of rights) castling = castling.replace(c, "");
    };
    if (m.piece === "K") drop("KQ");
    if (m.piece === "k") drop("kq");
    for (const sq of [m.from, m.to]) {
        if (sq === 0) drop("Q");
        if (sq === 7) drop("K");
        if (sq === 56) drop("q");
        if (sq === 63) drop("k");
    }
    return {
        board,
        turn: other(p.turn),
        castling,
        ep: m.double ? (m.from + m.to) / 2 : -1,
        halfmove: m.piece.toLowerCase() === "p" || m.captured ? 0 : p.halfmove + 1,
        fullmove: p.fullmove + (p.turn === "b" ? 1 : 0),
    };
}

/** Legal moves for the side to move. If that side has no king (a practice board), any move is allowed. */
export function legalMoves(p: Pos): Move[] {
    const hasKing = kingSquare(p, p.turn) >= 0;
    const all = pseudoMoves(p);
    return hasKing ? all.filter((m) => !inCheck(makeMove(p, m), p.turn)) : all;
}

export type Status = "playing" | "checkmate" | "stalemate";
export function status(p: Pos): Status {
    if (legalMoves(p).length) return "playing";
    return inCheck(p, p.turn) ? "checkmate" : "stalemate";
}

export function perft(p: Pos, depth: number): number {
    if (depth === 0) return 1;
    const moves = legalMoves(p);
    if (depth === 1) return moves.length;
    let n = 0;
    for (const m of moves) n += perft(makeMove(p, m), depth - 1);
    return n;
}

export function findMove(p: Pos, from: number, to: number, promo = "q"): Move | undefined {
    return legalMoves(p).find((m) => m.from === from && m.to === to && (!m.promo || m.promo.toLowerCase() === promo));
}
export function moveByName(p: Pos, name: string): Move | undefined {
    return legalMoves(p).find((m) => moveName(m) === name);
}

/** Moves of the side to move that force checkmate within n of its own moves. */
export function forcedMates(p: Pos, n: number): Move[] {
    return legalMoves(p).filter((m) => {
        const next = makeMove(p, m);
        const s = status(next);
        if (s === "checkmate") return true;
        if (n <= 1 || s === "stalemate") return false;
        return legalMoves(next).every((r) => forcedMates(makeMove(next, r), n - 1).length > 0);
    });
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export function material(p: Pos): number {
    let v = 0;
    for (const c of p.board) if (c !== "") v += (colorOf(c) === "w" ? 1 : -1) * VALUE[c.toLowerCase()];
    return v;
}

/** Negamax on material, from the point of view of the side to move */
function search(p: Pos, depth: number): number {
    const moves = legalMoves(p);
    if (!moves.length) return inCheck(p, p.turn) ? -1000 - depth : 0;
    if (depth === 0) return (p.turn === "w" ? 1 : -1) * material(p);
    let best = -Infinity;
    for (const m of moves) best = Math.max(best, -search(makeMove(p, m), depth - 1));
    return best;
}
/** Every legal move with its value after `depth` plies of best play (material only). */
export function moveValues(p: Pos, depth: number): { move: Move; value: number }[] {
    return legalMoves(p).map((move) => ({ move, value: -search(makeMove(p, move), depth - 1) }));
}

/** A gentle opponent: takes a checkmate if there is one, otherwise looks two plies ahead at material and picks among the best moves at random. */
export function babyBot(p: Pos, rnd: () => number): Move | undefined {
    const moves = legalMoves(p);
    if (!moves.length) return undefined;
    const mate = moves.find((m) => status(makeMove(p, m)) === "checkmate");
    if (mate) return mate;
    const vals = moveValues(p, 2);
    const best = Math.max(...vals.map((v) => v.value));
    const top = vals.filter((v) => v.value === best);
    return top[Math.floor(rnd() * top.length)].move;
}
/** Even gentler: any legal move */
export function randomBot(p: Pos, rnd: () => number): Move | undefined {
    const moves = legalMoves(p);
    return moves.length ? moves[Math.floor(rnd() * moves.length)] : undefined;
}

export const GLYPH: Record<string, string> = { K: "♚", Q: "♛", R: "♜", B: "♝", N: "♞", P: "♟", k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
export const PIECE_NAME: Record<string, string> = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
