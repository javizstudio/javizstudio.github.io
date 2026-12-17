// Turns the keys typed in Normal and Visual mode into one command, or says "need more keys" / "not a command".
// A command looks like:  ["x] [count] operator [count] motion      (the two counts are multiplied)
//                  or:   ["x] [count] command
// The text after : / ? is read up to Enter (Backspace edits it, Esc cancels).

export type Cmd = {
    reg?: string;
    count?: number;
    count2?: number;
    /** operator: d c y > < g~ gU gu */
    op?: string;
    /** operator doubled, like dd or gUU */
    dbl?: boolean;
    /** motion key: h j k l w W b B e E 0 ^ $ G % H M L { } n N * # ; , + - _ gg ge gE f F t T ' ` / ? */
    mkey?: string;
    /** the character after f F t T ' ` m r q @, or the text typed after / ? : */
    arg?: string;
    /** text object: iw aw i" a( ip ... */
    obj?: string;
    /** a command that is not an operator or a motion: x p u . v i a o ... and the visual-mode operators */
    key?: string;
    /** the keys without the counts and the register (what . repeats) */
    body: string[];
};

export type Parsed = { kind: "need" } | { kind: "bad" } | { kind: "ok"; cmd: Cmd };
const NEED: Parsed = { kind: "need" };
const BAD: Parsed = { kind: "bad" };

const MOTIONS = new Set(["h", "j", "k", "l", "w", "W", "b", "B", "e", "E", "0", "^", "$", "G", "%", "H", "M", "L", "{", "}", "n", "N", "*", "#", ";", ",", "+", "-", "_"]);
const ALIASES: Record<string, string> = { Left: "h", Right: "l", Up: "k", Down: "j", Home: "0", End: "$", Enter: "+", BS: "h", " ": "l" };
const NORMAL_SIMPLE = new Set(["x", "X", "s", "S", "C", "D", "Y", "p", "P", "u", "J", "~", "R", "i", "a", "I", "A", "o", "O", "v", "V", "C-v", "C-r", ".", "&"]);
const VISUAL_SIMPLE = new Set(["d", "x", "X", "D", "c", "s", "S", "C", "R", "y", "Y", ">", "<", "~", "u", "U", "J", "p", "P", "o", "O", "I", "A", "v", "V", "C-v"]);
const OBJECT_CHARS = new Set(["w", "W", "p", "(", ")", "b", "{", "}", "B", "[", "]", "<", ">", '"', "'", "`"]);

const isDigit = (k: string) => /^[0-9]$/.test(k);

type MotionParse = { r: "need" } | { r: "bad" } | { r: "ok"; mkey?: string; arg?: string; obj?: string; end: number };

function parseMotion(keys: string[], j: number, opPending: boolean): MotionParse {
    if (j >= keys.length) return { r: "need" };
    let k = keys[j];
    if (ALIASES[k]) k = ALIASES[k];
    if ((k === "i" || k === "a") && opPending) {
        if (j + 1 >= keys.length) return { r: "need" };
        const c = keys[j + 1];
        return OBJECT_CHARS.has(c) ? { r: "ok", obj: k + c, end: j + 2 } : { r: "bad" };
    }
    if (MOTIONS.has(k)) return { r: "ok", mkey: k, end: j + 1 };
    if (k === "g") {
        if (j + 1 >= keys.length) return { r: "need" };
        const c = keys[j + 1];
        if (c === "g" || c === "e" || c === "E") return { r: "ok", mkey: `g${c}`, end: j + 2 };
        return { r: "bad" };
    }
    if (k === "f" || k === "F" || k === "t" || k === "T" || k === "'" || k === "`") {
        if (j + 1 >= keys.length) return { r: "need" };
        const c = keys[j + 1];
        if (c === "Esc" || (c.length > 1 && c !== "Space")) return { r: "bad" };
        return { r: "ok", mkey: k, arg: c, end: j + 2 };
    }
    if (k === "/" || k === "?") {
        const t = readLine(keys, j + 1);
        if (t.r === "need") return { r: "need" };
        if (t.r === "bad") return { r: "bad" };
        return { r: "ok", mkey: k, arg: t.text, end: t.end };
    }
    return { r: "bad" };
}

/** Reads typed text up to Enter. Backspace removes a character; at the start it cancels. */
function readLine(keys: string[], from: number): { r: "need" } | { r: "bad" } | { r: "ok"; text: string; end: number } {
    const text: string[] = [];
    for (let i = from; i < keys.length; i++) {
        const k = keys[i];
        if (k === "Enter") return { r: "ok", text: text.join(""), end: i + 1 };
        if (k === "BS") {
            if (text.length === 0) return { r: "bad" };
            text.pop();
        } else if (k === "C-u") text.length = 0;
        else if (k.length === 1) text.push(k);
    }
    return { r: "need" };
}

/** What the command line shows while you type (the keys after the first one, with Backspace applied). */
export function typedText(keys: string[]): string {
    const text: string[] = [];
    for (let i = 1; i < keys.length; i++) {
        const k = keys[i];
        if (k === "BS") text.pop();
        else if (k === "C-u") text.length = 0;
        else if (k.length === 1) text.push(k);
    }
    return text.join("");
}

export function parseCmd(keys: string[], visual: boolean, recording: boolean): Parsed {
    let i = 0;
    let reg: string | undefined;
    let count: number | undefined;
    for (;;) {
        if (i >= keys.length) return NEED;
        const k = keys[i];
        if (k === '"') {
            if (i + 1 >= keys.length) return NEED;
            const r = keys[i + 1];
            if (!/^[a-zA-Z0-9"\-_*+]$/.test(r)) return BAD;
            reg = r;
            i += 2;
            continue;
        }
        if (/^[1-9]$/.test(k)) {
            let s = "";
            while (i < keys.length && isDigit(keys[i])) s += keys[i++];
            count = (count ?? 1) * Number(s);
            if (i >= keys.length) return NEED;
            continue;
        }
        break;
    }
    const k = keys[i];
    const make = (c: Omit<Cmd, "reg" | "count" | "body"> & { body: string[] }): Parsed => ({ kind: "ok", cmd: { reg, count, ...c } });

    if (visual) {
        if (k === "g") {
            if (i + 1 >= keys.length) return NEED;
            const c = keys[i + 1];
            if (c === "U" || c === "u" || c === "~" || c === "J") return make({ key: `g${c}`, body: [`g${c}`] });
        } else if (k === "r") {
            if (i + 1 >= keys.length) return NEED;
            const c = keys[i + 1];
            if (c === "Esc") return BAD;
            return make({ key: "r", arg: c, body: ["r", c] });
        } else if (k === ":") {
            const t = readLine(keys, i + 1);
            if (t.r !== "ok") return t.r === "need" ? NEED : BAD;
            return make({ key: ":", arg: t.text, body: keys.slice(i, t.end) });
        } else if (VISUAL_SIMPLE.has(k)) return make({ key: k, body: [k] });
        else if (k === "i" || k === "a") {
            const m = parseMotion(keys, i, true);
            if (m.r === "need") return NEED;
            if (m.r === "bad") return BAD;
            return make({ obj: m.obj, body: keys.slice(i, m.end) });
        }
        const m = parseMotion(keys, i, false);
        if (m.r === "need") return NEED;
        if (m.r === "bad") return BAD;
        return make({ mkey: m.mkey, arg: m.arg, body: keys.slice(i, m.end) });
    }

    // operators
    let op: string | undefined;
    let j = i + 1;
    if (k === "d" || k === "c" || k === "y" || k === ">" || k === "<") op = k;
    else if (k === "g") {
        if (i + 1 >= keys.length) return NEED;
        const c = keys[i + 1];
        if (c === "U" || c === "u" || c === "~") {
            op = `g${c}`;
            j = i + 2;
        }
    }
    if (op) {
        let count2: number | undefined;
        if (j < keys.length && /^[1-9]$/.test(keys[j])) {
            let s = "";
            while (j < keys.length && isDigit(keys[j])) s += keys[j++];
            count2 = Number(s);
        }
        if (j >= keys.length) return NEED;
        const last = op[op.length - 1];
        if (op.length === 2 && keys[j] === "g") {
            if (j + 1 >= keys.length) return NEED;
            if (keys[j + 1] === last) return make({ op, count2, dbl: true, body: [...op.split(""), "g", last] });
        } else if (keys[j] === last) return make({ op, count2, dbl: true, body: [...op.split(""), last] });
        const m = parseMotion(keys, j, true);
        if (m.r === "need") return NEED;
        if (m.r === "bad") return BAD;
        const body = [...(op.length === 2 ? op.split("") : [op]), ...keys.slice(j, m.end)];
        return make({ op, count2, mkey: m.mkey, arg: m.arg, obj: m.obj, body });
    }

    // other commands
    if (k === "r") {
        if (i + 1 >= keys.length) return NEED;
        const c = keys[i + 1];
        if (c === "Esc") return BAD;
        return make({ key: "r", arg: c, body: ["r", c] });
    }
    if (k === "m") {
        if (i + 1 >= keys.length) return NEED;
        return /^[a-zA-Z]$/.test(keys[i + 1]) ? make({ key: "m", arg: keys[i + 1], body: ["m", keys[i + 1]] }) : BAD;
    }
    if (k === "q") {
        if (recording) return make({ key: "q", body: ["q"] });
        if (i + 1 >= keys.length) return NEED;
        return /^[a-zA-Z0-9"]$/.test(keys[i + 1]) ? make({ key: "q", arg: keys[i + 1], body: ["q", keys[i + 1]] }) : BAD;
    }
    if (k === "@") {
        if (i + 1 >= keys.length) return NEED;
        return /^[a-zA-Z0-9".@]$/.test(keys[i + 1]) ? make({ key: "@", arg: keys[i + 1], body: ["@", keys[i + 1]] }) : BAD;
    }
    if (k === "Z") {
        if (i + 1 >= keys.length) return NEED;
        return keys[i + 1] === "Z" || keys[i + 1] === "Q" ? make({ key: `Z${keys[i + 1]}`, body: ["Z", keys[i + 1]] }) : BAD;
    }
    if (k === ":") {
        const t = readLine(keys, i + 1);
        if (t.r !== "ok") return t.r === "need" ? NEED : BAD;
        return make({ key: ":", arg: t.text, body: keys.slice(i, t.end) });
    }
    if (k === "g") {
        const c = keys[i + 1];
        if (c === "J" || c === "v") return make({ key: `g${c}`, body: ["g", c] });
    }
    if (NORMAL_SIMPLE.has(k)) return make({ key: k, body: [k] });
    const m = parseMotion(keys, i, false);
    if (m.r === "need") return NEED;
    if (m.r === "bad") return BAD;
    return make({ mkey: m.mkey, arg: m.arg, body: keys.slice(i, m.end) });
}

/** The commands a command needs, for the "scroll" system: a level lists what the hero has learned. */
export function tokensOf(cmd: Cmd, visual: boolean): string[] {
    const t: string[] = [];
    if (cmd.count !== undefined || cmd.count2 !== undefined) t.push("count");
    if (cmd.reg) t.push(cmd.reg === "_" ? "reg_" : "reg");
    if (cmd.op) {
        if (cmd.dbl) t.push(cmd.op + cmd.op[cmd.op.length - 1]);
        else {
            t.push(cmd.op);
            if (cmd.mkey) t.push(cmd.mkey === "/" || cmd.mkey === "?" ? "/" : cmd.mkey);
            if (cmd.obj) t.push(cmd.obj);
        }
        return t;
    }
    if (cmd.mkey) {
        t.push(cmd.mkey === "'" || cmd.mkey === "`" ? "marks" : cmd.mkey === "?" ? "/" : cmd.mkey);
        return t;
    }
    if (cmd.obj) {
        t.push("visual", cmd.obj);
        return t;
    }
    if (cmd.key) {
        if (visual && cmd.key !== "v" && cmd.key !== "V" && cmd.key !== "C-v" && cmd.key !== ":") t.push("visual");
        else if (cmd.key === "m") t.push("marks");
        else if (cmd.key === "q" || cmd.key === "@") t.push(cmd.key);
        else t.push(cmd.key);
    }
    return t;
}
