/** Example for the chess plugin. */
import { defscene, play, write, title, wait, indicate } from "../clanim/index.ts";
import * as chess from "../plugins/chess.ts";

defscene("chess-opening",
  play(write("title", title("Ruy Lopez", { at: [0, 3.6], fontSize: 40 }))),
  chess.setup(chess.start, { size: 6, at: [0, -0.3] }),
  wait(0.5),
  chess.moves(chess.start, ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "a7a6", "b5c6", "d7c6", "e1g1"],
    { size: 6, at: [0, -0.3] }),
  play(indicate(chess.pieceId("e1"))),
  wait());
