// The tap-key decoder. It looks at how long each press and each pause lasted, decides dot or dash,
// and adapts its idea of one unit to the speed of the sender. Pure functions, no timers.
import { charForCode, unitMs, wpmForUnit } from "./morse";

export type KeyState = {
    unit: number; // current guess for one unit, in ms
    symbols: string; // dots and dashes of the letter being sent
    text: string; // decoded text so far
    presses: number;
};

export const MIN_UNIT = 25; // about 48 wpm
export const MAX_UNIT = 300; // about 4 wpm
const MIN_PRESS = 15; // shorter presses are contact bounce

export const startKey = (wpm: number): KeyState => ({ unit: unitMs(wpm), symbols: "", text: "", presses: 0 });

export const keyWpm = (s: KeyState) => wpmForUnit(s.unit);

/** A press shorter than two units is a dot, longer is a dash. The unit follows the sender. */
export function keyPress(s: KeyState, ms: number): KeyState {
    if (ms < MIN_PRESS) return s;
    const dash = ms >= 2 * s.unit;
    const seen = dash ? ms / 3 : ms;
    const w = s.presses < 6 ? 0.5 : 0.3; // learn fast at the start
    const unit = Math.min(MAX_UNIT, Math.max(MIN_UNIT, (1 - w) * s.unit + w * seen));
    return { ...s, unit, symbols: (s.symbols + (dash ? "-" : ".")).slice(0, 8), presses: s.presses + 1 };
}

/**
 * Call with the length of the pause after a press. 2 units or more ends the letter,
 * 5 units or more also ends the word. Calling it again with a longer pause is safe.
 */
export function keyIdle(s: KeyState, idleMs: number): KeyState {
    let { symbols, text } = s;
    if (idleMs >= 2 * s.unit && symbols) {
        text += charForCode(symbols) ?? "?";
        symbols = "";
    }
    if (idleMs >= 5 * s.unit && !symbols && text && !text.endsWith(" ")) text += " ";
    return symbols === s.symbols && text === s.text ? s : { ...s, symbols, text };
}

export const keyClear = (s: KeyState): KeyState => ({ ...s, symbols: "", text: "" });

export const keyBackspace = (s: KeyState): KeyState => (s.symbols ? { ...s, symbols: "" } : { ...s, text: s.text.slice(0, -1) });
