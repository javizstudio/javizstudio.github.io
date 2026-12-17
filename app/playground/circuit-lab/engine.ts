// Circuit Lab engine: a small DC circuit solver (modified nodal analysis, Gaussian elimination).
// Pure TypeScript, no React. Conventions:
//  - every part has terminals "a", "b" (and "w" for the potentiometer and the two-way switch)
//  - "i" of a part is the current flowing from terminal a through the part to terminal b (conventional current)
//  - a source delivers current out of its "a" terminal (the + side), so its "i" is negative while it delivers
//  - "v" of a part is V(a) - V(b); "p" is v * i, the power the part takes in (negative for a source)

export const GRID_W = 18;
export const GRID_H = 10;

export type Kind =
    | "cell"
    | "battery9"
    | "supply"
    | "switch"
    | "button"
    | "switch2"
    | "bulb"
    | "led"
    | "resistor"
    | "buzzer"
    | "motor"
    | "fuse"
    | "pot"
    | "ammeter"
    | "voltmeter"
    | "multimeter";

export type LedColor = "red" | "yellow" | "green" | "blue";
export const LED_VF: Record<LedColor, number> = { red: 2.0, yellow: 2.1, green: 2.2, blue: 3.0 };
export const LED_COLORS: LedColor[] = ["red", "yellow", "green", "blue"];

export const SWITCH_OHMS = 0.01;
export const FUSE_OHMS = 0.05;
export const AMMETER_OHMS = 0.01;
export const VOLTMETER_OHMS = 1e7;
export const LED_R = 10; // series resistance of a lit LED
export const LED_MAX_A = 0.03; // above this a plain LED burns out
export const G_MIN = 1e-12; // tiny leak to ground so floating nodes stay solvable
export const SHORT_OHMS = 0.5; // a loop with less resistance than this counts as a short circuit
export const AMMETER_MAX_A = 3; // the meter's own fuse
export const BULB_BURN = 1.5; // a bulb burns at 1.5 times its rated power
export const RESISTOR_BURN = 2; // a resistor burns at twice its rated power
export const SOUND_MIN_A = 0.01; // a buzzer or motor needs this much current to make a noise or turn

export interface Props {
    cells?: number; // cell: how many 1.5 V cells are stacked (1..6)
    volts?: number; // supply: output voltage
    max?: number; // supply: top of the dial
    closed?: boolean; // switch / button
    up?: boolean; // two-way switch: true joins w to a, false joins w to b
    ohms?: number; // resistor, bulb, buzzer, motor, pot
    watts?: number; // bulb / resistor rated power
    amps?: number; // fuse rating
    color?: LedColor;
    pos?: number; // pot wiper, 0..1
    mode?: "A" | "V"; // multimeter
}

export interface Part {
    id: string;
    kind: Kind;
    x: number;
    y: number;
    locked?: boolean;
    p: Props;
}
export interface Wire {
    id: string;
    a: string; // terminal id "part.t"
    b: string;
}
export interface Circuit {
    parts: Part[];
    wires: Wire[];
}

const DEFAULTS: Record<Kind, Props> = {
    cell: { cells: 1 },
    battery9: {},
    supply: { volts: 6, max: 12 },
    switch: { closed: false },
    button: { closed: false },
    switch2: { up: true },
    bulb: { ohms: 10, watts: 0.9 },
    led: { color: "red" },
    resistor: { ohms: 1000, watts: 0.25 },
    buzzer: { ohms: 50 },
    motor: { ohms: 8 },
    fuse: { amps: 0.5 },
    pot: { ohms: 100, pos: 0.5, watts: 0.5 },
    ammeter: {},
    voltmeter: {},
    multimeter: { mode: "V" },
};
export const KIND_NAMES: Record<Kind, string> = {
    cell: "Battery cells (1.5 V each)",
    battery9: "9 V battery",
    supply: "Power supply",
    switch: "Switch",
    button: "Push button",
    switch2: "Two-way switch",
    bulb: "Bulb",
    led: "LED",
    resistor: "Resistor",
    buzzer: "Buzzer",
    motor: "Motor",
    fuse: "Fuse",
    pot: "Potentiometer",
    ammeter: "Ammeter",
    voltmeter: "Voltmeter",
    multimeter: "Multimeter",
};
export const ALL_KINDS = Object.keys(DEFAULTS) as Kind[];

export const isSource = (k: Kind) => k === "cell" || k === "battery9" || k === "supply";
export const isMeter = (k: Kind) => k === "ammeter" || k === "voltmeter" || k === "multimeter";
export const termsOf = (k: Kind): string[] => (k === "pot" || k === "switch2" ? ["a", "b", "w"] : ["a", "b"]);
export const termId = (partId: string, t: string) => `${partId}.${t}`;
export const splitTerm = (id: string): [string, string] => {
    const i = id.lastIndexOf(".");
    return [id.slice(0, i), id.slice(i + 1)];
};

/** The part's properties with the defaults filled in */
export function propsOf(part: Part): Props {
    return { ...DEFAULTS[part.kind], ...part.p };
}
export function makePart(id: string, kind: Kind, x: number, y: number, p: Props = {}, locked = false): Part {
    return { id, kind, x, y, p: { ...p }, ...(locked ? { locked: true } : {}) };
}
export function emfOf(part: Part): number {
    const p = propsOf(part);
    if (part.kind === "cell") return 1.5 * Math.max(1, Math.min(6, Math.round(p.cells ?? 1)));
    if (part.kind === "battery9") return 9;
    return Math.max(0, p.volts ?? 0);
}
export function internalOhms(part: Part): number {
    if (part.kind === "cell") return 0.1 * Math.max(1, Math.min(6, Math.round(propsOf(part).cells ?? 1)));
    if (part.kind === "battery9") return 1;
    return 0.05;
}

// ---------- geometry (grid units) ----------
export function termPos(part: Part, t: string): { x: number; y: number } {
    if (t === "a") return { x: part.x, y: part.y };
    if (t === "b") return { x: part.x + 4, y: part.y };
    return { x: part.x + 2, y: part.y + 2 };
}
interface Rect {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}
export function bodyRects(part: Part): Rect[] {
    const r: Rect[] = [{ x0: part.x, y0: part.y - 0.5, x1: part.x + 4, y1: part.y + 0.5 }];
    if (termsOf(part.kind).includes("w")) r.push({ x0: part.x + 1.5, y0: part.y, x1: part.x + 2.5, y1: part.y + 2 });
    return r;
}
export function inBounds(part: Part): boolean {
    const lowest = part.y + (termsOf(part.kind).includes("w") ? 2 : 0);
    return part.x >= 0 && part.x + 4 <= GRID_W && part.y >= 0 && lowest <= GRID_H - 1;
}
export function canPlace(c: Circuit, part: Part): boolean {
    if (!inBounds(part)) return false;
    const mine = bodyRects(part);
    for (const o of c.parts) {
        if (o.id === part.id) continue;
        for (const a of mine) for (const b of bodyRects(o)) if (a.x0 < b.x1 - 1e-9 && b.x0 < a.x1 - 1e-9 && a.y0 < b.y1 - 1e-9 && b.y0 < a.y1 - 1e-9) return false;
    }
    return true;
}
/** Nearest free grid spot to (x, y) for a new part of this kind */
export function findSpot(c: Circuit, kind: Kind, x: number, y: number): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (let gy = 0; gy < GRID_H; gy++)
        for (let gx = 0; gx <= GRID_W - 4; gx++) {
            const d = (gx - x) ** 2 + (gy - y) ** 2;
            if (d < bestD && canPlace(c, makePart("?", kind, gx, gy))) {
                best = { x: gx, y: gy };
                bestD = d;
            }
        }
    return best;
}

export function termsList(c: Circuit): string[] {
    return c.parts.flatMap((p) => termsOf(p.kind).map((t) => termId(p.id, t)));
}

// ---------- results ----------
export interface PartState {
    id: string;
    kind: Kind;
    v: number; // V(a) - V(b)
    i: number; // a -> b through the part (the first branch for a pot)
    i2: number; // pot: current from the wiper to b
    p: number; // power taken in (negative for a source), watts
    burnt: boolean;
    hot: boolean; // working above its rating but not burnt yet
    on: boolean; // lit / sounding / spinning / conducting
    level: number; // brightness (bulb, LED), loudness (buzzer), speed (motor): about 0..1.5
    reading: number; // meters: the number on the display
}
export interface Flow {
    part: string;
    from: string;
    to: string;
    i: number;
}
export interface BurnEvent {
    id: string;
    kind: Kind;
    reason: "power" | "current" | "fuse";
}
export interface Result {
    parts: Record<string, PartState>;
    flows: Flow[];
    wireI: Record<string, number>; // current in each wire, from its terminal a to its terminal b
    termV: Record<string, number>;
    shorts: string[]; // sources that drive a short circuit
    open: string[]; // sources with no current at all (a gap in the loop)
    burnt: string[];
    events: BurnEvent[];
    deliveredW: number; // sum of E * J over the sources
    loadW: number; // power taken by every non-source part
    lossW: number; // heat inside the sources (internal resistance)
    vMax: number;
}

interface Branch {
    part: Part;
    type: "res" | "led" | "src";
    from: string;
    to: string;
    r: number;
    open: boolean;
    vf: number;
    e: number;
}

function branchesOf(c: Circuit, burnt: ReadonlySet<string>): Branch[] {
    const out: Branch[] = [];
    for (const part of c.parts) {
        const p = propsOf(part);
        const T = (t: string) => termId(part.id, t);
        const dead = burnt.has(part.id);
        const res = (from: string, to: string, r: number, open = false) => out.push({ part, type: "res", from: T(from), to: T(to), r: Math.max(1e-3, r), open: open || dead, vf: 0, e: 0 });
        switch (part.kind) {
            case "cell":
            case "battery9":
            case "supply":
                out.push({ part, type: "src", from: T("a"), to: T("b"), r: internalOhms(part), open: false, vf: 0, e: emfOf(part) });
                break;
            case "switch":
            case "button":
                res("a", "b", SWITCH_OHMS, !p.closed);
                break;
            case "switch2":
                res("w", "a", SWITCH_OHMS, !p.up);
                res("w", "b", SWITCH_OHMS, !!p.up);
                break;
            case "bulb":
            case "resistor":
            case "buzzer":
            case "motor":
                res("a", "b", p.ohms ?? 1);
                break;
            case "fuse":
                res("a", "b", FUSE_OHMS);
                break;
            case "pot": {
                const total = p.ohms ?? 100;
                const pos = Math.max(0, Math.min(1, p.pos ?? 0.5));
                res("a", "w", total * pos);
                res("w", "b", total * (1 - pos));
                break;
            }
            case "ammeter":
                res("a", "b", AMMETER_OHMS);
                break;
            case "voltmeter":
                res("a", "b", VOLTMETER_OHMS);
                break;
            case "multimeter":
                res("a", "b", p.mode === "A" ? AMMETER_OHMS : VOLTMETER_OHMS);
                break;
            case "led":
                out.push({ part, type: "led", from: T("a"), to: T("b"), r: LED_R, open: dead, vf: LED_VF[p.color ?? "red"], e: 0 });
                break;
        }
    }
    return out;
}

/** Solve A x = b by Gaussian elimination with partial pivoting */
export function gauss(A: number[][], b: number[]): number[] {
    const n = b.length;
    const M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
        let p = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
        if (Math.abs(M[p][c]) < 1e-300) continue;
        [M[c], M[p]] = [M[p], M[c]];
        for (let r = c + 1; r < n; r++) {
            const f = M[r][c] / M[c][c];
            if (f === 0) continue;
            for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
        }
    }
    const x = new Array<number>(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
        let s = M[i][n];
        for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k];
        x[i] = Math.abs(M[i][i]) < 1e-300 ? 0 : s / M[i][i];
    }
    return x;
}

class UnionFind {
    private p = new Map<string, string>();
    find(a: string): string {
        if (!this.p.has(a)) this.p.set(a, a);
        let r = a;
        while (this.p.get(r) !== r) r = this.p.get(r)!;
        let x = a;
        while (x !== r) {
            const n = this.p.get(x)!;
            this.p.set(x, r);
            x = n;
        }
        return r;
    }
    join(a: string, b: string) {
        this.p.set(this.find(a), this.find(b));
    }
}

/** Pairs of terminals joined by a wire or by sitting on the same grid point */
export function links(c: Circuit): { id: string; a: string; b: string; wire: boolean }[] {
    const known = new Set(termsList(c));
    const out: { id: string; a: string; b: string; wire: boolean }[] = [];
    for (const w of c.wires) if (known.has(w.a) && known.has(w.b) && w.a !== w.b) out.push({ id: w.id, a: w.a, b: w.b, wire: true });
    const at = new Map<string, string>();
    for (const p of c.parts)
        for (const t of termsOf(p.kind)) {
            const pos = termPos(p, t);
            const key = `${pos.x},${pos.y}`;
            const first = at.get(key);
            if (first) out.push({ id: `join:${first}:${termId(p.id, t)}`, a: first, b: termId(p.id, t), wire: false });
            else at.set(key, termId(p.id, t));
        }
    return out;
}

/** Solve the circuit once, with the given parts treated as burnt (open) */
export function solve(c: Circuit, burnt: ReadonlySet<string> = new Set()): Result {
    const terms = termsList(c);
    const uf = new UnionFind();
    for (const t of terms) uf.find(t);
    const lk = links(c);
    for (const l of lk) uf.join(l.a, l.b);
    const roots = [...new Set(terms.map((t) => uf.find(t)))];
    const nodeOf = new Map(roots.map((r, i) => [r, i]));
    const N = roots.length;
    const branches = branchesOf(c, burnt);
    const sources = branches.filter((b) => b.type === "src");
    const firstSource = sources[0];
    const ground = firstSource ? nodeOf.get(uf.find(firstSource.to))! : 0;
    const col = new Map<number, number>();
    for (let n = 0; n < N; n++) if (n !== ground) col.set(n, col.size);
    const nv = col.size;
    const size = nv + sources.length;
    const nodeIdx = (term: string) => nodeOf.get(uf.find(term))!;

    const leds = branches.filter((b) => b.type === "led" && !b.open);
    const ledOn = new Map<Branch, boolean>(leds.map((l) => [l, false]));
    let x: number[] = [];
    const volt = (xs: number[], node: number) => (node === ground ? 0 : xs[col.get(node)!]);

    const build = () => {
        const A: number[][] = Array.from({ length: size }, () => new Array<number>(size).fill(0));
        const z = new Array<number>(size).fill(0);
        const addG = (p: number, q: number, g: number) => {
            const cp = p === ground ? -1 : col.get(p)!;
            const cq = q === ground ? -1 : col.get(q)!;
            if (cp >= 0) A[cp][cp] += g;
            if (cq >= 0) A[cq][cq] += g;
            if (cp >= 0 && cq >= 0) {
                A[cp][cq] -= g;
                A[cq][cp] -= g;
            }
        };
        const addI = (node: number, amps: number) => {
            if (node !== ground) z[col.get(node)!] += amps;
        };
        for (let n = 0; n < N; n++) if (n !== ground) A[col.get(n)!][col.get(n)!] += G_MIN;
        let k = 0;
        for (const br of branches) {
            const p = nodeIdx(br.from);
            const q = nodeIdx(br.to);
            if (br.type === "src") {
                const row = nv + k++;
                // J = current delivered out of terminal a. KCL: (current leaving a through the circuit) = J.
                if (p !== ground) A[col.get(p)!][row] -= 1;
                if (q !== ground) A[col.get(q)!][row] += 1;
                // terminal voltage: Va - Vb + r * J = E
                if (p !== ground) A[row][col.get(p)!] += 1;
                if (q !== ground) A[row][col.get(q)!] -= 1;
                A[row][row] += br.r;
                z[row] = br.e;
            } else if (br.type === "res") {
                if (!br.open) addG(p, q, 1 / br.r);
            } else if (!br.open) {
                if (ledOn.get(br)) {
                    addG(p, q, 1 / br.r);
                    addI(p, br.vf / br.r);
                    addI(q, -br.vf / br.r);
                } else addG(p, q, G_MIN);
            }
        }
        return gauss(A, z);
    };

    for (let it = 0; it < 60; it++) {
        x = build();
        let changed = false;
        for (const l of leds) {
            const v = volt(x, nodeIdx(l.from)) - volt(x, nodeIdx(l.to));
            const on = v > l.vf;
            if (on !== ledOn.get(l)) {
                ledOn.set(l, on);
                changed = true;
            }
        }
        if (!changed) break;
    }

    // ----- read the answers back -----
    const termV: Record<string, number> = {};
    for (const t of terms) termV[t] = volt(x, nodeIdx(t));
    const flows: Flow[] = [];
    let k = 0;
    let deliveredW = 0;
    let lossW = 0;
    const shorts: string[] = [];
    const open: string[] = [];
    for (const br of branches) {
        const va = termV[br.from];
        const vb = termV[br.to];
        let i = 0;
        if (br.type === "src") {
            const J = x[nv + k++];
            i = -J;
            deliveredW += br.e * J;
            lossW += br.r * J * J;
            if (J > 1e-9 && br.e > 0 && br.e / J - br.r < SHORT_OHMS) shorts.push(br.part.id);
            else if (Math.abs(J) < 1e-6) open.push(br.part.id);
        } else if (br.type === "res") i = br.open ? 0 : (va - vb) / br.r;
        else i = br.open ? 0 : ledOn.get(br) ? (va - vb - br.vf) / br.r : 0;
        flows.push({ part: br.part.id, from: br.from, to: br.to, i });
    }

    // part states
    const parts: Record<string, PartState> = {};
    let loadW = 0;
    for (const part of c.parts) {
        const pf = flows.filter((f) => f.part === part.id);
        const pr = propsOf(part);
        const v = (termV[termId(part.id, "a")] ?? 0) - (termV[termId(part.id, "b")] ?? 0);
        const i = pf[0]?.i ?? 0;
        const i2 = pf[1]?.i ?? 0;
        let p = 0;
        for (const f of pf) p += (termV[f.from] - termV[f.to]) * f.i;
        const dead = burnt.has(part.id);
        const st: PartState = { id: part.id, kind: part.kind, v, i, i2, p, burnt: dead, hot: false, on: false, level: 0, reading: 0 };
        const absI = Math.abs(i);
        switch (part.kind) {
            case "bulb":
                st.level = dead ? 0 : p / (pr.watts ?? 0.9);
                st.on = st.level >= 0.1;
                break;
            case "led":
                st.level = dead ? 0 : Math.min(1.6, Math.max(0, i) / 0.02);
                st.on = st.level >= 0.05;
                break;
            case "buzzer":
                st.on = !dead && absI >= SOUND_MIN_A;
                st.level = st.on ? Math.min(1, absI / 0.1) : 0;
                break;
            case "motor":
                st.on = !dead && absI >= SOUND_MIN_A;
                st.level = st.on ? Math.min(1.5, Math.abs(v) / 6) : 0;
                break;
            case "resistor":
                st.hot = p > (pr.watts ?? 0.25) && !dead;
                break;
            case "ammeter":
                st.reading = i;
                break;
            case "voltmeter":
                st.reading = v;
                break;
            case "multimeter":
                st.reading = pr.mode === "A" ? i : v;
                break;
            case "switch":
            case "button":
                st.on = !!pr.closed;
                break;
            default:
                break;
        }
        if (part.kind === "bulb") st.hot = p > (pr.watts ?? 0.9) * 1.15 && !dead;
        parts[part.id] = st;
        if (!isSource(part.kind)) loadW += p;
    }

    // current in each wire: spread the current each terminal gets from its part over the wires with unit resistances
    const inj = new Map<string, number>();
    for (const f of flows) {
        inj.set(f.to, (inj.get(f.to) ?? 0) + f.i);
        inj.set(f.from, (inj.get(f.from) ?? 0) - f.i);
    }
    const wireI: Record<string, number> = {};
    const repOf = new Map<string, string>();
    for (const t of terms) {
        const r = uf.find(t);
        if (!repOf.has(r)) repOf.set(r, t);
    }
    const unk = terms.filter((t) => repOf.get(uf.find(t)) !== t);
    const ui = new Map(unk.map((t, n) => [t, n]));
    if (lk.length) {
        const L: number[][] = Array.from({ length: unk.length }, () => new Array<number>(unk.length).fill(0));
        const rhs = unk.map((t) => inj.get(t) ?? 0);
        for (const l of lk) {
            const p = ui.get(l.a);
            const q = ui.get(l.b);
            if (p !== undefined) L[p][p] += 1;
            if (q !== undefined) L[q][q] += 1;
            if (p !== undefined && q !== undefined) {
                L[p][q] -= 1;
                L[q][p] -= 1;
            }
        }
        const phi = unk.length ? gauss(L, rhs) : [];
        const pot = (t: string) => (ui.has(t) ? phi[ui.get(t)!] : 0);
        for (const l of lk) wireI[l.id] = pot(l.a) - pot(l.b);
    }

    let vMax = 0;
    for (const t of terms) vMax = Math.max(vMax, termV[t]);
    return { parts, flows, wireI, termV, shorts, open, burnt: [...burnt], events: [], deliveredW, loadW, lossW, vMax };
}

function overloads(c: Circuit, res: Result, burnt: ReadonlySet<string>): (BurnEvent & { ratio: number; protect: boolean })[] {
    const out: (BurnEvent & { ratio: number; protect: boolean })[] = [];
    for (const part of c.parts) {
        if (burnt.has(part.id)) continue;
        const st = res.parts[part.id];
        const p = propsOf(part);
        const add = (reason: BurnEvent["reason"], ratio: number, protect: boolean) => {
            if (ratio > 1) out.push({ id: part.id, kind: part.kind, reason, ratio, protect });
        };
        switch (part.kind) {
            case "bulb":
                add("power", st.p / ((p.watts ?? 0.9) * BULB_BURN), false);
                break;
            case "resistor":
                add("power", st.p / ((p.watts ?? 0.25) * RESISTOR_BURN), false);
                break;
            case "pot":
                add("power", st.p / ((p.watts ?? 0.5) * RESISTOR_BURN), false);
                break;
            case "led":
                add("current", st.i / LED_MAX_A, false);
                break;
            case "fuse":
                add("fuse", Math.abs(st.i) / (p.amps ?? 0.5), true);
                break;
            case "ammeter":
                add("fuse", Math.abs(st.i) / AMMETER_MAX_A, true);
                break;
            case "multimeter":
                if (p.mode === "A") add("fuse", Math.abs(st.i) / AMMETER_MAX_A, true);
                break;
            default:
                break;
        }
    }
    return out;
}

/**
 * Solve the circuit and keep burning out overloaded parts until it is stable.
 * Fuses and meter fuses go first (they protect the rest). `forceBurnt` lists parts to treat as already dead.
 */
export function settle(c: Circuit, forceBurnt: readonly string[] = []): Result {
    const burnt = new Set(forceBurnt);
    const events: BurnEvent[] = [];
    const shorts = new Set<string>();
    let res = solve(c, burnt);
    for (let pass = 0; pass < 30; pass++) {
        for (const s of res.shorts) shorts.add(s);
        const over = overloads(c, res, burnt);
        if (!over.length) break;
        const protectors = over.filter((o) => o.protect);
        for (const o of protectors.length ? protectors : over) {
            burnt.add(o.id);
            events.push({ id: o.id, kind: o.kind, reason: o.reason });
        }
        res = solve(c, burnt);
    }
    for (const s of res.shorts) shorts.add(s);
    return { ...res, shorts: [...shorts], events, burnt: [...burnt] };
}

// ---------- editing helpers (pure) ----------
export function cloneCircuit(c: Circuit): Circuit {
    return { parts: c.parts.map((p) => ({ ...p, p: { ...p.p } })), wires: c.wires.map((w) => ({ ...w })) };
}
export function withProps(c: Circuit, over: Record<string, Props>): Circuit {
    return { ...c, parts: c.parts.map((p) => (over[p.id] ? { ...p, p: { ...p.p, ...over[p.id] } } : p)) };
}
export function nextId(c: Circuit, prefix: string): string {
    const used = new Set([...c.parts.map((p) => p.id), ...c.wires.map((w) => w.id)]);
    for (let n = 1; ; n++) if (!used.has(`${prefix}${n}`)) return `${prefix}${n}`;
}
export function removePart(c: Circuit, id: string): Circuit {
    return { parts: c.parts.filter((p) => p.id !== id), wires: c.wires.filter((w) => splitTerm(w.a)[0] !== id && splitTerm(w.b)[0] !== id) };
}
export function addWire(c: Circuit, a: string, b: string): Circuit {
    if (a === b) return c;
    if (c.wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) return c;
    return { ...c, wires: [...c.wires, { id: nextId(c, "w"), a, b }] };
}

// ---------- reading helpers ----------
export function fmtAmps(a: number): string {
    const x = Math.abs(a);
    if (x < 0.00005) return "0 A";
    if (x < 1) return `${(a * 1000).toFixed(x < 0.01 ? 2 : 1)} mA`;
    return `${a.toFixed(2)} A`;
}
export function fmtVolts(v: number): string {
    return `${v.toFixed(Math.abs(v) < 10 ? 2 : 1)} V`;
}
export function fmtOhms(r: number): string {
    if (r >= 1e6) return `${+(r / 1e6).toPrecision(3)} MΩ`;
    if (r >= 1e3) return `${+(r / 1e3).toPrecision(3)} kΩ`;
    return `${+r.toPrecision(3)} Ω`;
}
export function fmtWatts(w: number): string {
    const x = Math.abs(w);
    return x < 1 ? `${(w * 1000).toFixed(x < 0.01 ? 1 : 0)} mW` : `${w.toFixed(2)} W`;
}

// ---------- resistor colour code ----------
export const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
export const BAND_COLORS = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"] as const;
export type BandColor = (typeof BAND_COLORS)[number] | "gold" | "silver";
export const BAND_HEX: Record<BandColor, string> = {
    black: "#111827",
    brown: "#92400e",
    red: "#dc2626",
    orange: "#f97316",
    yellow: "#facc15",
    green: "#16a34a",
    blue: "#2563eb",
    violet: "#9333ea",
    grey: "#9ca3af",
    white: "#f8fafc",
    gold: "#d4a017",
    silver: "#cbd5e1",
};
const multiplierOf = (c: BandColor): number => (c === "gold" ? -1 : c === "silver" ? -2 : BAND_COLORS.indexOf(c));

/** The four bands of a resistor value that is a two-digit number times a power of ten */
export function bandsOf(ohms: number): [BandColor, BandColor, BandColor, BandColor] {
    for (let m = -2; m <= 9; m++) {
        const scale = m >= 0 ? 10 ** m : 1 / 10 ** -m;
        const two = Math.round(ohms / scale);
        if (two >= 10 && two <= 99 && Math.abs(two * scale - ohms) <= Math.abs(ohms) * 1e-9) {
            const mc: BandColor = m === -1 ? "gold" : m === -2 ? "silver" : BAND_COLORS[m];
            return [BAND_COLORS[Math.floor(two / 10)], BAND_COLORS[two % 10], mc, "gold"];
        }
    }
    throw new Error(`no colour code for ${ohms}`);
}
export function ohmsFromBands(b: readonly BandColor[]): number {
    const d1 = BAND_COLORS.indexOf(b[0] as (typeof BAND_COLORS)[number]);
    const d2 = BAND_COLORS.indexOf(b[1] as (typeof BAND_COLORS)[number]);
    const m = multiplierOf(b[2]);
    const two = d1 * 10 + d2;
    return m >= 0 ? two * 10 ** m : two / 10 ** -m;
}
/** Every E12 value from 1 Ω to 1 MΩ */
export const E12_VALUES: number[] = (() => {
    const out: number[] = [];
    for (let m = -1; m <= 5; m++) for (const base of E12) out.push(m >= 0 ? base * 10 ** m : base / 10 ** -m);
    return out.filter((v) => v >= 1 && v <= 1e6);
})();
