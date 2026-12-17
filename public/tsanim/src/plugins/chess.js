/**
 * Chess for clanim: a board, pieces from a FEN position, and animated moves.
 *
 *     import * as chess from "./plugins/chess.js";
 *
 *     defscene("opening",
 *       chess.setup(chess.start),                       // board + pieces
 *       chess.moves(chess.start, ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5"]));
 *
 * Pieces are mobjects with ids "piece-<square>" from the starting position, so you can also
 * animate them yourself: indicate(chess.pieceId("e1")).
 * Options (all functions): size (board width, default 6), at [x, y], light / dark square
 * colours, coords true for a-h / 1-8 labels.
 */
import * as m from "../clanim/index.js";
                                                  

export const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

                                                                                                                              

const defaults = { size: 6, at: [0, 0], light: "#EEEED2", dark: "#769656", coords: true };

const glyphs                         = {
  K: "\u2654", Q: "\u2655", R: "\u2656", B: "\u2657", N: "\u2658", P: "\u2659",
  k: "\u265A", q: "\u265B", r: "\u265C", b: "\u265D", n: "\u265E", p: "\u265F",
};

const ch = (code        ) => String.fromCharCode(code);

/** Scene point at the centre of a square like "e4". */
export function squareCenter(sq        , opts            = {})                   {
  const { size, at } = { ...defaults, ...opts };
  const cell = size / 8;
  const file = sq.charCodeAt(0) - 97;
  const rank = parseInt(sq.slice(1)) - 1;
  return [at[0] + cell * (file - 3.5), at[1] + cell * (rank - 3.5)];
}

/** The 64 squares (and optional coordinates) as one group. */
export function board(opts            = {})          {
  const o = { ...defaults, ...opts };
  const { size, light, dark, coords } = o;
  const cell = size / 8;
  const sqs            = [];
  for (let f = 0; f < 8; f++) {
    for (let r = 0; r < 8; r++) {
      sqs.push(m.square({
        side: cell, at: squareCenter(ch(97 + f) + (r + 1), o),
        color: (f + r) % 2 === 0 ? dark : light, fillOpacity: 1, strokeWidth: 0,
      }));
    }
  }
  const labels            = [];
  if (coords) {
    for (let f = 0; f < 8; f++) {
      const [x, y] = squareCenter(ch(97 + f) + "1", o);
      labels.push(m.text(ch(97 + f), { fontSize: 22, color: "grey", at: [x + 0, y + -0.7 * cell] }));
    }
    for (let r = 0; r < 8; r++) {
      const [x, y] = squareCenter("a" + (r + 1), o);
      labels.push(m.text(String(r + 1), { fontSize: 22, color: "grey", at: [x + -0.75 * cell, y + 0] }));
    }
  }
  return m.group([...sqs, ...labels]);
}

/** FEN -> { e1: "K", ... } (only the piece placement field is used). */
export function parseFen(fen        )                         {
  const out                         = {};
  fen.split(" ")[0].split("/").forEach((row, ri) => {
    const rank = 8 - ri;
    let file = 0;
    for (const c of row) {
      if (/^\d$/.test(c)) file += parseInt(c);
      else { out[ch(97 + file) + rank] = c; file++; }
    }
  });
  return out;
}

/** Id of the piece that started on `sq`: "piece-e2". */
export function pieceId(sq        )         {
  return `piece-${sq}`;
}

/** A piece mobject: c is a FEN letter (K Q R B N P white, lower case black). */
export function piece(c        , sq        , opts            = {})          {
  const o = { ...defaults, ...opts };
  return m.text(glyphs[c], { fontSize: 0.95 * (o.size / 8) * 80, color: "#111111", at: squareCenter(sq, o), z: 1 });
}

/** Steps that show the board and the pieces of a FEN position. */
export function setup(fen        , opts            = {})        {
  return [
    m.add("board", board(opts)),
    Object.entries(parseFen(fen)).map(([sq, c]) => m.add(pieceId(sq), piece(c, sq, opts))),
  ];
}

/**
 * Steps that play moves like "e2e4" from a FEN position: the piece slides over, a captured
 * piece fades out. Castling moves the rook too. Pawns that reach the last rank become queens
 * (or the letter after the move: "e7e8n").
 */
export function moves(fen        , mvs          , opts            = {})        {
  const { runTime = 0.8 } = opts;
  const letters0 = parseFen(fen);
  let occ                         = Object.fromEntries(Object.keys(letters0).map(sq => [sq, pieceId(sq)]));
  let lt                         = letters0;
  const steps        = [];
  for (const mv of mvs) {
    const from = mv.slice(0, 2), to = mv.slice(2, 4), promo                     = mv[4];
    const id = occ[from], victim = occ[to];
    const c = lt[from];
    let castle                              ;
    if ((c === "K" || c === "k") && Math.abs(to.charCodeAt(0) - from.charCodeAt(0)) === 2) {
      const r = from.slice(1);
      castle = to[0] === "g" ? ["h" + r, "f" + r] : ["a" + r, "d" + r];
    }
    let promote                    ;
    if ((c === "P" || c === "p") && (to.slice(1) === "1" || to.slice(1) === "8")) {
      const q = promo ?? "q";
      promote = c === "P" ? q.toUpperCase()[0] : q.toLowerCase()[0];
    }
    steps.push(m.play({ runTime },
      m.moveTo(id, squareCenter(to, opts)),
      victim ? m.fadeOut(victim) : undefined,
      castle ? m.moveTo(occ[castle[0]], squareCenter(castle[1], opts)) : undefined));
    const { [from]: _o, ...occ1 } = occ;
    const { [from]: _l, ...lt1 } = lt;
    let occ2                         = { ...occ1, [to]: id };
    let lt2                         = { ...lt1, [to]: promote ?? c };
    if (castle) {
      const { [castle[0]]: _a, ...occ3 } = occ2;
      const { [castle[0]]: _b, ...lt3 } = lt2;
      occ2 = { ...occ3, [castle[1]]: occ[castle[0]] };
      lt2 = { ...lt3, [castle[1]]: lt[castle[0]] };
    }
    occ = occ2; lt = lt2;
    if (promote) steps.push(m.play({ runTime: 0.4 }, m.transform(id, piece(promote, to, opts))));
  }
  return steps;
}

m.registerPlugin("clanim.plugin.chess", { start, board, squareCenter, parseFen, pieceId, piece, setup, moves });
