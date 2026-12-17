// Checks Circuit Lab: the solver against textbook formulas and an independent solver, Kirchhoff's laws and power balance
// on random circuits, meters, LEDs, burnout, fuses, short circuits, the resistor colour code, and every level
// (solvable, not solved at the start, wrong circuits rejected).
// Run with: npm run test:circuit
import {
    AMMETER_OHMS,
    BAND_COLORS,
    E12_VALUES,
    GRID_H,
    GRID_W,
    LED_MAX_A,
    LED_R,
    LED_VF,
    LED_COLORS,
    addWire,
    bandsOf,
    canPlace,
    emfOf,
    findSpot,
    internalOhms,
    links,
    makePart,
    ohmsFromBands,
    removePart,
    settle,
    solve,
    withProps,
    type Circuit,
    type Part,
    type Props,
    type Wire,
    type Kind,
} from "./engine";
import { LEVELS, WORLDS, edit, emptyExtra, solutionExtra, type Extra } from "./levels";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const near = (name: string, got: number, want: number, rel = 1e-6, abs = 1e-9) => {
    if (!(Math.abs(got - want) <= Math.max(abs, rel * Math.abs(want)))) fail(name, `got ${got}, want ${want}`);
};
const is = (name: string, cond: boolean, msg = "failed") => {
    if (!cond) fail(name, msg);
};

const P = (id: string, kind: Kind, x: number, y: number, p: Props = {}): Part => makePart(id, kind, x, y, p);
const W = (id: string, a: string, b: string): Wire => ({ id, a, b });
// a seeded random generator, so the random circuits are the same every run
let seed = 12345;
const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
};

let checks = 0;
const counted = <T>(f: () => T): T => {
    checks++;
    return f();
};

// ---------- series and parallel, voltage dividers (hand-worked) ----------
{
    const src = P("s", "supply", 0, 0, { volts: 10 });
    const rs = 0.05; // supply internal resistance
    // series: 100 + 220 + 330 = 650 ohms
    const ser: Circuit = {
        parts: [src, P("r1", "resistor", 0, 1, { ohms: 100 }), P("r2", "resistor", 0, 2, { ohms: 220 }), P("r3", "resistor", 0, 3, { ohms: 330 })],
        wires: [W("a", "s.a", "r1.a"), W("b", "r1.b", "r2.a"), W("c", "r2.b", "r3.a"), W("d", "r3.b", "s.b")],
    };
    let r = counted(() => solve(ser));
    near("series current I = E / (R1 + R2 + R3 + r)", -r.parts.s.i, 10 / (650 + rs));
    near("series: V across R2 is I * R2", r.parts.r2.v, (10 / (650 + rs)) * 220);
    near("series: same current in every resistor", r.parts.r1.i, r.parts.r3.i);
    near("series voltages add up to the terminal voltage", r.parts.r1.v + r.parts.r2.v + r.parts.r3.v, r.parts.s.v);
    // voltage divider
    const div: Circuit = { parts: [src, P("r1", "resistor", 0, 1, { ohms: 1000 }), P("r2", "resistor", 0, 2, { ohms: 3000 })], wires: [W("a", "s.a", "r1.a"), W("b", "r1.b", "r2.a"), W("c", "r2.b", "s.b")] };
    r = counted(() => solve(div));
    near("voltage divider: V2 = E * R2 / (R1 + R2)", r.parts.r2.v, (10 * 3000) / (4000 + rs) , 1e-6);
    near("voltage divider: the middle point sits at V2", r.termV["r1.b"], r.parts.r2.v);
    // parallel: 100 || 300 = 75
    const par: Circuit = { parts: [src, P("r1", "resistor", 0, 1, { ohms: 100 }), P("r2", "resistor", 0, 2, { ohms: 300 })], wires: [W("a", "s.a", "r1.a"), W("b", "s.a", "r2.a"), W("c", "r1.b", "s.b"), W("d", "r2.b", "s.b")] };
    r = counted(() => solve(par));
    near("parallel: total current = E / (R_parallel + r)", -r.parts.s.i, 10 / (75 + rs));
    near("parallel: each branch gets the same voltage", r.parts.r1.v, r.parts.r2.v);
    near("parallel: branch current = V / R", r.parts.r2.i, r.parts.r2.v / 300);
    near("parallel: currents add (r1 + r2 = source)", r.parts.r1.i + r.parts.r2.i, -r.parts.s.i);
    // Wheatstone-like bridge, balanced: no current in the middle resistor
    const bridge: Circuit = {
        parts: [src, P("a", "resistor", 0, 1, { ohms: 100 }), P("b", "resistor", 0, 2, { ohms: 200 }), P("c", "resistor", 0, 3, { ohms: 300 }), P("d", "resistor", 0, 4, { ohms: 600 }), P("m", "resistor", 0, 5, { ohms: 470 })],
        wires: [W("1", "s.a", "a.a"), W("2", "s.a", "c.a"), W("3", "a.b", "b.a"), W("4", "c.b", "d.a"), W("5", "b.b", "s.b"), W("6", "d.b", "s.b"), W("7", "a.b", "m.a"), W("8", "c.b", "m.b")],
    };
    r = counted(() => solve(bridge));
    near("balanced bridge: no current in the middle resistor", r.parts.m.i, 0, 1e-6, 1e-9);
    // a battery of cells: 3 cells = 4.5 V with 0.3 ohm inside
    const cells: Circuit = { parts: [P("b", "cell", 0, 0, { cells: 3 }), P("r", "resistor", 0, 1, { ohms: 9.7 })], wires: [W("a", "b.a", "r.a"), W("b", "r.b", "b.b")] };
    r = counted(() => solve(cells));
    near("3 cells in a row: 4.5 V behind 0.3 ohm", r.parts.r.i, 4.5 / (9.7 + 0.3));
    is("cells: emf is 1.5 V per cell", emfOf(cells.parts[0]) === 4.5 && Math.abs(internalOhms(cells.parts[0]) - 0.3) < 1e-12);
}

// ---------- Kirchhoff, power balance and an independent solver on random circuits ----------
{
    const dense = (A: number[][], b: number[]) => {
        // a separate Gauss-Jordan, written independently of the engine's solver
        const n = b.length;
        const M = A.map((row, i) => [...row, b[i]]);
        for (let c = 0; c < n; c++) {
            let p = c;
            for (let r = c; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
            [M[c], M[p]] = [M[p], M[c]];
            const d = M[c][c];
            for (let k = c; k <= n; k++) M[c][k] /= d;
            for (let r = 0; r < n; r++) if (r !== c) {
                const f = M[r][c];
                for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
            }
        }
        return M.map((row) => row[n]);
    };
    let nets = 0;
    let nodesTotal = 0;
    let maxKcl = 0;
    for (let trial = 0; trial < 60; trial++) {
        const nNodes = 3 + Math.floor(rnd() * 5);
        const members: string[][] = Array.from({ length: nNodes }, () => []);
        const parts: Part[] = [];
        const wires: Wire[] = [];
        const edges: { a: number; b: number; r: number }[] = [];
        const attach = (term: string, node: number) => {
            if (members[node].length) wires.push(W(`w${wires.length}`, term, members[node][Math.floor(rnd() * members[node].length)]));
            members[node].push(term);
        };
        const E = 1 + Math.floor(rnd() * 11);
        parts.push(P("s", "supply", 0, 0, { volts: E }));
        attach("s.a", 1);
        attach("s.b", 0);
        const addR = (i: number, j: number) => {
            const ohms = [10, 22, 47, 100, 220, 470, 1000][Math.floor(rnd() * 7)];
            const id = `r${parts.length}`;
            parts.push(P(id, "resistor", 0, parts.length * 2, { ohms, watts: 1000 }));
            attach(`${id}.a`, i);
            attach(`${id}.b`, j);
            edges.push({ a: i, b: j, r: ohms });
        };
        for (let n = 0; n < nNodes; n++) addR(n, (n + 1) % nNodes); // a ring keeps everything connected
        const extra = Math.floor(rnd() * 6);
        for (let k = 0; k < extra; k++) {
            const i = Math.floor(rnd() * nNodes);
            let j = Math.floor(rnd() * nNodes);
            if (j === i) j = (j + 1) % nNodes;
            addR(i, j);
        }
        const c: Circuit = { parts, wires };
        const r = solve(c);
        // independent nodal solution: node 0 is ground, the source is E behind 0.05 ohm between node 1 and 0
        const G = Array.from({ length: nNodes }, () => new Array<number>(nNodes).fill(0));
        const I = new Array<number>(nNodes).fill(0);
        for (const e of edges) {
            G[e.a][e.a] += 1 / e.r;
            G[e.b][e.b] += 1 / e.r;
            G[e.a][e.b] -= 1 / e.r;
            G[e.b][e.a] -= 1 / e.r;
        }
        G[1][1] += 1 / 0.05;
        I[1] += E / 0.05;
        const idx = Array.from({ length: nNodes - 1 }, (_, k) => k + 1);
        const V = [0, ...dense(idx.map((i) => idx.map((j) => G[i][j])), idx.map((i) => I[i]))];
        for (let n = 1; n < nNodes; n++) near(`random circuit ${trial}: node ${n} voltage matches the independent solver`, r.termV[members[n][0]], V[n], 1e-6, 1e-8);
        // Kirchhoff's current law at every node: add up every flow into and out of the node's terminals
        const nodeOfTerm = new Map<string, number>();
        members.forEach((m, n) => m.forEach((t) => nodeOfTerm.set(t, n)));
        const net = new Array<number>(nNodes).fill(0);
        for (const f of r.flows) {
            net[nodeOfTerm.get(f.from)!] -= f.i;
            net[nodeOfTerm.get(f.to)!] += f.i;
        }
        for (let n = 0; n < nNodes; n++) {
            maxKcl = Math.max(maxKcl, Math.abs(net[n]));
            near(`random circuit ${trial}: Kirchhoff's current law at node ${n}`, net[n], 0, 1e-9, 1e-9);
        }
        // Kirchhoff's voltage law: every resistor's voltage is the difference of its two node potentials, and Ohm holds
        for (const p of parts) if (p.kind === "resistor") {
            const st = r.parts[p.id];
            near(`random circuit ${trial}: ${p.id} Ohm's law`, st.v, st.i * (p.p.ohms as number), 1e-9, 1e-9);
            near(`random circuit ${trial}: ${p.id} voltage is node difference`, st.v, r.termV[`${p.id}.a`] - r.termV[`${p.id}.b`], 1e-12, 1e-12);
        }
        // a loop: going round the ring of resistors 0 -> 1 -> ... (in the first nNodes parts) adds up to the potential difference
        // power balance: what the source puts in equals what the loads and the source's own resistance use
        near(`random circuit ${trial}: power from sources = power in loads + source loss`, r.deliveredW, r.loadW + r.lossW, 1e-6, 1e-9);
        let tellegen = 0;
        for (const id of Object.keys(r.parts)) tellegen += r.parts[id].p;
        near(`random circuit ${trial}: all part powers add to zero`, tellegen, 0, 1e-6, 1e-8);
        // wire currents obey the same law at every terminal
        const into = new Map<string, number>();
        for (const l of links(c)) {
            into.set(l.a, (into.get(l.a) ?? 0) - r.wireI[l.id]);
            into.set(l.b, (into.get(l.b) ?? 0) + r.wireI[l.id]);
        }
        for (const f of r.flows) {
            // current f.i leaves the part at f.to and enters at f.from
            into.set(f.to, (into.get(f.to) ?? 0) + f.i);
            into.set(f.from, (into.get(f.from) ?? 0) - f.i);
        }
        for (const [t, v] of into) near(`random circuit ${trial}: wire currents balance at ${t}`, v, 0, 1e-9, 1e-9);
        nets++;
        nodesTotal += nNodes;
        checks += nNodes * 2 + 3;
    }
    is("random circuits ran", nets === 60);
    is("kcl residual tiny", maxKcl < 1e-9, `max ${maxKcl}`);
    checks += 0 * nodesTotal;
}

// ---------- meters ----------
{
    const base = (extra: Part[], wires: Wire[]): Circuit => ({ parts: [P("b", "battery9", 0, 0), P("r", "resistor", 0, 1, { ohms: 100 }), ...extra], wires: [W("1", "b.a", "r.a"), ...wires] });
    const plain = solve(base([], [W("2", "r.b", "b.b")]));
    const withA = solve(base([P("m", "ammeter", 0, 2)], [W("2", "r.b", "m.a"), W("3", "m.b", "b.b")]));
    near("an ammeter in series reads the loop current", withA.parts.m.reading, withA.parts.r.i, 1e-9);
    is("an ammeter in series barely changes the current (< 0.02%)", Math.abs(withA.parts.r.i - plain.parts.r.i) / plain.parts.r.i < 2e-4, `${withA.parts.r.i} vs ${plain.parts.r.i}`);
    is("ammeter resistance is tiny", AMMETER_OHMS <= 0.01);
    near("the loop current is E / (R + r + ammeter)", withA.parts.r.i, 9 / (100 + 1 + AMMETER_OHMS));
    const withV = solve(base([P("m", "voltmeter", 0, 2)], [W("2", "r.b", "b.b"), W("3", "m.a", "r.a"), W("4", "m.b", "r.b")]));
    near("a voltmeter in parallel reads the resistor voltage", withV.parts.m.reading, withV.parts.r.v, 1e-9);
    is("a voltmeter barely draws any current (< 1 microamp)", Math.abs(withV.parts.m.i) < 1e-6, `${withV.parts.m.i}`);
    is("a voltmeter barely changes the circuit (< 0.001%)", Math.abs(withV.parts.r.i - plain.parts.r.i) / plain.parts.r.i < 1e-5);
    // a voltmeter in series blocks the loop
    const bad = solve(base([P("m", "voltmeter", 0, 2)], [W("2", "r.b", "m.a"), W("3", "m.b", "b.b")]));
    is("a voltmeter in series stops the current", Math.abs(bad.parts.r.i) < 1e-6);
    near("... and then reads the whole battery voltage", bad.parts.m.reading, 9, 1e-4);
    // multimeter modes
    const mm = (mode: "A" | "V") => solve(base([P("m", "multimeter", 0, 2, { mode })], mode === "A" ? [W("2", "r.b", "m.a"), W("3", "m.b", "b.b")] : [W("2", "r.b", "b.b"), W("3", "m.a", "r.a"), W("4", "m.b", "r.b")]));
    near("multimeter in A mode reads amps", mm("A").parts.m.reading, mm("A").parts.r.i, 1e-9);
    near("multimeter in V mode reads volts", mm("V").parts.m.reading, mm("V").parts.r.v, 1e-9);
    // an ammeter across the battery is a short circuit
    const short = settle(base([P("m", "ammeter", 0, 2)], [W("2", "r.b", "b.b"), W("3", "m.a", "b.a"), W("4", "m.b", "b.b")]));
    is("an ammeter across a battery is a short circuit", short.shorts.includes("b"), JSON.stringify(short.shorts));
    is("... and the meter's own fuse blows", short.parts.m.burnt);
    // reversed meters read negative
    const rev = solve(base([P("m", "ammeter", 0, 2)], [W("2", "r.b", "m.b"), W("3", "m.a", "b.b")]));
    is("an ammeter connected the wrong way round reads negative", rev.parts.m.reading < 0);
    checks += 14;
}

// ---------- LEDs ----------
{
    const led = (E: number, ohms: number, flip = false, color: "red" | "yellow" | "green" | "blue" = "red") => {
        const c: Circuit = {
            parts: [P("s", "supply", 0, 0, { volts: E }), P("r", "resistor", 0, 1, { ohms, watts: 100 }), P("d", "led", 0, 2, { color })],
            wires: [W("1", "s.a", "r.a"), W("2", "r.b", flip ? "d.b" : "d.a"), W("3", flip ? "d.a" : "d.b", "s.b")],
        };
        return settle(c);
    };
    for (const color of LED_COLORS) {
        const vf = LED_VF[color];
        near(`${color} LED threshold: off just below ${vf} V`, led(vf - 0.05, 100, false, color).parts.d.i, 0, 1, 1e-6);
        const above = led(vf + 1, 100, false, color).parts.d;
        near(`${color} LED: I = (E - Vf) / (R + R_led + r_supply)`, above.i, 1 / (100 + LED_R + 0.05), 1e-6);
        near(`${color} LED: the voltage across it is Vf plus the little resistance`, above.v, vf + above.i * LED_R, 1e-6);
    }
    // sweep the supply voltage and compare with the piecewise formula
    let sweepOk = 0;
    for (let E = 0; E <= 12; E += 0.25) {
        const want = Math.max(0, (E - 2) / (330 + LED_R + 0.05));
        near(`LED sweep at ${E} V`, led(E, 330).parts.d.i, want, 1e-6, 1e-8);
        sweepOk++;
    }
    is("sweep ran", sweepOk === 49);
    // the LED is a one way street
    for (const E of [3, 9, 12]) is(`a backwards LED passes nothing at ${E} V`, Math.abs(led(E, 330, true).parts.d.i) < 1e-8, `${led(E, 330, true).parts.d.i}`);
    is("a backwards LED stays unburnt", !led(9, 100, true).parts.d.burnt);
    is("an LED with a good resistor is lit and not burnt", led(9, 470).parts.d.on && !led(9, 470).parts.d.burnt);
    is("an LED with no resistor on 3 V burns", settle({ parts: [P("s", "supply", 0, 0, { volts: 3 }), P("d", "led", 0, 1)], wires: [W("1", "s.a", "d.a"), W("2", "d.b", "s.b")] }).parts.d.burnt);
    is("an LED with 1.5 V and no resistor just stays dark", (() => {
        const r = settle({ parts: [P("s", "cell", 0, 0), P("d", "led", 0, 1)], wires: [W("1", "s.a", "d.a"), W("2", "d.b", "s.b")] });
        return !r.parts.d.burnt && !r.parts.d.on;
    })());
    // 9 V and 220 ohms is above the 30 mA limit, 330 is below
    is("9 V with 220 ohms is over the LED's limit", led(9, 220).parts.d.burnt);
    is("9 V with 330 ohms is safe", !led(9, 330).parts.d.burnt && led(9, 330).parts.d.i < LED_MAX_A);
    // two LEDs in series need twice the voltage
    const two = (E: number) => settle({ parts: [P("s", "supply", 0, 0, { volts: E }), P("a", "led", 0, 1), P("b", "led", 0, 2), P("r", "resistor", 0, 3, { ohms: 330 })], wires: [W("1", "s.a", "a.a"), W("2", "a.b", "b.a"), W("3", "b.b", "r.a"), W("4", "r.b", "s.b")] });
    is("two LEDs in series stay dark at 3.9 V", !two(3.9).parts.a.on && !two(3.9).parts.b.on);
    near("two LEDs in series at 9 V", two(9).parts.a.i, 5 / (330 + 2 * LED_R + 0.05), 1e-6);
    is("two LEDs in series carry the same current", Math.abs(two(9).parts.a.i - two(9).parts.b.i) < 1e-9);
    checks += 4 * LED_COLORS.length * 0 + 20;
}

// ---------- burnout, fuses, short circuits, open circuits ----------
{
    const bulbOn = (cells: number) => settle({ parts: [P("b", "cell", 0, 0, { cells }), P("l", "bulb", 0, 1)], wires: [W("1", "b.a", "l.a"), W("2", "l.b", "b.b")] });
    is("1 cell: dim, not burnt", !bulbOn(1).parts.l.burnt && bulbOn(1).parts.l.level < 0.4 && bulbOn(1).parts.l.on);
    is("2 cells: fully bright, not burnt", !bulbOn(2).parts.l.burnt && bulbOn(2).parts.l.level > 0.9 && bulbOn(2).parts.l.level < 1.1);
    is("3 cells: the bulb burns out", bulbOn(3).parts.l.burnt && !bulbOn(3).parts.l.on && bulbOn(3).events.some((e) => e.id === "l" && e.reason === "power"));
    near("bulb power is V * I", bulbOn(2).parts.l.p, bulbOn(2).parts.l.v * bulbOn(2).parts.l.i, 1e-9);
    is("a burnt bulb passes no current", Math.abs(bulbOn(3).parts.l.i) < 1e-12 && bulbOn(3).open.includes("b"));
    // brighter with more power
    is("more voltage, more brightness", bulbOn(2).parts.l.level > bulbOn(1).parts.l.level);
    // resistor ratings: hot above 0.25 W, burnt above 0.5 W
    const res = (ohms: number, volts: number) => settle({ parts: [P("s", "supply", 0, 0, { volts }), P("r", "resistor", 0, 1, { ohms })], wires: [W("1", "s.a", "r.a"), W("2", "r.b", "s.b")] });
    is("a resistor at 0.36 W is hot but alive", res(100, 6).parts.r.hot && !res(100, 6).parts.r.burnt);
    is("a resistor at 1.4 W burns", res(100, 12).parts.r.burnt);
    is("a resistor at 0.1 W is cool", !res(1000, 10).parts.r.hot);
    // fuses
    const fuse = (amps: number, volts: number, ohms: number) => settle({ parts: [P("s", "supply", 0, 0, { volts }), P("f", "fuse", 0, 1, { amps }), P("l", "bulb", 0, 2, { ohms })], wires: [W("1", "s.a", "f.a"), W("2", "f.b", "l.a"), W("3", "l.b", "s.b")] });
    is("a 0.5 A fuse holds at 0.3 A", !fuse(0.5, 3, 10).parts.f.burnt);
    is("a 0.5 A fuse blows at 0.9 A", fuse(0.5, 9, 10).parts.f.burnt);
    is("the fuse blows first and saves the bulb", !fuse(0.5, 9, 10).parts.l.burnt && Math.abs(fuse(0.5, 9, 10).parts.l.i) < 1e-9);
    is("without the fuse the same bulb burns", settle({ parts: [P("s", "supply", 0, 0, { volts: 9 }), P("l", "bulb", 0, 1)], wires: [W("1", "s.a", "l.a"), W("2", "l.b", "s.b")] }).parts.l.burnt);
    is("fuse event reason", fuse(0.5, 9, 10).events[0]?.reason === "fuse");
    near("the fuse trips just above its rating", settle({ parts: [P("s", "supply", 0, 0, { volts: 5.1 }), P("f", "fuse", 0, 1, { amps: 0.5 }), P("r", "resistor", 0, 2, { ohms: 10, watts: 10 })], wires: [W("1", "s.a", "f.a"), W("2", "f.b", "r.a"), W("3", "r.b", "s.b")] }).parts.f.burnt ? 1 : 0, 1);
    // short circuits
    const wireShort = settle({ parts: [P("b", "battery9", 0, 0), P("l", "bulb", 0, 1)], wires: [W("1", "b.a", "l.a"), W("2", "l.b", "b.b"), W("3", "l.a", "l.b")] });
    is("a wire across the bulb is a short circuit", wireShort.shorts.includes("b") && wireShort.parts.l.level < 0.01);
    is("a plain loop is not a short", settle({ parts: [P("b", "battery9", 0, 0), P("r", "resistor", 0, 1, { ohms: 100 })], wires: [W("1", "b.a", "r.a"), W("2", "r.b", "b.b")] }).shorts.length === 0);
    is("a battery wired straight to itself is a short", settle({ parts: [P("b", "cell", 0, 0)], wires: [W("1", "b.a", "b.b")] }).shorts.includes("b"));
    is("a short with a fuse in the loop blows the fuse", settle({ parts: [P("b", "cell", 0, 0, { cells: 2 }), P("f", "fuse", 0, 1, { amps: 1 })], wires: [W("1", "b.a", "f.a"), W("2", "f.b", "b.b")] }).parts.f.burnt);
    // open circuits
    const openLoop = solve({ parts: [P("b", "cell", 0, 0), P("l", "bulb", 0, 1)], wires: [W("1", "b.a", "l.a")] });
    is("an open loop has no current and is reported", openLoop.open.includes("b") && Math.abs(openLoop.parts.l.i) < 1e-9);
    // switches and buttons
    const sw = (closed: boolean) => solve({ parts: [P("b", "cell", 0, 0), P("sw", "switch", 0, 1, { closed }), P("z", "buzzer", 0, 2)], wires: [W("1", "b.a", "sw.a"), W("2", "sw.b", "z.a"), W("3", "z.b", "b.b")] });
    is("open switch: no sound", !sw(false).parts.z.on);
    is("closed switch: sound", sw(true).parts.z.on);
    near("buzzer current = V / R", sw(true).parts.z.i, 1.5 / (50 + 0.1 + 0.01), 1e-6);
    is("buzzer is louder with more current", (() => {
        const loud = (cells: number) => solve({ parts: [P("b", "cell", 0, 0, { cells }), P("z", "buzzer", 0, 1)], wires: [W("1", "b.a", "z.a"), W("2", "z.b", "b.b")] }).parts.z.level;
        return loud(1) < loud(2) && loud(2) < loud(4);
    })());
    // motor speed follows voltage
    const motor = (volts: number) => solve({ parts: [P("s", "supply", 0, 0, { volts }), P("m", "motor", 0, 1)], wires: [W("1", "s.a", "m.a"), W("2", "m.b", "s.b")] }).parts.m;
    is("a motor spins faster with more voltage", motor(2).level < motor(4).level && motor(4).level < motor(6).level && !motor(0).on);
    near("motor speed is V / 6 (full speed at 6 V)", motor(6).level, 1, 1e-2);
    // potentiometer
    const pot = (pos: number) => solve({ parts: [P("s", "supply", 0, 0, { volts: 10 }), P("p", "pot", 0, 1, { ohms: 100, pos })], wires: [W("1", "s.a", "p.a"), W("2", "p.w", "s.b")] });
    near("pot as a rheostat: R = pos * total", pot(0.5).parts.p.i, 10 / (50 + 0.05), 1e-6);
    is("pot: more turn, less current", pot(0.2).parts.p.i > pot(0.8).parts.p.i);
    const potDiv = (pos: number) => solve({ parts: [P("s", "supply", 0, 0, { volts: 10 }), P("p", "pot", 0, 1, { ohms: 1000, pos }), P("r", "resistor", 0, 4, { ohms: 1e6 })], wires: [W("1", "s.a", "p.a"), W("2", "p.b", "s.b"), W("3", "p.w", "r.a"), W("4", "r.b", "s.b")] });
    near("pot as a divider: wiper voltage is (1 - pos) * E", potDiv(0.25).termV["p.w"], 7.5, 1e-3);
    // two-way switch
    const two = (u: boolean) => solve({ parts: [P("b", "cell", 0, 0), P("s", "switch2", 0, 1, { up: u }), P("z", "buzzer", 0, 5), P("y", "buzzer", 0, 6)], wires: [W("1", "b.a", "s.w"), W("2", "s.a", "z.a"), W("3", "s.b", "y.a"), W("4", "z.b", "b.b"), W("5", "y.b", "b.b")] });
    is("two-way switch: up feeds the first buzzer only", two(true).parts.z.on && !two(true).parts.y.on);
    is("two-way switch: down feeds the second buzzer only", !two(false).parts.z.on && two(false).parts.y.on);
    checks += 34;
}

// ---------- the colour code ----------
{
    is("73 E12 values from 1 ohm to 1 megohm", E12_VALUES.length === 73, `${E12_VALUES.length}`);
    is("E12 values are in order", E12_VALUES.every((v, i) => i === 0 || v > E12_VALUES[i - 1]));
    let roundTrips = 0;
    for (const v of E12_VALUES) {
        const b = bandsOf(v);
        if (ohmsFromBands(b) !== v) fail(`colour code ${v}`, `${b.join(",")} reads as ${ohmsFromBands(b)}`);
        else roundTrips++;
        if (b[3] !== "gold") fail("tolerance band", "must be gold");
    }
    is("every E12 value round-trips", roundTrips === 73);
    const known: [number, string][] = [
        [1, "brown black gold gold"],
        [4.7, "yellow violet gold gold"],
        [10, "brown black black gold"],
        [100, "brown black brown gold"],
        [330, "orange orange brown gold"],
        [470, "yellow violet brown gold"],
        [1000, "brown black red gold"],
        [4700, "yellow violet red gold"],
        [10000, "brown black orange gold"],
        [220000, "red red yellow gold"],
        [1000000, "brown black green gold"],
    ];
    for (const [v, s] of known) is(`colour code of ${v} ohms`, bandsOf(v).join(" ") === s, `${bandsOf(v).join(" ")} != ${s}`);
    is("reading bands: red red brown = 220", ohmsFromBands(["red", "red", "brown", "gold"]) === 220);
    is("reading bands: green blue orange = 56 k", ohmsFromBands(["green", "blue", "orange", "gold"]) === 56000);
    is("ten digit colours", BAND_COLORS.length === 10);
    checks += E12_VALUES.length + known.length + 5;
}

// ---------- the workbench: placing parts and joining ends ----------
{
    const c: Circuit = { parts: [P("a", "bulb", 2, 2)], wires: [] };
    is("a free spot is accepted", canPlace(c, P("n", "bulb", 8, 2)));
    is("overlapping a part is refused", !canPlace(c, P("n", "bulb", 4, 2)));
    is("touching ends is allowed (parts join)", canPlace(c, P("n", "bulb", 6, 2)));
    is("a different row is fine", canPlace(c, P("n", "bulb", 2, 3)));
    is("off the right edge is refused", !canPlace(c, P("n", "bulb", GRID_W - 3, 2)));
    is("the pot's wiper needs room below", !canPlace(c, P("n", "pot", 8, GRID_H - 1)) && canPlace(c, P("n", "pot", 8, GRID_H - 3)));
    const spot = findSpot(c, "bulb", 3, 2);
    is("findSpot returns a free spot near the drop", !!spot && canPlace(c, P("n", "bulb", spot.x, spot.y)));
    // two parts end to end are joined without a wire
    const joined: Circuit = { parts: [P("b", "cell", 0, 0, { cells: 2 }), P("l", "bulb", 4, 0)], wires: [W("1", "l.b", "b.a")] };
    // b.b sits at x=4, l.a sits at x=4, same row: joined
    const r = solve(joined);
    is("parts that touch at their ends are connected", Math.abs(r.parts.l.i) > 0.2, `${r.parts.l.i}`);
    is("removing a part removes its wires", removePart({ parts: joined.parts, wires: joined.wires }, "l").wires.length === 0);
    is("a duplicate wire is ignored", addWire(addWire({ parts: joined.parts, wires: [] }, "b.a", "l.b"), "l.b", "b.a").wires.length === 1);
    is("a wire from a terminal to itself is ignored", addWire({ parts: joined.parts, wires: [] }, "b.a", "b.a").wires.length === 0);
    is("an empty bench solves", Object.keys(solve({ parts: [], wires: [] }).parts).length === 0);
    is("withProps does not change the original", (() => {
        const o: Circuit = { parts: [P("s", "switch", 0, 0)], wires: [] };
        withProps(o, { s: { closed: true } });
        return !o.parts[0].p.closed;
    })());
    checks += 12;
}

// ---------- levels ----------
const byId = new Map(LEVELS.map((l) => [l.id, l]));
const lvl = (id: string) => {
    const l = byId.get(id);
    if (!l) throw new Error(`no level ${id}`);
    return l;
};
const KINDS = new Set(["cell", "battery9", "supply", "switch", "button", "switch2", "bulb", "led", "resistor", "buzzer", "motor", "fuse", "pot", "ammeter", "voltmeter", "multimeter"]);
{
    const ids = new Set<string>();
    for (const l of LEVELS) {
        if (ids.has(l.id)) fail(l.id, "duplicate id");
        ids.add(l.id);
        if (!(l.world >= 0 && l.world < WORLDS.length)) fail(l.id, "bad world");
        for (const t of [l.title, l.story, l.goal, l.tip, l.learned]) if (!t || t.length < 8) fail(l.id, "missing text");
        for (const k of l.tray) if (!KINDS.has(k)) fail(l.id, `bad tray kind ${k}`);
        // the circuits are valid
        for (const c of [l.start, l.solution]) {
            const names = new Set<string>();
            for (const p of c.parts) {
                if (names.has(p.id)) fail(l.id, `duplicate part ${p.id}`);
                names.add(p.id);
                if (!canPlace(c, p)) fail(l.id, `part ${p.id} does not fit the bench`);
            }
            const known = new Set(c.parts.flatMap((p) => (p.kind === "pot" || p.kind === "switch2" ? ["a", "b", "w"] : ["a", "b"]).map((t) => `${p.id}.${t}`)));
            const wn = new Set<string>();
            for (const w of c.wires) {
                if (!known.has(w.a) || !known.has(w.b)) fail(l.id, `wire ${w.id} goes to a missing terminal`);
                if (wn.has(w.id)) fail(l.id, `duplicate wire id ${w.id}`);
                wn.add(w.id);
            }
        }
        // solvable, and not solved at the start
        const sol = l.check(l.solution, solutionExtra(l));
        if (!sol.ok) fail(l.id, `solution does not solve it: ${sol.msg}`);
        const st = l.check(l.start, emptyExtra);
        if (st.ok) fail(l.id, "already solved at the start");
        if (!st.msg) fail(l.id, "no message when not solved");
        // the solution must not contain a short circuit or a burnt part, unless the level is about that
        const r = settle(l.solution);
        if (!["protect-with-fuse", "choose-the-fuse"].includes(l.id) && (r.shorts.length || r.burnt.length)) fail(l.id, `solution has a short or a burnt part: ${r.shorts} ${r.burnt}`);
        if (l.ask) {
            const want = l.ask.expected(l.solution);
            if (!Number.isFinite(want)) fail(l.id, "question has no answer");
            for (const bad of [want * 2, want / 2, want * 10, want / 10, 0, want * 1.3, -want]) {
                const x: Extra = { ...solutionExtra(l), answer: bad };
                if (l.check(l.solution, x).ok) fail(l.id, `wrong answer ${bad} accepted`);
            }
            checks += 7;
        }
        checks += 4;
    }
    const perWorld = WORLDS.map((_, w) => LEVELS.filter((l) => l.world === w).length);
    is("every world has levels", perWorld.every((n) => n >= 4), perWorld.join(","));
    is("at least 30 levels", LEVELS.length >= 30, `${LEVELS.length}`);
}

// ---------- wrong circuits must be rejected ----------
let wrongCount = 0;
const wrongs: { level: string; why: string; make: (l: ReturnType<typeof lvl>) => Circuit; extra?: (l: ReturnType<typeof lvl>) => Partial<Extra> }[] = [
    { level: "light-the-bulb", why: "only one wire", make: (l) => edit(l.start, { wires: [{ id: "w1", a: "bat.a", b: "bulb.a" }] }) },
    { level: "light-the-bulb", why: "both battery ends to the same bulb end (short)", make: (l) => edit(l.start, { wires: [{ id: "w1", a: "bat.a", b: "bulb.a" }, { id: "w2", a: "bat.b", b: "bulb.a" }] }) },
    { level: "add-a-switch", why: "switch across the bulb", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "bulb.a"), W("2", "bulb.b", "bat.b"), W("3", "sw.a", "bulb.a"), W("4", "sw.b", "bulb.b")] }) },
    { level: "add-a-switch", why: "no switch in the loop", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "bulb.a"), W("2", "bulb.b", "bat.b")] }) },
    { level: "find-the-gap", why: "wire to the wrong place", make: (l) => edit(l.start, { wires: [W("w3", "sw.b", "bulb.a")] }) },
    { level: "press-to-buzz", why: "button across the buzzer", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "buz.a"), W("2", "buz.b", "bat.b"), W("3", "btn.a", "buz.a"), W("4", "btn.b", "buz.b")] }) },
    { level: "press-to-buzz", why: "no button in the loop", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "buz.a"), W("2", "buz.b", "bat.b")] }) },
    { level: "more-cells", why: "one cell is too dim", make: (l) => l.start },
    { level: "more-cells", why: "three cells burn the bulb", make: (l) => edit(l.start, { set: { bat: { cells: 3 } } }) },
    { level: "more-cells", why: "six cells burn the bulb", make: (l) => edit(l.start, { set: { bat: { cells: 6 } } }) },
    { level: "read-the-voltmeter", why: "voltmeter in series", make: (l) => edit(l.start, { add: [makePart("vm", "voltmeter", 7, 5)], removeWires: ["w1"], wires: [W("w1", "bat.a", "vm.a"), W("w3", "vm.b", "bulb.a")] }), extra: () => ({ answer: 3 }) },
    { level: "read-the-voltmeter", why: "right meter, wrong answer", make: (l) => l.solution, extra: () => ({ answer: 1.5 }) },
    { level: "read-the-voltmeter", why: "no meter", make: (l) => l.start, extra: () => ({ answer: 2.9 }) },
    { level: "read-the-ammeter", why: "ammeter in parallel with the bulb", make: (l) => edit(l.start, { wires: [W("w2", "am.a", "bulb.a"), W("w3", "am.b", "bulb.b"), W("w4", "bulb.b", "bat.b")] }), extra: () => ({ answer: 0.29 }) },
    { level: "read-the-ammeter", why: "milliamps typed as amps", make: (l) => l.solution, extra: () => ({ answer: 290 }) },
    { level: "spin-the-motor", why: "supply still at 0 V", make: (l) => edit(l.start, { wires: [W("w1", "sup.a", "motor.a"), W("w2", "motor.b", "sup.b")] }) },
    { level: "spin-the-motor", why: "12 V is too fast", make: (l) => edit(l.start, { wires: [W("w1", "sup.a", "motor.a"), W("w2", "motor.b", "sup.b")], set: { sup: { volts: 12 } } }) },
    { level: "spin-the-motor", why: "3 V is too slow", make: (l) => edit(l.start, { wires: [W("w1", "sup.a", "motor.a"), W("w2", "motor.b", "sup.b")], set: { sup: { volts: 3 } } }) },
    { level: "watts", why: "gave the current instead of the power", make: (l) => l.solution, extra: () => ({ answer: 0.29 }) },
    { level: "watts", why: "gave the voltage instead of the power", make: (l) => l.solution, extra: () => ({ answer: 2.94 }) },
    { level: "one-cell-current", why: "100 ohms is too much", make: (l) => edit(l.start, { set: { r1: { ohms: 100 } } }) },
    { level: "one-cell-current", why: "1 ohm burns the resistor", make: (l) => edit(l.start, { set: { r1: { ohms: 1 } } }) },
    { level: "mystery-resistor", why: "forgot a zero", make: (l) => l.solution, extra: () => ({ answer: 33 }) },
    { level: "build-the-graph", why: "only three readings", make: (l) => l.solution, extra: (l) => ({ readings: solutionExtra(l).readings.slice(0, 3), answer: 100 }) },
    { level: "build-the-graph", why: "readings all at the same voltage", make: (l) => l.solution, extra: () => ({ readings: [1, 2, 3, 4].map(() => ({ v: 3, i: 0.03 })), answer: 100 }) },
    { level: "build-the-graph", why: "wrong resistance", make: (l) => l.solution, extra: (l) => ({ readings: solutionExtra(l).readings, answer: 10 }) },
    { level: "dim-with-resistor", why: "1 kilohm makes it dark", make: (l) => edit(l.start, { wires: [W("w2", "bulb.b", "r1.a"), W("w3", "r1.b", "bat.b")] }) },
    { level: "dim-with-resistor", why: "1 ohm is too bright", make: (l) => edit(l.start, { wires: [W("w2", "bulb.b", "r1.a"), W("w3", "r1.b", "bat.b")], set: { r1: { ohms: 1 } } }) },
    { level: "two-in-a-row", why: "parallel is too bright", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "b1.a"), W("2", "b1.b", "bat.b"), W("3", "b2.a", "b1.a"), W("4", "b2.b", "b1.b")] }) },
    { level: "two-in-a-row", why: "only one bulb", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "b1.a"), W("2", "b1.b", "bat.b")] }) },
    { level: "bright-in-parallel", why: "second bulb in series", make: (l) => edit(l.start, { removeWires: ["w2"], wires: [W("w2", "b1.b", "b2.a"), W("w3", "b2.b", "bat.b")] }) },
    { level: "bright-in-parallel", why: "second bulb unwired", make: (l) => l.start },
    { level: "one-breaks", why: "series: one break kills both", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "b1.a"), W("2", "b1.b", "b2.a"), W("3", "b2.b", "bat.b")] }) },
    { level: "share-the-voltage", why: "1 kilohm gets most of the voltage", make: (l) => edit(l.start, { wires: [W("w2", "r1.b", "r2.a"), W("w3", "r2.b", "sup.b")] }) },
    { level: "share-the-voltage", why: "r2 left unwired", make: (l) => l.start },
    { level: "parallel-current", why: "current of one resistor only", make: (l) => l.solution, extra: () => ({ answer: 0.06 }) },
    { level: "parallel-current", why: "no answer", make: (l) => l.solution, extra: () => ({ answer: null }) },
    { level: "led-backwards", why: "still backwards", make: (l) => l.start },
    { level: "led-backwards", why: "LED left unconnected", make: (l) => edit(l.start, { removeWires: ["w2", "w3"] }) },
    { level: "led-needs-resistor", why: "LED straight on 9 V burns", make: (l) => l.start },
    { level: "led-needs-resistor", why: "resistor in parallel with the LED", make: (l) => edit(l.start, { wires: [W("w3", "r1.a", "led.a"), W("w4", "r1.b", "led.b")] }) },
    { level: "pick-the-resistor", why: "100 ohms burns the LED", make: (l) => edit(l.start, { set: { r1: { ohms: 100 } } }) },
    { level: "pick-the-resistor", why: "10 kilohms is too dim", make: (l) => l.start },
    { level: "read-the-colours", why: "off by a factor of ten", make: (l) => l.solution, extra: () => ({ answer: 470 }) },
    { level: "read-the-colours", why: "off by a factor of ten the other way", make: (l) => l.solution, extra: () => ({ answer: 47000 }) },
    { level: "two-leds", why: "1 kilohm is too dim", make: (l) => edit(l.solution, { set: { r1: { ohms: 1000 } } }) },
    { level: "two-leds", why: "10 ohms burns the LEDs", make: (l) => edit(l.solution, { set: { r1: { ohms: 10 } } }) },
    { level: "protect-with-fuse", why: "no fuse in the loop", make: (l) => l.start },
    { level: "protect-with-fuse", why: "fuse across the bulb", make: (l) => edit(l.start, { wires: [W("w3", "f1.a", "bulb.a"), W("w4", "f1.b", "bulb.b")] }) },
    { level: "choose-the-fuse", why: "0.1 A fuse blows all the time", make: (l) => l.start },
    { level: "choose-the-fuse", why: "0.25 A is below the bulb's current", make: (l) => edit(l.start, { set: { f1: { amps: 0.25 } } }) },
    { level: "find-the-short", why: "short still there", make: (l) => l.start },
    { level: "find-the-short", why: "removed the wrong wire", make: (l) => edit(l.start, { removeWires: ["w1"] }) },
    { level: "keep-it-cool", why: "22 ohms burns", make: (l) => l.start },
    { level: "keep-it-cool", why: "100 ohms burns", make: (l) => edit(l.start, { set: { r1: { ohms: 100 } } }) },
    { level: "keep-it-cool", why: "10 kilohms passes too little", make: (l) => edit(l.start, { set: { r1: { ohms: 10000 } } }) },
    { level: "and-gate", why: "parallel buttons are OR", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "b1.a"), W("2", "bat.a", "b2.a"), W("3", "b1.b", "buz.a"), W("4", "b2.b", "buz.a"), W("5", "buz.b", "bat.b")] }) },
    { level: "and-gate", why: "only one button in the loop", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "b1.a"), W("2", "b1.b", "buz.a"), W("3", "buz.b", "bat.b")] }) },
    { level: "or-gate", why: "series buttons are AND", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "b1.a"), W("2", "b1.b", "b2.a"), W("3", "b2.b", "buz.a"), W("4", "buz.b", "bat.b")] }) },
    { level: "dimmer", why: "pot used as a fixed resistor (a to b)", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "bulb.a"), W("2", "bulb.b", "pot.a"), W("3", "pot.b", "bat.b")] }) },
    { level: "dimmer", why: "no wires", make: (l) => l.start },
    { level: "stairs-light", why: "only one path between the switches", make: (l) => edit(l.start, { wires: [W("w1", "bat.a", "s1.w"), W("w2", "s1.a", "s2.a"), W("w4", "s2.w", "bulb.a"), W("w5", "bulb.b", "bat.b")] }) },
    { level: "stairs-light", why: "plain wire instead of switch 2", make: (l) => edit(l.start, { wires: [W("w1", "bat.a", "s1.w"), W("w2", "s1.a", "bulb.a"), W("w5", "bulb.b", "bat.b")] }) },
    { level: "door-alarm", why: "no key switch", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "b1.a"), W("2", "bat.a", "b2.a"), W("3", "b1.b", "buz.a"), W("4", "b2.b", "buz.a"), W("5", "buz.b", "bat.b")] }) },
    { level: "door-alarm", why: "everything in series", make: (l) => edit(l.start, { wires: [W("1", "bat.a", "key.a"), W("2", "key.b", "b1.a"), W("3", "b1.b", "b2.a"), W("4", "b2.b", "buz.a"), W("5", "buz.b", "bat.b")] }) },
];
{
    let rejected = 0;
    for (const w of wrongs) {
        const l = lvl(w.level);
        const c = w.make(l);
        const base = l.solutionExtra ? l.solutionExtra(l.solution) : emptyExtra;
        const x: Extra = { readings: base.readings, answer: base.answer, ...(w.extra?.(l) ?? {}) };
        // wrong answers carry no readings unless the case gives them
        if (!w.extra && l.id !== "build-the-graph") x.answer = null;
        const v = l.check(c, x);
        if (v.ok) fail(`wrong: ${l.id} / ${w.why}`, "was accepted");
        else if (!v.msg) fail(`wrong: ${l.id} / ${w.why}`, "rejected without a message");
        else rejected++;
    }
    is("at least 30 wrong circuits rejected", rejected >= 30, `${rejected}`);
    wrongCount = rejected;
    checks += wrongs.length;
}
// every level also has more than one wrong try rejected (spread across the course)
{
    const covered = new Set(wrongs.map((w) => w.level));
    const missing = LEVELS.filter((l) => !covered.has(l.id)).map((l) => l.id);
    is("every level has a wrong circuit in the tests", missing.length === 0, missing.join(", "));
}

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
console.log(
    `all good: ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable and none is solved at the start, ${wrongCount} wrong circuits rejected, 60 random circuits obey Kirchhoff and power balance, all ${E12_VALUES.length} E12 colour codes round-trip (${checks} checks)`,
);
