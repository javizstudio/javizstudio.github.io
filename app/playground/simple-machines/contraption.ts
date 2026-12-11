// The chain-reaction builder: every piece takes one kind of action and gives another.
// The chain works when each piece gets the action the piece before it gives, and the bell gets a push.

export type Signal = "push" | "roll" | "drop" | "pull" | "spin";
export type PieceMachine = "lever" | "wheel" | "pulley" | "ramp" | "wedge" | "screw" | "gears" | "helper";

export type Piece = { id: string; name: string; emoji: string; machine: PieceMachine; takes: Signal; gives: Signal; how: string };

export const PIECES: Piece[] = [
    { id: "ramp", name: "Ramp", emoji: "📐", machine: "ramp", takes: "push", gives: "roll", how: "A push sets the ball rolling down the ramp." },
    { id: "lever", name: "Seesaw lever", emoji: "⚖️", machine: "lever", takes: "roll", gives: "push", how: "The ball hits one end and the other end swings up with a push." },
    { id: "wedge", name: "Wedge", emoji: "🔺", machine: "wedge", takes: "push", gives: "drop", how: "The wedge is knocked out and a weight drops." },
    { id: "pulley", name: "Pulley", emoji: "🪝", machine: "pulley", takes: "drop", gives: "pull", how: "The falling weight pulls a rope over the pulley." },
    { id: "wheel", name: "Wheel and axle", emoji: "☸️", machine: "wheel", takes: "pull", gives: "spin", how: "The rope winds round the axle and a crank spins." },
    { id: "gears", name: "Gears", emoji: "⚙️", machine: "gears", takes: "spin", gives: "spin", how: "The spin passes to the next gear." },
    { id: "screw", name: "Screw", emoji: "🔩", machine: "screw", takes: "spin", gives: "push", how: "The spinning screw pushes a rod forward." },
    { id: "dominoes", name: "Dominoes", emoji: "🧱", machine: "helper", takes: "push", gives: "push", how: "A row of dominoes passes the push along." },
];

export const SIGNAL_TEXT: Record<Signal, string> = { push: "a push", roll: "a rolling ball", drop: "a falling weight", pull: "a rope pull", spin: "a spin" };
/** The bell rings when it gets a push. */
export const BELL_TAKES: Signal = "push";

export const pieceById = (id: string) => PIECES.find((p) => p.id === id);

export type RunStep = { id: string; got: Signal; ok: boolean };
export type RunResult = { rang: boolean; steps: RunStep[]; brokenAt: number; reason: string };

/** Runs the chain: start signal, then each slot in turn, then the bell. An empty slot ("") breaks the chain. */
export function runChain(start: Signal, ids: string[]): RunResult {
    const steps: RunStep[] = [];
    let sig = start;
    for (let i = 0; i < ids.length; i++) {
        const p = pieceById(ids[i]);
        if (!p) return { rang: false, steps, brokenAt: i, reason: `Slot ${i + 1} is empty, so the action stops there.` };
        if (p.takes !== sig) {
            steps.push({ id: p.id, got: sig, ok: false });
            return { rang: false, steps, brokenAt: i, reason: `${p.name} needs ${SIGNAL_TEXT[p.takes]}, but it gets ${SIGNAL_TEXT[sig]}.` };
        }
        steps.push({ id: p.id, got: sig, ok: true });
        sig = p.gives;
    }
    if (sig !== BELL_TAKES) return { rang: false, steps, brokenAt: ids.length, reason: `The bell needs ${SIGNAL_TEXT[BELL_TAKES]}, but it gets ${SIGNAL_TEXT[sig]}.` };
    return { rang: true, steps, brokenAt: -1, reason: "Ding! The bell rings." };
}
