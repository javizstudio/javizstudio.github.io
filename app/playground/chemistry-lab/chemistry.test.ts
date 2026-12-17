// Checks Chemistry Lab: the engine against textbook values (molar masses, balanced equations, pH, shells, valence),
// and every level: solvable, not solved at the start, wrong answers rejected.
// Run with: npm run test:chemistry
import { ELEMENTS, TABLE_ELEMENTS, bySymbol, byZ } from "./elements";
import { balanceReport, gramsOf, indicatorColor, isBalanced, isSimplestBalance, mixPH, molarMass, moleculeFormula, moleculeOk, outerElectrons, parseFormula, pretty, react, setBond, shells, solveBalance, type Bond } from "./engine";
import { LEVELS, MAX_ML, WORLDS, limitingReagent, solutionState, solved, startState, targetGrams, type Level, type State } from "./levels";

let failed = 0;
let checks = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    checks++;
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    checks++;
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};
const throws = (name: string, f: () => unknown) => {
    checks++;
    try {
        f();
        fail(name, "should have thrown");
    } catch {
        /* expected */
    }
};

// ---------- element data ----------
{
    const fe = bySymbol("Fe")!;
    eq("Fe", [fe.z, fe.mass, fe.group, fe.period], [26, 55.845, 8, 4]);
    const na = byZ(11)!;
    eq("Na", [na.sym, na.name, na.group, na.period, na.cat, na.mass], ["Na", "Sodium", 1, 3, "alkali metal", 22.99]);
    eq("He", [byZ(2)!.group, byZ(2)!.period, byZ(2)!.cat], [18, 1, "noble gas"]);
    eq("Cl", [byZ(17)!.sym, byZ(17)!.cat, byZ(17)!.mass], ["Cl", "halogen", 35.45]);
    eq("Au", [bySymbol("Au")!.z, bySymbol("Au")!.mass], [79, 196.967]);
    eq("K is in period 4 group 1", [byZ(19)!.period, byZ(19)!.group], [4, 1]);
    eq("Zn", [byZ(30)!.group, byZ(30)!.period], [12, 4]);
    // the table covers 1..36 exactly once
    eq("elements 1..36", TABLE_ELEMENTS.map((e) => e.z), Array.from({ length: 36 }, (_, i) => i + 1));
    eq("unique symbols", new Set(ELEMENTS.map((e) => e.sym)).size, ELEMENTS.length);
    eq("unique names", new Set(ELEMENTS.map((e) => e.name)).size, ELEMENTS.length);
    // the period of an element follows from the noble gas rows: 2, 10, 18, 36 end periods 1 to 4
    for (const e of TABLE_ELEMENTS) {
        const period = e.z <= 2 ? 1 : e.z <= 10 ? 2 : e.z <= 18 ? 3 : 4;
        if (e.period !== period) fail(`period of ${e.sym}`, `got ${e.period}, want ${period}`);
        // main-group elements: group number matches the outer electrons (1, 2, then 13 to 18 are 3 to 8 outer electrons)
        if (e.z <= 20 && e.z > 2) {
            const want = e.group <= 2 ? e.group : e.group - 10;
            if (outerElectrons(e.z) !== want) fail(`outer electrons of ${e.sym}`, `got ${outerElectrons(e.z)}, want ${want}`);
        }
    }
    // weights go up with the atomic number, except the famous swaps Ar/K and Co/Ni
    for (let z = 2; z <= 36; z++) {
        const a = byZ(z - 1)!;
        const b = byZ(z)!;
        const swap = (a.sym === "Ar" && b.sym === "K") || (a.sym === "Co" && b.sym === "Ni");
        if (swap ? !(b.mass < a.mass) : !(b.mass > a.mass)) fail(`weight order ${a.sym} ${b.sym}`, "weights out of order");
    }
    // noble gases are exactly column 18; halogens exactly column 17
    eq("noble gases", TABLE_ELEMENTS.filter((e) => e.cat === "noble gas").map((e) => e.sym), ["He", "Ne", "Ar", "Kr"]);
    eq("halogens", TABLE_ELEMENTS.filter((e) => e.cat === "halogen").map((e) => e.sym), ["F", "Cl", "Br"]);
    eq("column 18", TABLE_ELEMENTS.filter((e) => e.group === 18).map((e) => e.sym), ["He", "Ne", "Ar", "Kr"]);
    eq("column 17", TABLE_ELEMENTS.filter((e) => e.group === 17).map((e) => e.sym), ["F", "Cl", "Br"]);
    eq("metalloids", TABLE_ELEMENTS.filter((e) => e.cat === "metalloid").map((e) => e.sym), ["B", "Si", "Ge", "As"]);
    eq("column 1", TABLE_ELEMENTS.filter((e) => e.group === 1).map((e) => e.sym), ["H", "Li", "Na", "K"]);
    eq("period 2", TABLE_ELEMENTS.filter((e) => e.period === 2).map((e) => e.z), [3, 4, 5, 6, 7, 8, 9, 10]);
}

// ---------- formula parser ----------
{
    eq("H2O counts", parseFormula("H2O"), { H: 2, O: 1 });
    eq("Ca(OH)2 counts", parseFormula("Ca(OH)2"), { Ca: 1, O: 2, H: 2 });
    eq("Al2(SO4)3 counts", parseFormula("Al2(SO4)3"), { Al: 2, S: 3, O: 12 });
    eq("nested brackets", parseFormula("Fe4[Fe(CN)6]3"), { Fe: 7, C: 18, N: 18 });
    eq("two-letter symbols", parseFormula("NaCl"), { Na: 1, Cl: 1 });
    eq("CO is not Co", parseFormula("CO"), { C: 1, O: 1 });
    eq("Co is not CO", parseFormula("Co"), { Co: 1 });
    eq("hydrate", parseFormula("CuSO4·5H2O"), { Cu: 1, S: 1, O: 9, H: 10 });
    eq("hydrate with a dot", parseFormula("CuSO4.5H2O"), { Cu: 1, S: 1, O: 9, H: 10 });
    eq("C6H12O6", parseFormula("C6H12O6"), { C: 6, H: 12, O: 6 });
    eq("double digits", parseFormula("C12H22O11"), { C: 12, H: 22, O: 11 });
    eq("brackets twice", parseFormula("(NH4)3PO4"), { N: 3, H: 12, P: 1, O: 4 });
    eq("pretty", pretty("Ca(OH)2"), "Ca(OH)₂");
    for (const bad of ["", "H2O)", "(H2O", "Xx2", "h2o", "H0", "2", "()", "H2O$", "Ca(OH]2"]) throws(`bad formula "${bad}" is rejected`, () => parseFormula(bad));
}

// ---------- molar masses (textbook values) ----------
{
    const want: [string, number][] = [
        ["H2O", 18.015],
        ["CO2", 44.009],
        ["NaCl", 58.44],
        ["C6H12O6", 180.156],
        ["Ca(OH)2", 74.09],
        ["Al2(SO4)3", 342.15],
        ["O2", 31.998],
        ["H2", 2.016],
        ["NH3", 17.031],
        ["CH4", 16.043],
        ["CaCO3", 100.09],
        ["H2SO4", 98.08],
        ["Fe2O3", 159.69],
        ["CuSO4·5H2O", 249.68],
        ["C3H8", 44.097],
    ];
    for (const [f, m] of want) near(`molar mass of ${f}`, molarMass(f), m, 0.01);
}

// ---------- shells ----------
{
    const book: number[][] = [[], [1], [2], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [2, 6], [2, 7], [2, 8], [2, 8, 1], [2, 8, 2], [2, 8, 3], [2, 8, 4], [2, 8, 5], [2, 8, 6], [2, 8, 7], [2, 8, 8], [2, 8, 8, 1], [2, 8, 8, 2]];
    for (let z = 0; z <= 20; z++) eq(`shells of ${z} electrons`, shells(z), book[z]);
    // ions: the same electrons make the same shells as the noble gas
    eq("Na+ looks like neon", shells(10), shells(byZ(10)!.z));
    eq("Cl- looks like argon", shells(18), [2, 8, 8]);
}

// ---------- balancing ----------
{
    const known: [string[], string[], number[]][] = [
        [["H2", "O2"], ["H2O"], [2, 1, 2]],
        [["N2", "H2"], ["NH3"], [1, 3, 2]],
        [["CH4", "O2"], ["CO2", "H2O"], [1, 2, 1, 2]],
        [["C3H8", "O2"], ["CO2", "H2O"], [1, 5, 3, 4]],
        [["Al", "O2"], ["Al2O3"], [4, 3, 2]],
        [["Fe2O3", "CO"], ["Fe", "CO2"], [1, 3, 2, 3]],
        [["Ca(OH)2", "HCl"], ["CaCl2", "H2O"], [1, 2, 1, 2]],
        [["Al2(SO4)3", "Ca(OH)2"], ["Al(OH)3", "CaSO4"], [1, 3, 2, 3]],
        [["C6H12O6", "O2"], ["CO2", "H2O"], [1, 6, 6, 6]],
        [["Fe", "O2"], ["Fe2O3"], [4, 3, 2]],
        [["KMnO4", "HCl"], ["KCl", "MnCl2", "H2O", "Cl2"], [2, 16, 2, 2, 8, 5]],
        [["C2H6", "O2"], ["CO2", "H2O"], [2, 7, 4, 6]],
        [["Na", "H2O"], ["NaOH", "H2"], [2, 2, 2, 1]],
        [["Mg", "O2"], ["MgO"], [2, 1, 2]],
    ];
    for (const [r, p, c] of known) {
        const e = { reactants: r, products: p };
        const name = `${r.join("+")}->${p.join("+")}`;
        eq(`solver ${name}`, solveBalance(e), c);
        eq(`${name} is balanced with the book answer`, isSimplestBalance(e, c), true);
        // brute force: the only simplest balanced answer with coefficients up to 16 is the book answer (independent of the solver)
        const n = c.length;
        const found: number[][] = [];
        const cur = Array<number>(n).fill(1);
        const walk = (i: number) => {
            if (i === n) {
                if (isSimplestBalance(e, cur)) found.push([...cur]);
                return;
            }
            for (let v = 1; v <= 16; v++) {
                cur[i] = v;
                walk(i + 1);
            }
        };
        if (n <= 4) {
            walk(0);
            eq(`brute force ${name}`, found, [c]);
        }
    }
    // double and triple of the answer are balanced but not simplest
    const w = { reactants: ["H2", "O2"], products: ["H2O"] };
    eq("4 2 4 is balanced", isBalanced(w, [4, 2, 4]), true);
    eq("4 2 4 is not the smallest", isSimplestBalance(w, [4, 2, 4]), false);
    // wrong answers
    for (const bad of [[1, 1, 1], [2, 1, 1], [1, 2, 2], [2, 2, 2], [2, 1, 3], [0, 1, 0], [2, 1, 2.5], [2, 1], [2, 1, 2, 1]]) eq(`wrong ${bad}`, isBalanced(w, bad), false);
    const rep = balanceReport(w, [1, 1, 1]);
    eq("report H", rep.find((r) => r.element === "H"), { element: "H", left: 2, right: 2, ok: true });
    eq("report O", rep.find((r) => r.element === "O"), { element: "O", left: 2, right: 1, ok: false });
    // impossible equations have no solution
    eq("impossible: H2 -> O2", solveBalance({ reactants: ["H2"], products: ["O2"] }), null);
    eq("impossible: H2O -> H2O2 + H2O... has no unique positive answer", solveBalance({ reactants: ["H2O"], products: ["H2", "O2", "H2O2"] }), null);
}

// ---------- pH ----------
{
    const p = (ca: number, va: number, cb: number, vb: number) => mixPH(ca, va, cb, vb).pH;
    near("0.1 M HCl alone", p(0.1, 50, 0.1, 0), 1, 1e-9);
    near("1 M HCl alone", p(1, 50, 0.1, 0), 0, 1e-9);
    near("0.1 M NaOH alone", p(0.1, 0, 0.1, 50), 13, 1e-9);
    eq("equal moles is exactly 7", p(0.1, 50, 0.1, 50), 7);
    eq("1 M acid 10 mL + 0.1 M base 100 mL is exactly 7", p(1, 10, 0.1, 100), 7);
    eq("0.3 M acid 20 mL + 0.2 M base 30 mL is exactly 7", p(0.3, 20, 0.2, 30), 7);
    eq("nothing at all is 7", p(0.1, 0, 0.1, 0), 7);
    // hand computed with a calculator
    near("50 mL acid + 25 mL base", p(0.1, 50, 0.1, 25), 1.47712, 1e-4); // 2.5 mmol / 75 mL = 0.03333 M
    near("50 mL acid + 60 mL base", p(0.1, 50, 0.1, 60), 11.95861, 1e-4); // 1 mmol / 110 mL = 0.009091 M OH-
    near("10 mL 1 M acid + 10 mL 0.1 M base", p(1, 10, 0.1, 10), 0.34679, 1e-4); // 9 mmol / 20 mL = 0.45 M
    near("50 mL acid + 42 mL base", p(0.1, 50, 0.1, 42), 2.0607, 1e-4); // 0.8 mmol / 92 mL = 0.008696 M
    near("10 mL acid + 90 mL base", p(0.1, 10, 0.1, 90), 12.90309, 1e-4);
    // acid side is always below 7, base side above
    for (let va = 0; va <= MAX_ML; va += 5)
        for (let vb = 0; vb <= MAX_ML; vb += 5) {
            if (va + vb === 0) continue;
            const pH = p(0.1, va, 0.1, vb);
            const want = va > vb ? "below" : va < vb ? "above" : "seven";
            const got = pH < 7 ? "below" : pH > 7 ? "above" : "seven";
            if (want !== got) fail(`pH side at ${va} and ${vb}`, `pH ${pH}`);
        }
    // indicator colour goes red to green to purple
    eq("pH 0 is red", indicatorColor(0), "#dc2626");
    eq("pH 7 is green", indicatorColor(7), "#22c55e");
    eq("pH 14 is purple", indicatorColor(14), "#6b21a8");
    eq("colours are valid hex", /^#[0-9a-f]{6}$/.test(indicatorColor(5.5)), true);
}

// ---------- molecules ----------
{
    const ok = (a: string[], b: Bond[]) => moleculeOk(a, b);
    eq("H2O ok", ok(["O", "H", "H"], [[0, 1, 1], [0, 2, 1]]), true);
    eq("CO2 ok", ok(["O", "C", "O"], [[0, 1, 2], [1, 2, 2]]), true);
    eq("N2 ok", ok(["N", "N"], [[0, 1, 3]]), true);
    eq("CH4 ok", ok(["C", "H", "H", "H", "H"], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]]), true);
    eq("H2O: single bonds to C-less", ok(["O", "H", "H"], [[0, 1, 1]]), false);
    eq("CO2 with single bonds is wrong", ok(["O", "C", "O"], [[0, 1, 1], [1, 2, 1]]), false);
    eq("CO2 with one double is wrong", ok(["O", "C", "O"], [[0, 1, 2], [1, 2, 1]]), false);
    eq("N2 with a double bond is wrong", ok(["N", "N"], [[0, 1, 2]]), false);
    eq("H2 with a double bond is wrong", ok(["H", "H"], [[0, 1, 2]]), false);
    eq("water with an O-O bond is wrong", ok(["O", "H", "H"], [[0, 1, 1], [1, 2, 1]]), false);
    eq("H-H and O alone is not one molecule", ok(["O", "H", "H"], [[1, 2, 1]]), false);
    eq("two H2 are not one molecule", ok(["H", "H", "H", "H"], [[0, 1, 1], [2, 3, 1]]), false);
    eq("bond to itself", ok(["H", "H"], [[0, 0, 1], [0, 1, 1]]), false);
    eq("bond outside", ok(["H", "H"], [[0, 5, 1]]), false);
    eq("order zero", ok(["H", "H"], [[0, 1, 0]]), false);
    eq("order four", ok(["N", "N"], [[0, 1, 4]]), false);
    eq("duplicate pair", ok(["N", "N"], [[0, 1, 1], [0, 1, 2]]), false);
    eq("no atoms", ok([], []), false);
    eq("unknown atom", ok(["Na", "Cl"], [[0, 1, 1]]), false);
    // setBond keeps one bond per pair
    eq("setBond makes the pair once", setBond(setBond([], 2, 1, 1), 1, 2, 2), [[1, 2, 2]]);
    eq("setBond to zero removes it", setBond([[1, 2, 2]], 2, 1, 0), []);
    eq("formula order", moleculeFormula(["O", "H", "H"]), "H2O");
    eq("formula C2H4", moleculeFormula(["H", "C", "H", "C", "H", "H"]), "C2H4");
    eq("formula CO2", moleculeFormula(["O", "C", "O"]), "CO2");
}

// ---------- moles and reactions ----------
{
    // 4 g H2 + 16 g O2: O2 runs out. 16 / 31.998 = 0.50003 mol O2 -> 1.00006 mol H2O = 18.017 g
    const w = { reactants: ["H2", "O2"], products: ["H2O"] };
    const r = react(w, [4, 16]);
    eq("O2 limits", r.limiting, 1);
    near("water made", r.productGrams[0], 18.017, 0.01);
    near("no oxygen left", r.leftover[1], 0, 1e-9);
    near("hydrogen left", r.leftover[0], 4 - 2.016, 0.01); // 1 mol of H2 used
    // the textbook case 4 g H2 + 32 g O2 (rounded masses 1 and 16) makes 36 g: with exact weights, hydrogen is a hair short
    const r2 = react(w, [4, 32]);
    near("4 g H2 + 32 g O2 makes about 36 g", r2.productGrams[0], 35.74, 0.05);
    eq("H2 limits slightly with exact weights", r2.limiting, 0);
    // N2 + 3 H2 -> 2 NH3 with 28 g N2 and 3 g H2: 3 / 2.016 / 3 * 2 = 0.99206 mol NH3 = 16.896 g
    const n = react({ reactants: ["N2", "H2"], products: ["NH3"] }, [28, 3]);
    eq("H2 limits ammonia", n.limiting, 1);
    near("ammonia made", n.productGrams[0], 16.896, 0.01);
    near("nitrogen left over", n.leftover[0], 28 - (3 / 2.016 / 3) * 28.014, 0.01);
    // mass is conserved: reactants used = products made
    const used = w.reactants.reduce((s, f, i) => s + ([4, 16][i] - r.leftover[i]), 0);
    near("mass is conserved", used, r.productGrams[0], 0.01);
    // mass conservation in a bigger reaction
    const big = react({ reactants: ["Al2(SO4)3", "Ca(OH)2"], products: ["Al(OH)3", "CaSO4"] }, [100, 100]);
    near("mass is conserved (sulfate)", 200 - big.leftover[0] - big.leftover[1], big.productGrams[0] + big.productGrams[1], 1e-6);
    // 16 g CH4 needs about 63.8 g O2
    const c = { reactants: ["CH4", "O2"], products: ["CO2", "H2O"] };
    near("O2 for 16 g CH4", gramsOf(c, 0, 16, 1), (16 / 16.043) * 2 * 31.998, 1e-9);
    near("O2 for 16 g CH4 (hand value)", gramsOf(c, 0, 16, 1), 63.82, 0.02);
    near("CO2 from 16 g CH4", gramsOf(c, 0, 16, 2), 43.89, 0.02);
}

// ---------- levels ----------
const ids = new Set<string>();
const kinds = new Set<string>();
let wrongRejected = 0;
const reject = (name: string, level: Level, state: State) => {
    wrongRejected++;
    if (solved(level, state)) fail(name, "a wrong answer was accepted");
};
const byId = (id: string) => LEVELS.find((l) => l.id === id)!;

for (const level of LEVELS) {
    const where = level.id;
    kinds.add(level.kind);
    if (ids.has(level.id)) fail(where, "duplicate id");
    ids.add(level.id);
    if (!level.title || level.story.length < 20 || !level.goal || !level.tip) fail(where, "missing text");
    if (level.world < 0 || level.world >= WORLDS.length) fail(where, "bad world");
    if (/—/.test(level.story + level.goal + level.tip)) fail(where, "em-dash in text");
    const start = startState(level);
    const sol = solutionState(level);
    if (solved(level, start)) fail(where, "solved at the start");
    if (!solved(level, sol)) fail(where, "its own solution is not accepted");
    if (solved(level, { kind: "table", picked: [] }) && level.kind !== "table") fail(where, "a state of another kind was accepted");

    if (level.kind === "atom") {
        const s = level.solution;
        if (!solved(level, { kind: "atom", ...s })) fail(where, "solution rejected");
        // wrong: one more or one less of each particle
        for (const key of ["p", "n", "e"] as const) {
            for (const d of [-1, 1]) {
                const t = { ...s, [key]: s[key] + d };
                if (t[key] < 0) continue;
                // some of these are allowed when the goal does not mention that particle (neutrons for ions, for example)
                const needs = key === "p" || key === "e" || level.want.mass !== undefined;
                if (needs) reject(`${where} ${key}${d}`, level, { kind: "atom", ...t });
            }
        }
    }
    if (level.kind === "table") {
        const t = level.target;
        reject(`${where} empty`, level, { kind: "table", picked: [] });
        reject(`${where} one missing`, level, { kind: "table", picked: t.slice(1) });
        reject(`${where} one extra`, level, { kind: "table", picked: [...t, t.includes(1) ? 2 : 1] });
        reject(`${where} all`, level, { kind: "table", picked: TABLE_ELEMENTS.map((e) => e.z) });
        // order and duplicates do not matter
        if (!solved(level, { kind: "table", picked: [...t].reverse() })) fail(where, "order matters");
        // a picked element outside the table is not accepted
        reject(`${where} outside`, level, { kind: "table", picked: [...t.slice(1), 99] });
    }
    if (level.kind === "molecule") {
        const atoms = level.atoms;
        if (level.pos.length !== atoms.length) fail(where, "one position per atom");
        // positions apart enough to tap
        for (let i = 0; i < atoms.length; i++)
            for (let j = i + 1; j < atoms.length; j++) if (Math.hypot(level.pos[i][0] - level.pos[j][0], level.pos[i][1] - level.pos[j][1]) < 120) fail(where, "atoms too close");
        if (level.pos.some(([x, y]) => x < 50 || x > 550 || y < 50 || y > 310)) fail(where, "atom outside the canvas");
        // bonds with lower orders, or one bond missing, are rejected
        for (let k = 0; k < level.solution.length; k++) {
            reject(`${where} drop bond ${k}`, level, { kind: "molecule", bonds: level.solution.filter((_, x) => x !== k) });
            if (level.solution[k][2] > 1) reject(`${where} lower bond ${k}`, level, { kind: "molecule", bonds: level.solution.map((b, x) => (x === k ? ([b[0], b[1], b[2] - 1] as Bond) : b)) });
            if (level.solution[k][2] < 3) reject(`${where} raise bond ${k}`, level, { kind: "molecule", bonds: level.solution.map((b, x) => (x === k ? ([b[0], b[1], b[2] + 1] as Bond) : b)) });
        }
        // exhaustive search: every valid arrangement has the same kinds of bonds as the intended one
        const sig = (bonds: Bond[]) => bonds.map(([i, j, o]) => `${[atoms[i], atoms[j]].sort().join("")}${o}`).sort().join(",");
        const want = sig(level.solution);
        const pairs: [number, number][] = [];
        for (let i = 0; i < atoms.length; i++) for (let j = i + 1; j < atoms.length; j++) pairs.push([i, j]);
        const sigs = new Set<string>();
        const walk = (k: number, bonds: Bond[]) => {
            if (k === pairs.length) {
                if (moleculeOk(atoms, bonds)) sigs.add(sig(bonds));
                return;
            }
            for (let o = 0; o <= 3; o++) walk(k + 1, o ? [...bonds, [pairs[k][0], pairs[k][1], o]] : bonds);
        };
        if (pairs.length <= 10) {
            walk(0, []);
            eq(`${where} the only structure`, [...sigs], [want]);
        }
    }
    if (level.kind === "ionic") {
        const n = level.nonmetals.length;
        reject(`${where} nothing moved`, level, { kind: "ionic", got: Array(n).fill(0) });
        reject(`${where} too many`, level, { kind: "ionic", got: Array(n).fill(2) });
        reject(`${where} lopsided`, level, { kind: "ionic", got: level.nonmetals.map((_, i) => (i === 0 ? 2 : 0)) });
        reject(`${where} wrong length`, level, { kind: "ionic", got: Array(n + 1).fill(1) });
    }
    if (level.kind === "balance") {
        const sol = solveBalance(level);
        eq(`${where} solver matches the stored answer`, sol, level.solution);
        eq(`${where} stored answer is balanced`, isSimplestBalance(level, level.solution), true);
        const n = level.solution.length;
        reject(`${where} all ones`, level, { kind: "balance", coeffs: Array(n).fill(1) });
        reject(`${where} doubled`, level, { kind: "balance", coeffs: level.solution.map((c) => c * 2) });
        reject(`${where} zero`, level, { kind: "balance", coeffs: level.solution.map((c, i) => (i === 0 ? 0 : c)) });
        for (let i = 0; i < n; i++) reject(`${where} coefficient ${i} plus one`, level, { kind: "balance", coeffs: level.solution.map((c, k) => (k === i ? c + 1 : c)) });
    }
    if (level.kind === "acid") {
        // the answer window can be hit from a range of volumes, and the start is outside it
        let ways = 0;
        for (let va = 0; va <= MAX_ML; va++) for (let vb = 0; vb <= MAX_ML; vb++) if (solved(level, { kind: "acid", va, vb })) ways++;
        if (ways < 3) fail(where, `only ${ways} slider settings work`);
        if (level.start.va + level.start.vb === 0) fail(where, "starts empty");
        reject(`${where} nothing`, level, { kind: "acid", va: 0, vb: 0 });
        reject(`${where} acid only`, level, { kind: "acid", va: 50, vb: 0 });
        reject(`${where} base only`, level, { kind: "acid", va: 0, vb: 50 });
        // exactly neutral levels need exactly equal moles
        if (level.lo === 7 && level.hi === 7) {
            reject(`${where} one mL off`, level, { kind: "acid", va: level.solution.va, vb: level.solution.vb - 1 });
            reject(`${where} one mL too many`, level, { kind: "acid", va: level.solution.va, vb: level.solution.vb + 1 });
        }
    }
    if (level.kind === "kitchen") {
        const g = (o: Record<string, number>) => ({ kind: "kitchen" as const, guess: { ...Object.fromEntries(level.items.map((i) => [i.id, i.pH])), ...o } });
        reject(`${where} lemon at 7`, level, g({ lemon: 7 }));
        reject(`${where} soap at 3`, level, g({ soap: 3 }));
        reject(`${where} lemon and soap swapped`, level, g({ lemon: 10, soap: 2 }));
        reject(`${where} all at 7`, level, { kind: "kitchen", guess: Object.fromEntries(level.items.map((i) => [i.id, 7])) });
        reject(`${where} missing item`, level, { kind: "kitchen", guess: { lemon: 2 } });
        // small errors are fine
        if (!solved(level, g({ lemon: 2.9, soap: 9.1 }))) fail(where, "close guesses should pass");
        // known values: acids below 7, water 7, bases above
        for (const i of level.items) {
            const wantSide = i.id === "water" ? 7 : ["lemon", "vinegar"].includes(i.id) ? -1 : 1;
            if (wantSide === 7 ? i.pH !== 7 : wantSide === -1 ? i.pH >= 4 : i.pH <= 7) fail(where, `${i.id} has an implausible pH`);
        }
    }
    if (level.kind === "weigh" || level.kind === "need" || level.kind === "limit") {
        const t = targetGrams(level);
        const mk = (g: number): State => (level.kind === "limit" ? { kind: "limit", limiting: limitingReagent(level), grams: g } : { kind: level.kind, grams: g });
        if (!solved(level, mk(t * 1.01))) fail(where, "1% off should pass");
        reject(`${where} 10% high`, level, mk(t * 1.1));
        reject(`${where} 10% low`, level, mk(t * 0.9));
        reject(`${where} double`, level, mk(t * 2));
        reject(`${where} half`, level, mk(t / 2));
        reject(`${where} zero`, level, mk(0));
        if (level.kind === "limit") {
            const other = level.reactants.map((_, i) => i).find((i) => i !== limitingReagent(level))!;
            reject(`${where} wrong reagent`, level, { kind: "limit", limiting: other, grams: t });
            reject(`${where} no reagent chosen`, level, { kind: "limit", limiting: -1, grams: t });
        }
        // the slider can reach the answer
        if (t > 200) fail(where, "answer is past the slider");
    }
}

// the numbers in particular levels, from the textbook
near("2 mol water weighs", targetGrams(byId("mole-water")), 36.03, 0.01);
near("0.1 mol glucose weighs", targetGrams(byId("mole-glucose")), 18.0156, 0.01);
near("O2 for 16 g CH4", targetGrams(byId("mole-oxygen-need")), 63.82, 0.02);
near("water from the reactor", targetGrams(byId("mole-limit-water")), 18.017, 0.01);
near("ammonia from the reactor", targetGrams(byId("mole-limit-ammonia")), 16.896, 0.01);
eq("limiting in water level", limitingReagent(byId("mole-limit-water") as Level & { kind: "limit" }), 1);
eq("limiting in ammonia level", limitingReagent(byId("mole-limit-ammonia") as Level & { kind: "limit" }), 1);

// particular atom wrong answers
{
    const l = byId("atom-sodium-ion");
    reject("Na with no change", l, { kind: "atom", p: 11, n: 12, e: 11 });
    reject("Na2+", l, { kind: "atom", p: 11, n: 12, e: 9 });
    reject("Na-", l, { kind: "atom", p: 11, n: 12, e: 12 });
    reject("Mg+ is not Na+", l, { kind: "atom", p: 12, n: 12, e: 11 });
    if (!solved(l, { kind: "atom", p: 11, n: 10, e: 10 })) fail("Na+ with other neutrons", "the neutron count does not matter for the ion");
    const c12 = byId("atom-carbon12");
    reject("carbon-13", c12, { kind: "atom", p: 6, n: 7, e: 6 });
    reject("carbon-12 ion", c12, { kind: "atom", p: 6, n: 6, e: 5 });
    reject("nitrogen-12", c12, { kind: "atom", p: 7, n: 5, e: 7 });
    const h = byId("atom-deuterium");
    reject("hydrogen-1", h, { kind: "atom", p: 1, n: 0, e: 1 });
    reject("hydrogen-3", h, { kind: "atom", p: 1, n: 2, e: 1 });
    reject("helium-2", h, { kind: "atom", p: 2, n: 0, e: 2 });
    reject("H+ with mass 2", h, { kind: "atom", p: 1, n: 1, e: 0 });
    const cl = byId("atom-chloride");
    reject("Cl- with the wrong element", cl, { kind: "atom", p: 18, n: 18, e: 19 });
    reject("neutral Cl", cl, { kind: "atom", p: 17, n: 18, e: 17 });
    reject("Cl2-", cl, { kind: "atom", p: 17, n: 18, e: 19 });
    const o = byId("atom-oxide");
    reject("O-", o, { kind: "atom", p: 8, n: 8, e: 9 });
    const ne = byId("atom-neon-full");
    reject("neon missing electrons", ne, { kind: "atom", p: 10, n: 10, e: 8 });
    reject("neon with a spare electron", ne, { kind: "atom", p: 10, n: 10, e: 11 });
    reject("a full shell of the wrong element", ne, { kind: "atom", p: 11, n: 12, e: 10 });
}

// the ionic levels with exact wrong answers
{
    const mg = byId("ion-mgcl2");
    reject("MgCl2 one chlorine takes both", mg, { kind: "ionic", got: [2, 0] });
    reject("MgCl2 one chloride only", mg, { kind: "ionic", got: [1, 0] });
    reject("MgCl2 chlorine takes two each", mg, { kind: "ionic", got: [2, 2] });
    const na = byId("ion-nacl");
    reject("NaCl chlorine takes 2", na, { kind: "ionic", got: [2] });
    reject("NaCl nothing", na, { kind: "ionic", got: [0] });
    reject("NaCl extra entry", na, { kind: "ionic", got: [1, 1] });
}

const worldCount = new Set(LEVELS.map((l) => l.world)).size;
if (worldCount !== WORLDS.length) fail("worlds", `${worldCount} worlds have levels, expected ${WORLDS.length}`);
for (let w = 0; w < WORLDS.length; w++) if (LEVELS.filter((l) => l.world === w).length < 4) fail(`world ${w}`, "fewer than 4 levels");
if (kinds.size < 9) fail("kinds", `only ${kinds.size} level kinds`);
if (LEVELS.length < 30) fail("levels", `only ${LEVELS.length} levels`);

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable and none is solved at the start, ${wrongRejected} wrong answers are rejected, ${checks} engine checks match textbook values (molar masses, pH, shells, valence, balanced equations)`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
