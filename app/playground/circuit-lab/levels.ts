// Circuit Lab levels. Each level has a start circuit, a goal that is checked by a pure function on the solved circuit,
// and a solution circuit (used by the tests to prove the level can be solved).
import { cloneCircuit, makePart, propsOf, settle, withProps, type Circuit, type Kind, type Part, type Props, type Result, type Wire } from "./engine";

export interface Reading {
    v: number;
    i: number;
}
export interface Extra {
    readings: Reading[];
    answer: number | null;
}
export interface Verdict {
    ok: boolean;
    msg: string;
}
export interface Ask {
    text: string;
    unit: string;
    expected: (c: Circuit) => number;
    rel?: number; // allowed relative error
    abs?: number; // allowed absolute error
}
export interface Level {
    id: string;
    world: number;
    title: string;
    story: string;
    goal: string;
    tip: string;
    learned: string;
    tray: Kind[];
    start: Circuit;
    solution: Circuit;
    check: (c: Circuit, x: Extra) => Verdict;
    ask?: Ask;
    readings?: boolean; // shows the lab notebook with a "record reading" button
    hideOhms?: boolean; // resistor values are secret: read the colour bands
    solutionExtra?: (c: Circuit) => Extra;
}

export const WORLDS = [
    { icon: "💡", title: "What is a circuit?", blurb: "Light a bulb, flip a switch, find the gap." },
    { icon: "🔋", title: "Voltage and current", blurb: "Push with volts, count the flow in amps." },
    { icon: "📈", title: "Ohm's law", blurb: "V = I × R. Measure it and graph it." },
    { icon: "🔀", title: "Series and parallel", blurb: "One path or many paths? It changes everything." },
    { icon: "🔴", title: "LEDs and resistors", blurb: "Pick the right resistor and read its colours." },
    { icon: "🧯", title: "Power and safety", blurb: "Fuses, short circuits and hot parts." },
    { icon: "🧩", title: "Puzzles", blurb: "AND, OR, a dimmer and a stairs light." },
];

// ---------- tiny builders ----------
const P = (id: string, kind: Kind, x: number, y: number, p: Props = {}): Part => makePart(id, kind, x, y, p, true);
const W = (id: string, a: string, b: string): Wire => ({ id, a, b });
const C = (parts: Part[], wires: Wire[] = []): Circuit => ({ parts, wires });
export interface Edit {
    add?: Part[];
    wires?: Wire[];
    removeWires?: string[];
    remove?: string[];
    set?: Record<string, Props>;
}
/** A copy of the circuit with some changes: used for solutions and for the "wrong circuit" tests */
export function edit(base: Circuit, e: Edit): Circuit {
    const c = cloneCircuit(base);
    const rm = new Set(e.remove ?? []);
    const touches = (t: string) => rm.has(t.slice(0, t.lastIndexOf(".")));
    return withProps(
        {
            parts: [...c.parts.filter((p) => !rm.has(p.id)), ...(e.add ?? [])],
            wires: [...c.wires.filter((w) => !(e.removeWires ?? []).includes(w.id) && !touches(w.a) && !touches(w.b)), ...(e.wires ?? [])],
        },
        e.set ?? {},
    );
}

// ---------- goal helpers ----------
const ok = (msg: string): Verdict => ({ ok: true, msg });
const no = (msg: string): Verdict => ({ ok: false, msg });
const sim = (c: Circuit, over: Record<string, Props> = {}, forced: string[] = []): Result => settle(withProps(c, over), forced);
const lit = (r: Result, id: string) => !!r.parts[id] && !r.parts[id].burnt && r.parts[id].level >= 0.1;
const level = (r: Result, id: string) => r.parts[id]?.level ?? 0;
const amps = (r: Result, id: string) => Math.abs(r.parts[id]?.i ?? 0);
const volts = (r: Result, id: string) => Math.abs(r.parts[id]?.v ?? 0);
const ohmsOf = (c: Circuit, id: string) => propsOf(c.parts.find((p) => p.id === id)!).ohms ?? 0;

/** The reading of the first voltmeter and the first ammeter on the bench, or null */
export function measure(c: Circuit): Reading | null {
    const r = settle(c);
    const vm = c.parts.find((p) => p.kind === "voltmeter" || (p.kind === "multimeter" && propsOf(p).mode === "V"));
    const am = c.parts.find((p) => p.kind === "ammeter" || (p.kind === "multimeter" && propsOf(p).mode === "A"));
    if (!vm || !am) return null;
    return { v: r.parts[vm.id].reading, i: r.parts[am.id].reading };
}
export function meterReading(c: Circuit, kind: "voltmeter" | "ammeter"): number {
    const r = settle(c);
    const m = c.parts.find((p) => p.kind === kind || (p.kind === "multimeter" && propsOf(p).mode === (kind === "voltmeter" ? "V" : "A")));
    return m ? r.parts[m.id].reading : NaN;
}
export function answerOk(ask: Ask, c: Circuit, answer: number | null): boolean {
    if (answer === null || !Number.isFinite(answer)) return false;
    const want = ask.expected(c);
    if (!Number.isFinite(want)) return false;
    const tol = Math.max(ask.abs ?? 0, (ask.rel ?? 0) * Math.abs(want));
    return Math.abs(answer - want) <= tol;
}

const BAT2 = { cells: 2 };

// ---------- levels ----------
const L1S = C([P("bat", "cell", 1, 7, BAT2), P("bulb", "bulb", 7, 2)]);
const L2S = C([P("bat", "cell", 1, 7, BAT2), P("bulb", "bulb", 7, 2), P("sw", "switch", 13, 2)]);
const L3S = C([P("bat", "cell", 1, 7, BAT2), P("bulb", "bulb", 7, 2), P("sw", "switch", 13, 2, { closed: true })], [W("w1", "bat.a", "bulb.a"), W("w2", "bulb.b", "sw.a")]);
const L4S = C([P("bat", "cell", 1, 7), P("btn", "button", 7, 2), P("buz", "buzzer", 13, 2)]);
const L5S = C([P("bat", "cell", 1, 7, { cells: 1 }), P("bulb", "bulb", 7, 2)], [W("w1", "bat.a", "bulb.a"), W("w2", "bulb.b", "bat.b")]);
const L6S = C([P("bat", "cell", 1, 7, BAT2), P("bulb", "bulb", 7, 2)], [W("w1", "bat.a", "bulb.a"), W("w2", "bulb.b", "bat.b")]);
const L7S = C([P("bat", "cell", 1, 7, BAT2), P("bulb", "bulb", 7, 2), P("am", "ammeter", 13, 2)], [W("w1", "bat.a", "bulb.a")]);
const L8S = C([P("sup", "supply", 1, 7, { volts: 0 }), P("motor", "motor", 7, 2)]);
const L10S = C([P("bat", "cell", 1, 7, { cells: 1 }), P("r1", "resistor", 7, 2, { ohms: 1000 })], [W("w1", "bat.a", "r1.a"), W("w2", "r1.b", "bat.b")]);
const L11S = C([P("sup", "supply", 1, 7, { volts: 6 }), P("mys", "resistor", 7, 2, { ohms: 330 }), P("am", "ammeter", 13, 2)], [W("w1", "sup.a", "mys.a"), W("w2", "mys.b", "am.a"), W("w3", "am.b", "sup.b")]);
const L12S = C(
    [P("sup", "supply", 1, 7, { volts: 0, max: 6 }), P("r1", "resistor", 7, 2, { ohms: 100 }), P("am", "ammeter", 13, 2), P("vm", "voltmeter", 7, 5)],
    [W("w1", "sup.a", "r1.a"), W("w2", "r1.b", "am.a"), W("w3", "am.b", "sup.b"), W("w4", "vm.a", "r1.a"), W("w5", "vm.b", "r1.b")],
);
const L13S = C([P("bat", "cell", 1, 7, BAT2), P("bulb", "bulb", 7, 2), P("r1", "resistor", 13, 2, { ohms: 1000 })], [W("w1", "bat.a", "bulb.a")]);
const L14S = C([P("bat", "cell", 1, 7, BAT2), P("b1", "bulb", 7, 2), P("b2", "bulb", 13, 2)]);
const L15S = C([P("bat", "cell", 1, 7, BAT2), P("b1", "bulb", 7, 2), P("b2", "bulb", 13, 2)], [W("w1", "bat.a", "b1.a"), W("w2", "b1.b", "bat.b")]);
const L17S = C([P("sup", "supply", 1, 7, { volts: 6 }), P("r1", "resistor", 7, 2, { ohms: 220 }), P("r2", "resistor", 13, 2, { ohms: 1000 })], [W("w1", "sup.a", "r1.a")]);
const L18S = C(
    [P("sup", "supply", 1, 7, { volts: 6 }), P("r1", "resistor", 7, 2, { ohms: 100 }), P("r2", "resistor", 13, 2, { ohms: 300 })],
    [W("w1", "sup.a", "r1.a"), W("w2", "r1.b", "sup.b"), W("w3", "r2.a", "r1.a"), W("w4", "r2.b", "r1.b")],
);
const L19S = C(
    [P("bat", "battery9", 1, 7), P("r1", "resistor", 7, 2, { ohms: 470 }), P("led", "led", 13, 2)],
    [W("w1", "bat.a", "r1.a"), W("w2", "r1.b", "led.b"), W("w3", "led.a", "bat.b")],
);
const L20S = C([P("bat", "battery9", 1, 7), P("r1", "resistor", 7, 2, { ohms: 470 }), P("led", "led", 13, 2)], [W("w1", "bat.a", "led.a"), W("w2", "led.b", "bat.b")]);
const L21S = C(
    [P("bat", "battery9", 1, 7), P("r1", "resistor", 7, 2, { ohms: 10000 }), P("led", "led", 13, 2)],
    [W("w1", "bat.a", "r1.a"), W("w2", "r1.b", "led.a"), W("w3", "led.b", "bat.b")],
);
const L22S = C([P("r1", "resistor", 7, 3, { ohms: 4700 })]);
const L23S = C([P("bat", "battery9", 1, 7), P("led1", "led", 1, 2), P("led2", "led", 7, 2), P("r1", "resistor", 13, 2, { ohms: 1000 })]);
const L24S = C([P("bat", "battery9", 1, 7), P("bulb", "bulb", 7, 2), P("f1", "fuse", 13, 2, { amps: 0.5 })], [W("w1", "bat.a", "bulb.a"), W("w2", "bulb.b", "bat.b")]);
const L25S = C(
    [P("bat", "cell", 1, 7, BAT2), P("bulb", "bulb", 7, 2), P("f1", "fuse", 13, 2, { amps: 0.1 }), P("sh", "button", 7, 5)],
    [W("w1", "bat.a", "bulb.a"), W("w2", "bulb.b", "f1.a"), W("w3", "f1.b", "bat.b"), W("w4", "sh.a", "bulb.a"), W("w5", "sh.b", "bulb.b")],
);
const L26S = C(
    [P("bat", "cell", 1, 7, BAT2), P("bulb", "bulb", 7, 2), P("sw", "switch", 13, 2, { closed: true })],
    [W("w1", "bat.a", "bulb.a"), W("w2", "bulb.b", "sw.a"), W("w3", "sw.b", "bat.b"), W("oops", "bulb.a", "bulb.b")],
);
const L27S = C([P("sup", "supply", 1, 7, { volts: 12 }), P("r1", "resistor", 7, 2, { ohms: 22 })], [W("w1", "sup.a", "r1.a"), W("w2", "r1.b", "sup.b")]);
const L28S = C([P("bat", "cell", 1, 7, BAT2), P("b1", "button", 1, 2), P("b2", "button", 7, 2), P("buz", "buzzer", 13, 2)]);
const L30S = C([P("bat", "cell", 1, 7, BAT2), P("bulb", "bulb", 7, 2), P("pot", "pot", 13, 2, { pos: 0.5 })]);
const L31S = C([P("bat", "cell", 1, 7, BAT2), P("s1", "switch2", 1, 2), P("s2", "switch2", 13, 2), P("bulb", "bulb", 7, 7)]);
const L32S = C([P("bat", "cell", 1, 7, BAT2), P("key", "switch", 1, 2), P("b1", "button", 7, 2), P("b2", "button", 7, 5), P("buz", "buzzer", 13, 2)]);

const L6A: Ask = { text: "What does the voltmeter say?", unit: "V", expected: (c) => meterReading(c, "voltmeter"), abs: 0.1 };
const L7A: Ask = { text: "How many amps does the ammeter show?", unit: "A", expected: (c) => meterReading(c, "ammeter"), abs: 0.02 };
const L9A: Ask = { text: "How many watts does the bulb use?", unit: "W", expected: (c) => sim(c).parts.bulb.p, rel: 0.08 };
const L11A: Ask = { text: "What is the resistance?", unit: "Ω", expected: (c) => ohmsOf(c, "mys"), rel: 0.05 };
const L12A: Ask = { text: "What resistance does the graph show?", unit: "Ω", expected: (c) => ohmsOf(c, "r1"), rel: 0.05 };
const L18A: Ask = { text: "What is the total current from the supply?", unit: "A", expected: (c) => -sim(c).parts.sup.i, abs: 0.004 };
const L22A: Ask = { text: "What is the value of the resistor?", unit: "Ω", expected: (c) => ohmsOf(c, "r1"), rel: 0.01 };

export const LEVELS: Level[] = [
    {
        id: "light-the-bulb",
        world: 0,
        title: "Light the bulb",
        story: "Here are a battery and a bulb. They are not talking to each other yet.",
        goal: "Make the bulb glow.",
        tip: "Drag from a dot on the battery to a dot on the bulb to make a wire. You need two wires, so the current can go all the way round and back.",
        learned: "A circuit is a loop. Current flows out of the battery, through the bulb, and back in.",
        tray: [],
        start: L1S,
        solution: edit(L1S, { wires: [W("w1", "bat.a", "bulb.a"), W("w2", "bulb.b", "bat.b")] }),
        check: (c) => (lit(sim(c), "bulb") ? ok("The bulb is glowing!") : no("The bulb is dark. Make a loop: battery, bulb, and back to the battery.")),
    },
    {
        id: "add-a-switch",
        world: 0,
        title: "Add a switch",
        story: "Switching the light on and off is easier than pulling out a wire.",
        goal: "Wire the battery, bulb and switch in one loop. The bulb must be on when the switch is closed and off when it is open.",
        tip: "Tap the switch to open or close it. It has to be part of the loop, in a row with the bulb.",
        learned: "A switch opens or closes the loop. Open means a gap, and no current can flow through a gap.",
        tray: [],
        start: L2S,
        solution: edit(L2S, { wires: [W("w1", "bat.a", "bulb.a"), W("w2", "bulb.b", "sw.a"), W("w3", "sw.b", "bat.b")] }),
        check: (c) => {
            if (!lit(sim(c, { sw: { closed: true } }), "bulb")) return no("With the switch closed the bulb should glow. Is the switch in the loop?");
            if (lit(sim(c, { sw: { closed: false } }), "bulb")) return no("The bulb is still on with the switch open. The switch must be in the same loop.");
            return ok("On when closed, off when open. That is a working switch.");
        },
    },
    {
        id: "find-the-gap",
        world: 0,
        title: "Find the gap",
        story: "The switch is closed, but the bulb is dark. Something is missing.",
        goal: "Fix the circuit so the bulb glows.",
        tip: "Follow the path from the battery with your finger. Where does it stop? Look for a dot with no wire.",
        learned: "One missing wire is enough to stop everything. Current needs a complete loop.",
        tray: [],
        start: L3S,
        solution: edit(L3S, { wires: [W("w3", "sw.b", "bat.b")] }),
        check: (c) => (lit(sim(c, { sw: { closed: true } }), "bulb") ? ok("Fixed! The loop is complete.") : no("The bulb is still dark. There is still a gap somewhere.")),
    },
    {
        id: "press-to-buzz",
        world: 0,
        title: "Press to buzz",
        story: "A doorbell is just a battery, a push button and a buzzer.",
        goal: "Make the buzzer sound only while the button is pressed.",
        tip: "Hold the button down on the bench. Put the button and the buzzer in one loop with the battery.",
        learned: "A push button is a switch that closes only while you press it. Sound needs a current too.",
        tray: [],
        start: L4S,
        solution: edit(L4S, { wires: [W("w1", "bat.a", "btn.a"), W("w2", "btn.b", "buz.a"), W("w3", "buz.b", "bat.b")] }),
        check: (c) => {
            if (!sim(c, { btn: { closed: true } }).parts.buz.on) return no("The buzzer is silent even when the button is pressed.");
            if (sim(c, { btn: { closed: false } }).parts.buz.on) return no("The buzzer sounds without the button. The button must be in the loop.");
            return ok("Ding dong! Sound only when you press.");
        },
    },
    {
        id: "more-cells",
        world: 1,
        title: "More cells, more glow",
        story: "One cell makes the bulb dim. This bulb is happy at about 3 volts.",
        goal: "Make the bulb fully bright, but do not burn it out.",
        tip: "Tap the battery and add cells. Each cell is 1.5 V and they add up. Too many cells and the bulb goes pop.",
        learned: "Voltage is the push. Cells in a row add their voltages. More push means more current and a brighter bulb, up to the bulb's limit.",
        tray: [],
        start: L5S,
        solution: edit(L5S, { set: { bat: { cells: 2 } } }),
        check: (c) => {
            const r = sim(c);
            if (r.parts.bulb.burnt) return no("Pop! Too much voltage. The bulb burnt out. Take a cell away.");
            if (level(r, "bulb") < 0.85) return no("The bulb is dim. Add a cell.");
            return ok("Bright and safe. Two cells give 3 V.");
        },
    },
    {
        id: "read-the-voltmeter",
        world: 1,
        title: "Read the voltmeter",
        story: "A voltmeter measures the push between two points. You connect it across the part, not in the loop.",
        goal: "Put a voltmeter across the bulb and type the voltage you read. The bulb must keep glowing.",
        tip: "Drag a voltmeter from the tray. Wire its two dots to the two dots of the bulb. That is called in parallel.",
        learned: "A voltmeter goes in parallel. It has a huge resistance, so it takes almost no current and does not disturb the circuit.",
        tray: ["voltmeter"],
        start: L6S,
        solution: edit(L6S, { add: [makePart("vm", "voltmeter", 7, 5)], wires: [W("w3", "vm.a", "bulb.a"), W("w4", "vm.b", "bulb.b")] }),
        ask: L6A,
        check: (c, x) => {
            const r = sim(c);
            if (!lit(r, "bulb")) return no("The bulb has to keep glowing. A voltmeter goes across the bulb, not in the loop.");
            const vm = meterReading(c, "voltmeter");
            if (!(Math.abs(vm) > 1)) return no("Place a voltmeter across the bulb first.");
            if (x.answer === null) return no("Type the reading and press Check.");
            return answerOk(L6A, c, x.answer) ? ok("Right! About 2.9 V, a little under 3 V because the cells have a tiny resistance inside.") : no("That is not what the meter shows. Read it again.");
        },
    },
    {
        id: "read-the-ammeter",
        world: 1,
        title: "Read the ammeter",
        story: "An ammeter counts how much current flows. It must sit inside the loop, so all the current goes through it.",
        goal: "Finish the loop through the ammeter and type the current in amps.",
        tip: "Wire the bulb to the ammeter, and the ammeter to the battery. The ammeter is in series: in a row with the bulb.",
        learned: "An ammeter goes in series. It has almost no resistance. Put it across a battery and you make a short circuit!",
        tray: [],
        start: L7S,
        solution: edit(L7S, { wires: [W("w2", "bulb.b", "am.a"), W("w3", "am.b", "bat.b")] }),
        ask: L7A,
        check: (c, x) => {
            const r = sim(c);
            if (!lit(r, "bulb")) return no("The bulb is dark. Finish the loop through the ammeter.");
            if (Math.abs(meterReading(c, "ammeter")) < 0.05) return no("The ammeter shows nothing. Is it in the loop?");
            if (x.answer === null) return no("Type the reading and press Check.");
            return answerOk(L7A, c, x.answer) ? ok("Yes. About 0.29 A, which is 290 mA.") : no("Not quite. Read the ammeter again. Is it in amps or milliamps?");
        },
    },
    {
        id: "spin-the-motor",
        world: 1,
        title: "Spin the motor",
        story: "A motor spins faster with more voltage. This one is happiest around 6 volts.",
        goal: "Wire the motor to the power supply and turn the dial so it spins at full speed.",
        tip: "Wire the loop first. Then tap the power supply and slide the voltage to about 6 V.",
        learned: "More voltage across a motor gives more current and more speed. A power supply lets you choose the voltage.",
        tray: [],
        start: L8S,
        solution: edit(L8S, { wires: [W("w1", "sup.a", "motor.a"), W("w2", "motor.b", "sup.b")], set: { sup: { volts: 6 } } }),
        check: (c) => {
            const r = sim(c);
            const s = level(r, "motor");
            if (!r.parts.motor.on) return no("The motor is not turning. Wire it to the supply and turn the voltage up.");
            if (s < 0.9) return no("It is turning, but slowly. A bit more voltage.");
            if (s > 1.3) return no("That is too fast. Turn the voltage down a little.");
            return ok("Full speed!");
        },
    },
    {
        id: "watts",
        world: 1,
        title: "How many watts?",
        story: "Power tells you how fast energy is used. It is voltage times current: P = V × I.",
        goal: "Work out the power of the bulb in watts and type it.",
        tip: "The bulb is 10 Ω. Select it to see the voltage and current on its card. Then multiply: watts = volts × amps.",
        learned: "Power in watts = volts × amps. A bulb that uses more watts gives off more light and more heat.",
        tray: [],
        start: L6S,
        solution: L6S,
        ask: L9A,
        check: (c, x) => {
            if (x.answer === null) return no("Type your answer and press Check.");
            return answerOk(L9A, c, x.answer) ? ok("Right. About 0.87 W: roughly 2.9 V × 0.29 A.") : no("Not quite. Multiply the voltage by the current.");
        },
    },
    {
        id: "one-cell-current",
        world: 2,
        title: "Slow the flow",
        story: "A resistor makes it harder for current to flow. The bigger the resistance, the smaller the current.",
        goal: "With one 1.5 V cell, choose a resistor so the current is between 0.08 A and 0.12 A.",
        tip: "Ohm's law: I = V ÷ R. For 0.1 A from 1.5 V you want R about 15 Ω. Tap the resistor to change its value.",
        learned: "Ohm's law: V = I × R. Same voltage and a bigger resistor means a smaller current.",
        tray: [],
        start: L10S,
        solution: edit(L10S, { set: { r1: { ohms: 15 } } }),
        check: (c) => {
            const r = sim(c);
            const i = amps(r, "r1");
            if (r.parts.r1.burnt) return no("The resistor burnt out.");
            if (i < 0.08) return no(`The current is ${(i * 1000).toFixed(0)} mA. That is too small. Use a smaller resistor.`);
            if (i > 0.12) return no(`The current is ${(i * 1000).toFixed(0)} mA. That is too big. Use a bigger resistor.`);
            return ok("Just right, about 0.1 A.");
        },
    },
    {
        id: "mystery-resistor",
        world: 2,
        title: "The mystery resistor",
        story: "The number on this resistor is hidden. But you can find it with a voltmeter and an ammeter.",
        goal: "Find the resistance in ohms and type it.",
        tip: "R = V ÷ I. Put a voltmeter across the resistor, read the ammeter, then divide. The coloured bands tell the same story.",
        learned: "Resistance is voltage divided by current. This is Ohm's law turned around: R = V ÷ I.",
        tray: ["voltmeter"],
        hideOhms: true,
        start: L11S,
        solution: L11S,
        ask: L11A,
        check: (c, x) => {
            if (x.answer === null) return no("Measure it, then type your answer and press Check.");
            return answerOk(L11A, c, x.answer) ? ok("Yes, 330 Ω.") : no("Not quite. Divide the voltage across the resistor by the current through it.");
        },
    },
    {
        id: "build-the-graph",
        world: 2,
        title: "Build the graph",
        story: "Scientists draw a graph to see a law at work. Turn up the voltage and watch what the current does.",
        goal: "Record at least 4 readings that cover 3 volts or more. Then use the graph to find the resistance.",
        tip: "Slide the supply to a new voltage and press Record reading each time. The points make a straight line. The line's slope is 1 ÷ R.",
        learned: "For a resistor, current is proportional to voltage: a straight line through zero. Double the voltage, double the current.",
        tray: [],
        readings: true,
        start: L12S,
        solution: L12S,
        solutionExtra: (c) => {
            const readings = [1, 2.5, 4, 6].map((v) => measure(withProps(c, { sup: { volts: v } }))!);
            return { readings, answer: 100 };
        },
        ask: L12A,
        check: (c, x) => {
            const vs = x.readings.map((r) => r.v).sort((a, b) => a - b);
            if (vs.length < 4) return no(`Record 4 readings (you have ${vs.length}).`);
            if (vs[vs.length - 1] - vs[0] < 3) return no("Spread your readings out: cover at least 3 volts.");
            for (let k = 1; k < vs.length; k++) if (vs[k] - vs[k - 1] < 0.4) return no("Two readings are almost the same. Change the voltage between readings.");
            if (x.answer === null) return no("Now type the resistance from your graph and press Check.");
            return answerOk(L12A, c, x.answer) ? ok("Yes: 100 Ω. A straight line means the resistance stays the same.") : no("Not quite. Resistance is voltage ÷ current at any point on the line.");
        },
    },
    {
        id: "dim-with-resistor",
        world: 2,
        title: "A dimmer bulb",
        story: "You want a night light: the bulb should glow softly, not blaze.",
        goal: "Add the resistor in the loop so the bulb glows at about a quarter of full brightness.",
        tip: "Finish the loop through the resistor. A resistor in series takes some of the voltage. Try a value between 5 Ω and 15 Ω.",
        learned: "A resistor in series with a load shares the voltage with it. The load gets less, so it is dimmer.",
        tray: [],
        start: L13S,
        solution: edit(L13S, { wires: [W("w2", "bulb.b", "r1.a"), W("w3", "r1.b", "bat.b")], set: { r1: { ohms: 10 } } }),
        check: (c) => {
            const r = sim(c);
            const b = level(r, "bulb");
            if (b < 0.15) return no(b < 0.02 ? "The bulb is dark. Finish the loop and pick a small resistor." : "Too dim. Use a smaller resistor.");
            if (b > 0.45) return no("Too bright. Use a bigger resistor.");
            return amps(r, "r1") > 0.05 ? ok("A soft glow. The resistor took part of the voltage.") : no("The resistor must be in the loop with the bulb.");
        },
    },
    {
        id: "two-in-a-row",
        world: 3,
        title: "Two bulbs in a row",
        story: "Put the bulbs one after the other: a series circuit. There is only one path.",
        goal: "Light both bulbs in series. They will be dim.",
        tip: "Battery to bulb 1, bulb 1 to bulb 2, bulb 2 back to the battery. One single loop.",
        learned: "In series the same current goes through every part, and the voltage is shared. Two bulbs share 3 V, so each gets 1.5 V and glows dimly.",
        tray: [],
        start: L14S,
        solution: edit(L14S, { wires: [W("w1", "bat.a", "b1.a"), W("w2", "b1.b", "b2.a"), W("w3", "b2.b", "bat.b")] }),
        check: (c) => {
            const r = sim(c);
            if (!lit(r, "b1") || !lit(r, "b2")) return no("Both bulbs must glow.");
            if (level(r, "b1") > 0.45 || level(r, "b2") > 0.45) return no("The bulbs are bright. They should be in series (one after the other) so they share the voltage.");
            return Math.abs(amps(r, "b1") - amps(r, "b2")) < 0.005 ? ok("Both are dim. Same current, shared voltage.") : no("In a series loop the same current goes through both bulbs.");
        },
    },
    {
        id: "bright-in-parallel",
        world: 3,
        title: "Bright in parallel",
        story: "Now give each bulb its own path from the battery: a parallel circuit.",
        goal: "Add the second bulb so both bulbs glow brightly.",
        tip: "Wire both ends of bulb 2 to the same two dots as bulb 1. Each bulb now sees the full battery voltage.",
        learned: "In parallel every part gets the full voltage. The battery supplies more current in total, but each bulb stays bright.",
        tray: [],
        start: L15S,
        solution: edit(L15S, { wires: [W("w3", "b2.a", "b1.a"), W("w4", "b2.b", "b1.b")] }),
        check: (c) => {
            const r = sim(c);
            if (!lit(r, "b2")) return no("The second bulb is dark. Give it a path from the battery.");
            if (level(r, "b1") < 0.8 || level(r, "b2") < 0.8) return no("Both bulbs must be bright. In series they share the voltage. Try parallel.");
            return ok("Two bright bulbs.");
        },
    },
    {
        id: "one-breaks",
        world: 3,
        title: "When one bulb breaks",
        story: "Old fairy lights had a problem: when one bulb died, the whole string went dark.",
        goal: "Wire two bulbs so that each one still shines if the other one burns out.",
        tip: "If a bulb breaks, it opens the loop. Give each bulb its own loop with the battery.",
        learned: "Parallel parts work independently. That is why the lights in your house are wired in parallel.",
        tray: [],
        start: L14S,
        solution: edit(L14S, { wires: [W("w1", "bat.a", "b1.a"), W("w2", "b1.b", "bat.b"), W("w3", "b2.a", "b1.a"), W("w4", "b2.b", "b1.b")] }),
        check: (c) => {
            if (!lit(sim(c), "b1") || !lit(sim(c), "b2")) return no("First make both bulbs glow.");
            if (level(sim(c, {}, ["b1"]), "b2") < 0.8) return no("When bulb 1 breaks, bulb 2 goes dark or dim. Wire them in parallel.");
            if (level(sim(c, {}, ["b2"]), "b1") < 0.8) return no("When bulb 2 breaks, bulb 1 goes dark or dim.");
            return ok("Each bulb keeps working. Parallel wins.");
        },
    },
    {
        id: "share-the-voltage",
        world: 3,
        title: "Share the voltage",
        story: "Two resistors in series split the voltage between them. This is a voltage divider.",
        goal: "Finish the circuit and choose R2 so the voltage across R2 is about 2 V.",
        tip: "The supply is 6 V and R1 is 220 Ω. R2 gets R2 ÷ (R1 + R2) of the voltage. For 2 V you want R2 about half of R1, so try 100 Ω or 120 Ω.",
        learned: "In series the voltages add up to the supply voltage. The bigger resistor takes the bigger share.",
        tray: [],
        start: L17S,
        solution: edit(L17S, { wires: [W("w2", "r1.b", "r2.a"), W("w3", "r2.b", "sup.b")], set: { r2: { ohms: 100 } } }),
        check: (c) => {
            const r = sim(c);
            const v2 = volts(r, "r2");
            if (volts(r, "r1") + v2 < 5.8) return no("Make one loop: supply, R1, R2, back to the supply.");
            if (v2 < 1.8) return no(`R2 only gets ${v2.toFixed(1)} V. Use a bigger R2.`);
            if (v2 > 2.2) return no(`R2 gets ${v2.toFixed(1)} V. Use a smaller R2.`);
            return ok("About 2 V on R2 and 4 V on R1.");
        },
    },
    {
        id: "parallel-current",
        world: 3,
        title: "Total current",
        story: "Two resistors in parallel from a 6 V supply. Each one draws its own current.",
        goal: "Find the total current from the supply in amps and type it.",
        tip: "Current through each resistor = 6 V ÷ R. The battery gives the sum of the two.",
        learned: "In parallel the currents add up. A new path always makes the total current bigger.",
        tray: ["ammeter"],
        start: L18S,
        solution: L18S,
        ask: L18A,
        check: (c, x) => {
            if (x.answer === null) return no("Work it out, type it, and press Check.");
            return answerOk(L18A, c, x.answer) ? ok("0.08 A: 0.06 A through 100 Ω plus 0.02 A through 300 Ω.") : no("Not quite. Add the two currents: 6 ÷ 100 and 6 ÷ 300.");
        },
    },
    {
        id: "led-backwards",
        world: 4,
        title: "Which way round?",
        story: "An LED only lets current pass one way, from the flat triangle side (+) toward the bar (−).",
        goal: "The LED is wired backwards. Fix it so it lights.",
        tip: "Tap the two wires that go to the LED to remove them. Connect the resistor to the + side (the triangle's flat end, dot a) and the − side (the bar, dot b) to the battery.",
        learned: "An LED is a diode: current flows in only one direction. The resistor stops too much current from burning it.",
        tray: [],
        start: L19S,
        solution: edit(L19S, { removeWires: ["w2", "w3"], wires: [W("w2", "r1.b", "led.a"), W("w3", "led.b", "bat.b")] }),
        check: (c) => {
            const r = sim(c);
            if (r.parts.led.burnt) return no("The LED burnt out.");
            return r.parts.led.on ? ok("It lights! The current goes the right way now.") : no("Nothing. Check the direction: the current must enter the LED at its + dot (a).");
        },
    },
    {
        id: "led-needs-resistor",
        world: 4,
        title: "The LED pops",
        story: "This LED is connected straight to a 9 V battery. Pop! A resistor is waiting on the bench.",
        goal: "Put the resistor in the loop so the LED lights and survives.",
        tip: "Remove the wire from the battery to the LED. Wire battery → resistor → LED → battery instead.",
        learned: "An LED has almost no resistance once it is on. Without a resistor to limit the current it burns out in a flash.",
        tray: [],
        start: L20S,
        solution: edit(L20S, { removeWires: ["w1"], wires: [W("w1", "bat.a", "r1.a"), W("w3", "r1.b", "led.a")] }),
        check: (c) => {
            const r = sim(c);
            if (r.parts.led.burnt) return no("Pop! The LED burnt out. Put the resistor in series with it.");
            const i = amps(r, "led");
            if (i < 0.002) return no("The LED is not lit yet.");
            return Math.abs(amps(r, "r1") - i) < 0.002 ? ok("A glowing LED and a happy resistor.") : no("The resistor must be in series with the LED.");
        },
    },
    {
        id: "pick-the-resistor",
        world: 4,
        title: "Pick the resistor",
        story: "The LED likes about 15 mA. Too little and it is dim. Too much and it burns.",
        goal: "Choose a resistor so the LED current is between 10 mA and 22 mA.",
        tip: "The resistor drops 9 V − 2 V = 7 V. R = 7 V ÷ 0.015 A ≈ 470 Ω. Tap the resistor to choose a value.",
        learned: "Resistor for an LED: R = (supply − LED voltage) ÷ the current you want. Pick the nearest standard value.",
        tray: [],
        start: L21S,
        solution: edit(L21S, { set: { r1: { ohms: 470 } } }),
        check: (c) => {
            const r = sim(c);
            if (r.parts.led.burnt) return no("The LED burnt out. The resistor is too small.");
            const i = amps(r, "led");
            if (i < 0.01) return no(`Only ${(i * 1000).toFixed(1)} mA. Too dim. Use a smaller resistor.`);
            if (i > 0.022) return no(`${(i * 1000).toFixed(0)} mA is a lot. Use a bigger resistor.`);
            return ok(`${(i * 1000).toFixed(0)} mA: bright and safe.`);
        },
    },
    {
        id: "read-the-colours",
        world: 4,
        title: "Read the colours",
        story: "Resistors are too small for numbers, so they wear coloured bands: first digit, second digit, then the number of zeros.",
        goal: "Read the bands of this resistor and type its value in ohms.",
        tip: "Tap the resistor to see the colour chart. Yellow = 4, violet = 7, red = 2 zeros. The gold band means 5% tolerance.",
        learned: "Colour code: digit, digit, multiplier. For example, yellow-violet-red is 4, 7, then two zeros: 4700 Ω.",
        tray: [],
        hideOhms: true,
        start: L22S,
        solution: L22S,
        ask: L22A,
        check: (c, x) => {
            if (x.answer === null) return no("Read the bands, type the value, and press Check.");
            return answerOk(L22A, c, x.answer) ? ok("4700 Ω, also written 4.7 kΩ.") : no("Not quite. Digits first, then the number of zeros.");
        },
    },
    {
        id: "two-leds",
        world: 4,
        title: "Two LEDs in a row",
        story: "Two LEDs in series need more voltage, because each one takes about 2 V.",
        goal: "Wire both LEDs and the resistor in one loop. Choose the resistor so both LEDs glow safely (8 to 25 mA).",
        tip: "Battery → LED 1 → LED 2 → resistor → battery. The resistor drops 9 − 2 − 2 = 5 V. For 15 mA that is about 330 Ω.",
        learned: "In series the LED voltages add up. The resistor only has to deal with what is left over.",
        tray: [],
        start: L23S,
        solution: edit(L23S, {
            wires: [W("w1", "bat.a", "led1.a"), W("w2", "led1.b", "led2.a"), W("w3", "led2.b", "r1.a"), W("w4", "r1.b", "bat.b")],
            set: { r1: { ohms: 330 } },
        }),
        check: (c) => {
            const r = sim(c);
            if (r.parts.led1.burnt || r.parts.led2.burnt) return no("An LED burnt out. The resistor is too small.");
            const a = amps(r, "led1");
            const b = amps(r, "led2");
            if (a < 0.008 || b < 0.008) return no("The LEDs are dim or dark. Check the loop and use a smaller resistor.");
            if (a > 0.025) return no("Too much current. Use a bigger resistor.");
            return ok("Both LEDs glow with the same current.");
        },
    },
    {
        id: "protect-with-fuse",
        world: 5,
        title: "Protect the bulb",
        story: "This 3 V bulb is on a 9 V battery. It will burn out. A fuse is a thin wire that melts first.",
        goal: "Put the fuse in the loop. The fuse must blow and the bulb must survive.",
        tip: "Remove the wire that closes the loop, then connect the bulb to the fuse and the fuse to the battery. The fuse is in series.",
        learned: "A fuse is the weak link on purpose. When the current is too big, it melts and opens the loop before something else burns.",
        tray: [],
        start: L24S,
        solution: edit(L24S, { removeWires: ["w2"], wires: [W("w2", "bulb.b", "f1.a"), W("w3", "f1.b", "bat.b")] }),
        check: (c) => {
            const r = sim(c);
            if (r.parts.bulb.burnt) return no("The bulb burnt out. The fuse must be in the loop, in series with the bulb.");
            if (!r.parts.f1.burnt) return no("Nothing blew. Wire the fuse into the loop so it sees the current.");
            return ok("The fuse blew and saved the bulb.");
        },
    },
    {
        id: "choose-the-fuse",
        world: 5,
        title: "Choose the fuse",
        story: "A fuse that is too small blows all the time. A fuse that is too big does not protect. A button shorts the bulb to test it.",
        goal: "Pick a fuse rating that lets the bulb glow, but blows when the test button is pressed.",
        tip: "The bulb uses about 0.3 A. Choose a fuse above that. Tap the fuse to change its rating.",
        learned: "Choose a fuse a little above the normal current. A short circuit pushes the current far above it and the fuse blows.",
        tray: [],
        start: L25S,
        solution: edit(L25S, { set: { f1: { amps: 0.5 } } }),
        check: (c) => {
            const normal = sim(c, { sh: { closed: false } });
            if (normal.parts.f1.burnt) return no("The fuse blows even when the bulb is working normally. Use a bigger fuse.");
            if (!lit(normal, "bulb")) return no("The bulb must glow when the button is not pressed.");
            if (!sim(c, { sh: { closed: true } }).parts.f1.burnt) return no("With the button pressed the fuse should blow. Use a smaller fuse.");
            return ok("It lets the bulb work, and blows on a short circuit.");
        },
    },
    {
        id: "find-the-short",
        world: 5,
        title: "Find the short",
        story: "Sparks! A wire went across the bulb. Current now takes the easy way and skips the bulb.",
        goal: "Remove the wire that makes the short circuit so the bulb glows.",
        tip: "Look for a wire across the two dots of the bulb. Tap the wire to remove it.",
        learned: "A short circuit is a path with almost no resistance. A huge current flows, wires heat up and batteries can burn or burst. Fuses exist to stop this.",
        tray: [],
        start: L26S,
        solution: edit(L26S, { removeWires: ["oops"] }),
        check: (c) => {
            const r = sim(c, { sw: { closed: true } });
            if (r.shorts.length) return no("There is still a short circuit: a path with almost no resistance.");
            return lit(r, "bulb") ? ok("The short is gone and the bulb glows.") : no("No short now, but the bulb is dark. Is the loop complete?");
        },
    },
    {
        id: "keep-it-cool",
        world: 5,
        title: "Keep it cool",
        story: "This little resistor is smoking on a 12 V supply. Resistors have a power limit, usually 1/4 W.",
        goal: "Choose a resistor so it stays cool (under 0.25 W) and still passes at least 10 mA.",
        tip: "P = V² ÷ R. For 0.25 W at 12 V you need R of at least 576 Ω. And 12 V ÷ R must stay above 0.01 A.",
        learned: "Power turns into heat: P = V × I. A bigger resistance means less current, less power and less heat.",
        tray: [],
        start: L27S,
        solution: edit(L27S, { set: { r1: { ohms: 680 } } }),
        check: (c) => {
            const r = sim(c);
            if (r.parts.r1.burnt) return no("The resistor burnt out. Use a bigger value.");
            if (r.parts.r1.p > 0.25) return no(`It uses ${r.parts.r1.p.toFixed(2)} W and is too hot. Use a bigger value.`);
            if (amps(r, "r1") < 0.01) return no("It is cool, but the current is below 10 mA. Use a smaller value.");
            return ok(`Only ${(r.parts.r1.p * 1000).toFixed(0)} mW. Cool and working.`);
        },
    },
    {
        id: "and-gate",
        world: 6,
        title: "Both buttons (AND)",
        story: "The vault alarm should sound only when two guards press their buttons together.",
        goal: "Make the buzzer sound only when button 1 AND button 2 are both pressed.",
        tip: "Put the buttons in series: one after the other in the same loop with the buzzer.",
        learned: "Series switches make an AND: every switch must be closed for current to flow.",
        tray: [],
        start: L28S,
        solution: edit(L28S, { wires: [W("w1", "bat.a", "b1.a"), W("w2", "b1.b", "b2.a"), W("w3", "b2.b", "buz.a"), W("w4", "buz.b", "bat.b")] }),
        check: (c) => {
            for (const a of [false, true])
                for (const b of [false, true]) {
                    const on = sim(c, { b1: { closed: a }, b2: { closed: b } }).parts.buz.on;
                    if (on !== (a && b)) return no(`With button 1 ${a ? "pressed" : "released"} and button 2 ${b ? "pressed" : "released"}, the buzzer should be ${a && b ? "ON" : "OFF"}.`);
                }
            return ok("AND works: sound only when both are pressed.");
        },
    },
    {
        id: "or-gate",
        world: 6,
        title: "Either button (OR)",
        story: "A different alarm: either guard can sound it.",
        goal: "Make the buzzer sound when button 1 OR button 2 (or both) are pressed.",
        tip: "Put the buttons side by side, each one with its own path between the battery and the buzzer.",
        learned: "Parallel switches make an OR: any closed switch gives the current a path.",
        tray: [],
        start: L28S,
        solution: edit(L28S, {
            wires: [W("w1", "bat.a", "b1.a"), W("w2", "bat.a", "b2.a"), W("w3", "b1.b", "buz.a"), W("w4", "b2.b", "buz.a"), W("w5", "buz.b", "bat.b")],
        }),
        check: (c) => {
            for (const a of [false, true])
                for (const b of [false, true]) {
                    const on = sim(c, { b1: { closed: a }, b2: { closed: b } }).parts.buz.on;
                    if (on !== (a || b)) return no(`With button 1 ${a ? "pressed" : "released"} and button 2 ${b ? "pressed" : "released"}, the buzzer should be ${a || b ? "ON" : "OFF"}.`);
                }
            return ok("OR works: any button sounds the alarm.");
        },
    },
    {
        id: "dimmer",
        world: 6,
        title: "A dimmer",
        story: "A potentiometer is a resistor with a sliding contact (the wiper). Turn the knob and the resistance changes.",
        goal: "Use the potentiometer so you can turn the bulb from bright to dim.",
        tip: "Put the pot in the loop with the bulb. Use the end dot (a) and the wiper dot (w) as a variable resistor. Then slide the knob.",
        learned: "A potentiometer is a variable resistor. Volume knobs and light dimmers use one.",
        tray: [],
        start: L30S,
        solution: edit(L30S, { wires: [W("w1", "bat.a", "bulb.a"), W("w2", "bulb.b", "pot.a"), W("w3", "pot.w", "bat.b")] }),
        check: (c) => {
            const bs = [0, 0.25, 0.5, 0.75, 1].map((pos) => sim(c, { pot: { pos } }));
            if (bs.some((r) => r.parts.bulb.burnt)) return no("The bulb burnt out.");
            const hi = Math.max(...bs.map((r) => level(r, "bulb")));
            const lo = Math.min(...bs.map((r) => level(r, "bulb")));
            if (hi < 0.7) return no("The bulb is never bright. Put the bulb and the pot in one loop.");
            if (lo > 0.3) return no("The bulb never gets dim. Turning the knob should change the resistance in the loop.");
            return ok("Turn the knob: bright to dim.");
        },
    },
    {
        id: "stairs-light",
        world: 6,
        title: "The stairs light",
        story: "There is a light on the stairs, and a switch at the top and at the bottom. Either switch must be able to flip the light.",
        goal: "Wire two two-way switches so that flipping either one changes the light from on to off, or off to on.",
        tip: "Each switch has a common dot (w) and two throw dots (a, b). Battery → switch 1 (w). Join a to a and b to b between the switches. Switch 2 (w) → bulb → battery.",
        learned: "Two-way switches give two paths. Flipping either switch changes which path is used, so the light toggles from either place.",
        tray: [],
        start: L31S,
        solution: edit(L31S, { wires: [W("w1", "bat.a", "s1.w"), W("w2", "s1.a", "s2.a"), W("w3", "s1.b", "s2.b"), W("w4", "s2.w", "bulb.a"), W("w5", "bulb.b", "bat.b")] }),
        check: (c) => {
            const on = (u1: boolean, u2: boolean) => lit(sim(c, { s1: { up: u1 }, s2: { up: u2 } }), "bulb");
            const tt = on(true, true);
            const ff = on(false, false);
            const tf = on(true, false);
            const ft = on(false, true);
            if (!(tt || ff || tf || ft)) return no("The light never comes on. Make a loop from the battery through the switches and the bulb.");
            if (tt === ff && tf === ft && tt !== tf) return ok("Flip either switch and the light changes. That is a stairs light.");
            return no("Flipping one switch should always toggle the light. Check that both throw dots (a and b) are wired between the switches.");
        },
    },
    {
        id: "door-alarm",
        world: 6,
        title: "The door alarm",
        story: "The alarm should work only when the key switch is ON, and then either button sounds it.",
        goal: "Sound the buzzer when the key switch is closed AND (button 1 OR button 2) is pressed. Never otherwise.",
        tip: "Key switch first, in series. After it, split into two parallel paths, one for each button, and join them at the buzzer.",
        learned: "Real logic mixes series (AND) and parallel (OR). Computers are built from circuits like this.",
        tray: [],
        start: L32S,
        solution: edit(L32S, {
            wires: [
                W("w1", "bat.a", "key.a"),
                W("w2", "key.b", "b1.a"),
                W("w3", "key.b", "b2.a"),
                W("w4", "b1.b", "buz.a"),
                W("w5", "b2.b", "buz.a"),
                W("w6", "buz.b", "bat.b"),
            ],
        }),
        check: (c) => {
            for (const k of [false, true])
                for (const a of [false, true])
                    for (const b of [false, true]) {
                        const on = sim(c, { key: { closed: k }, b1: { closed: a }, b2: { closed: b } }).parts.buz.on;
                        const want = k && (a || b);
                        if (on !== want) return no(`Key ${k ? "closed" : "open"}, button 1 ${a ? "pressed" : "released"}, button 2 ${b ? "pressed" : "released"}: the buzzer should be ${want ? "ON" : "OFF"}.`);
                    }
            return ok("Key AND (button 1 OR button 2). You built logic from wire!");
        },
    },
];

/** What the player has to type for a level's question, computed from the circuit */
export function expectedAnswer(l: Level): number | null {
    return l.ask ? l.ask.expected(l.solution) : null;
}
/** The extras (answer, readings) that go with a level's solution circuit */
export function solutionExtra(l: Level): Extra {
    if (l.solutionExtra) return l.solutionExtra(l.solution);
    return { readings: [], answer: l.ask ? l.ask.expected(l.solution) : null };
}
export const emptyExtra: Extra = { readings: [], answer: null };
