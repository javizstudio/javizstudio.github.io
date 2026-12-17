// Chemistry Lab engine: pure functions, no React. Formula parser, molar mass, equation balancing,
// pH of strong acid and base mixtures, electron shells, valence rules and limiting reagents.
import { bySymbol, byZ } from "./elements";

export type Counts = Record<string, number>;

// ---------- formulas ----------

const isDigit = (c: string | undefined) => c !== undefined && c >= "0" && c <= "9";
const isUpper = (c: string | undefined) => c !== undefined && c >= "A" && c <= "Z";
const isLower = (c: string | undefined) => c !== undefined && c >= "a" && c <= "z";

function addInto(out: Counts, add: Counts, times: number) {
    for (const k of Object.keys(add)) out[k] = (out[k] ?? 0) + add[k] * times;
}

function parseGroup(s: string): Counts {
    let i = 0;
    const readNum = (): number => {
        const start = i;
        while (isDigit(s[i])) i++;
        if (start === i) return 1;
        const n = Number(s.slice(start, i));
        if (n < 1) throw new Error(`bad count in ${s}`);
        return n;
    };
    const seq = (depth: number): Counts => {
        const out: Counts = {};
        let any = false;
        while (i < s.length) {
            const ch = s[i];
            if (ch === "(" || ch === "[") {
                i++;
                const inner = seq(depth + 1);
                if (s[i] !== (ch === "(" ? ")" : "]")) throw new Error(`unmatched bracket in ${s}`);
                i++;
                addInto(out, inner, readNum());
                any = true;
            } else if (ch === ")" || ch === "]") {
                if (depth === 0) throw new Error(`unmatched bracket in ${s}`);
                break;
            } else if (isUpper(ch)) {
                let sym = ch;
                i++;
                if (isLower(s[i])) sym += s[i++];
                if (!bySymbol(sym)) throw new Error(`unknown element ${sym}`);
                out[sym] = (out[sym] ?? 0) + readNum();
                any = true;
            } else {
                throw new Error(`unexpected "${ch}" in ${s}`);
            }
        }
        if (!any) throw new Error(`empty group in ${s}`);
        return out;
    };
    const result = seq(0);
    if (i < s.length) throw new Error(`unmatched bracket in ${s}`);
    return result;
}

/** Counts the atoms of each element in a formula. Handles nested brackets and hydrates like CuSO4·5H2O. */
export function parseFormula(input: string): Counts {
    const s = input.replace(/\s+/g, "");
    if (!s) throw new Error("empty formula");
    const total: Counts = {};
    for (const part of s.split(/[·.*]/)) {
        const m = /^(\d*)(.*)$/.exec(part)!;
        const times = m[1] ? Number(m[1]) : 1;
        if (!m[2] || times < 1) throw new Error(`bad part in ${input}`);
        addInto(total, parseGroup(m[2]), times);
    }
    return total;
}

export function molarMass(formula: string): number {
    const c = parseFormula(formula);
    return Object.keys(c).reduce((sum, sym) => sum + c[sym] * bySymbol(sym)!.mass, 0);
}

/** "H2O" as "H₂O" for display */
export function pretty(formula: string): string {
    const sub = "₀₁₂₃₄₅₆₇₈₉";
    return formula.replace(/\d/g, (d, off: number, str: string) => (off > 0 && (isDigit(str[off - 1]) ? true : !/[·.*]/.test(str[off - 1])) ? sub[Number(d)] : d));
}

// ---------- balancing ----------

const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));
const gcdAll = (xs: number[]) => xs.reduce((g, x) => gcd(g, x), 0);

/** Total atoms on one side for the given coefficients */
export function sideCounts(species: string[], coeffs: number[]): Counts {
    const out: Counts = {};
    species.forEach((f, i) => addInto(out, parseFormula(f), coeffs[i] ?? 0));
    return out;
}

export type Equation = { reactants: string[]; products: string[] };

/** Atom counts per element on both sides, and whether they match */
export function balanceReport(eq: Equation, coeffs: number[]): { element: string; left: number; right: number; ok: boolean }[] {
    const left = sideCounts(eq.reactants, coeffs.slice(0, eq.reactants.length));
    const right = sideCounts(eq.products, coeffs.slice(eq.reactants.length));
    const els = [...new Set([...Object.keys(left), ...Object.keys(right)])];
    return els.map((element) => ({ element, left: left[element] ?? 0, right: right[element] ?? 0, ok: (left[element] ?? 0) === (right[element] ?? 0) }));
}

export const isBalanced = (eq: Equation, coeffs: number[]) => coeffs.length === eq.reactants.length + eq.products.length && coeffs.every((c) => Number.isInteger(c) && c >= 1) && balanceReport(eq, coeffs).every((r) => r.ok);

/** Balanced with the smallest whole numbers (no common factor) */
export const isSimplestBalance = (eq: Equation, coeffs: number[]) => isBalanced(eq, coeffs) && gcdAll(coeffs) === 1;

/** Finds the smallest whole-number coefficients, or null if there is no unique positive answer. */
export function solveBalance(eq: Equation): number[] | null {
    const species = [...eq.reactants, ...eq.products];
    const counts = species.map(parseFormula);
    const els = [...new Set(counts.flatMap((c) => Object.keys(c)))];
    const rows = els.map((el) => species.map((_, j) => (counts[j][el] ?? 0) * (j < eq.reactants.length ? 1 : -1)));
    const n = species.length;
    const pivots: number[] = [];
    let r = 0;
    for (let c = 0; c < n && r < rows.length; c++) {
        let p = r;
        while (p < rows.length && rows[p][c] === 0) p++;
        if (p === rows.length) continue;
        [rows[r], rows[p]] = [rows[p], rows[r]];
        for (let k = 0; k < rows.length; k++) {
            if (k === r || rows[k][c] === 0) continue;
            const a = rows[r][c];
            const b = rows[k][c];
            const next = rows[k].map((v, idx) => v * a - rows[r][idx] * b);
            const g = gcdAll(next) || 1;
            rows[k] = next.map((v) => v / g);
        }
        pivots.push(c);
        r++;
    }
    if (n - pivots.length !== 1) return null;
    const free = [...Array(n).keys()].find((c) => !pivots.includes(c))!;
    const scale = pivots.reduce((prod, pc, i) => prod * Math.abs(rows[i][pc]), 1);
    const x = Array<number>(n).fill(0);
    x[free] = scale;
    pivots.forEach((pc, i) => {
        x[pc] = (-rows[i][free] * scale) / rows[i][pc];
    });
    const g = gcdAll(x);
    const out = x.map((v) => v / g);
    const sign = out[free] < 0 ? -1 : 1;
    const fixed = out.map((v) => v * sign);
    if (!fixed.every((v) => Number.isInteger(v) && v > 0)) return null;
    return fixed;
}

// ---------- electrons and atoms ----------

/** Electrons in each shell, filled 2, 8, 8 and then the rest in the 4th shell. Correct for up to 20 electrons. */
export function shells(electrons: number): number[] {
    const caps = [2, 8, 8, Infinity];
    const out: number[] = [];
    let left = Math.max(0, electrons);
    for (const cap of caps) {
        if (left <= 0) break;
        const put = Math.min(cap, left);
        out.push(put);
        left -= put;
    }
    return out;
}

export const SHELL_CAPS = [2, 8, 8, 8];

/** True when the outermost shell is full (2, 10 or 18 electrons) */
export const outerShellFull = (electrons: number) => electrons === 2 || electrons === 10 || electrons === 18;

const NOBLE = [2, 10, 18];
/** Electrons in the outer shell of a neutral atom, counted from the last noble gas below */
export function outerElectrons(z: number): number {
    if (z <= 2) return z;
    const below = NOBLE.filter((n) => n < z).pop() ?? 0;
    return z - below;
}
/** How many electrons an atom needs to reach the next full outer shell */
export const electronsToNoble = (z: number) => (NOBLE.find((n) => n >= z) ?? z) - z;

export type AtomState = { p: number; n: number; e: number };
export const massNumber = (a: AtomState) => a.p + a.n;
export const charge = (a: AtomState) => a.p - a.e;
export const chargeText = (c: number) => (c === 0 ? "0" : c > 0 ? (c === 1 ? "+" : `${c}+`) : c === -1 ? "−" : `${-c}−`);
export const atomName = (a: AtomState) => byZ(a.p)?.name ?? "no element yet";

// ---------- molecules ----------

export const VALENCE: Record<string, number> = { H: 1, C: 4, N: 3, O: 2, Cl: 1, F: 1, Br: 1, S: 2, P: 3, Si: 4 };

/** [atom index, atom index, bond order 1 to 3] with the first index smaller than the second */
export type Bond = [number, number, number];

/** Sets the bond between two atoms (order 0 removes it) */
export function setBond(bonds: Bond[], a: number, b: number, order: number): Bond[] {
    const i = Math.min(a, b);
    const j = Math.max(a, b);
    const rest = bonds.filter((x) => !(x[0] === i && x[1] === j));
    return order > 0 ? [...rest, [i, j, order]] : rest;
}
export const bondOrder = (bonds: Bond[], a: number, b: number) => bonds.find((x) => x[0] === Math.min(a, b) && x[1] === Math.max(a, b))?.[2] ?? 0;

/** How many bonds each atom has now */
export function bondsUsed(atoms: string[], bonds: Bond[]): number[] {
    const used = atoms.map(() => 0);
    for (const [i, j, o] of bonds) {
        if (i in used) used[i] += o;
        if (j in used) used[j] += o;
    }
    return used;
}

/** Every atom has exactly its valence in bonds, bonds are valid, and the molecule is one connected piece */
export function moleculeOk(atoms: string[], bonds: Bond[]): boolean {
    if (atoms.length === 0) return false;
    const seen = new Set<string>();
    for (const [i, j, o] of bonds) {
        if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || j < 0 || i >= atoms.length || j >= atoms.length || i === j) return false;
        if (!Number.isInteger(o) || o < 1 || o > 3) return false;
        const key = `${Math.min(i, j)}-${Math.max(i, j)}`;
        if (seen.has(key)) return false;
        seen.add(key);
    }
    const used = bondsUsed(atoms, bonds);
    if (!atoms.every((a, i) => VALENCE[a] !== undefined && used[i] === VALENCE[a])) return false;
    const reached = new Set([0]);
    for (let again = true; again; ) {
        again = false;
        for (const [i, j] of bonds) {
            if (reached.has(i) !== reached.has(j)) {
                reached.add(i);
                reached.add(j);
                again = true;
            }
        }
    }
    return reached.size === atoms.length;
}

/** Formula in the usual order: C first, H second, then the rest by name */
export function moleculeFormula(atoms: string[]): string {
    const c: Counts = {};
    for (const a of atoms) c[a] = (c[a] ?? 0) + 1;
    const order = Object.keys(c).sort((a, b) => {
        const rank = (s: string) => (s === "C" ? 0 : s === "H" ? 1 : 2);
        return rank(a) - rank(b) || a.localeCompare(b);
    });
    return order.map((s) => s + (c[s] > 1 ? c[s] : "")).join("");
}

// ---------- acids and bases ----------

export type Mix = { pH: number; molesH: number; molesOH: number; litres: number };

/** Mixes va mL of a strong acid (ca mol/L, gives one H+) with vb mL of a strong base (cb mol/L, gives one OH-). */
export function mixPH(ca: number, va: number, cb: number, vb: number): Mix {
    const molesH = (ca * va) / 1000;
    const molesOH = (cb * vb) / 1000;
    const litres = (va + vb) / 1000;
    const diff = molesH - molesOH;
    let pH = 7;
    if (litres > 0 && Math.abs(diff) > 1e-12 * Math.max(molesH, molesOH, 1e-300)) {
        pH = diff > 0 ? -Math.log10(diff / litres) : 14 + Math.log10(-diff / litres);
    }
    return { pH, molesH, molesOH, litres };
}

const INDICATOR: [number, string][] = [
    [0, "#dc2626"],
    [2, "#ef4444"],
    [3, "#f97316"],
    [4, "#fb923c"],
    [5, "#facc15"],
    [6, "#a3e635"],
    [7, "#22c55e"],
    [8, "#14b8a6"],
    [9, "#3b82f6"],
    [10, "#4f46e5"],
    [12, "#7c3aed"],
    [14, "#6b21a8"],
];

/** Universal indicator colour for a pH, blended between the steps */
export function indicatorColor(pH: number): string {
    const x = Math.max(0, Math.min(14, pH));
    let k = 0;
    while (k < INDICATOR.length - 2 && x > INDICATOR[k + 1][0]) k++;
    const [p0, c0] = INDICATOR[k];
    const [p1, c1] = INDICATOR[k + 1];
    const t = (x - p0) / (p1 - p0);
    const ch = (c: string, o: number) => parseInt(c.slice(1 + o * 2, 3 + o * 2), 16);
    const mixc = (o: number) => Math.round(ch(c0, o) + (ch(c1, o) - ch(c0, o)) * t);
    return `#${[0, 1, 2].map((o) => mixc(o).toString(16).padStart(2, "0")).join("")}`;
}

export const pHKind = (pH: number) => (pH < 7 ? "acid" : pH > 7 ? "base" : "neutral");

// ---------- moles and reactions ----------

export const gramsToMoles = (formula: string, grams: number) => grams / molarMass(formula);
export const molesToGrams = (formula: string, moles: number) => moles * molarMass(formula);

export type Reaction = {
    coeffs: number[];
    /** index into the reactants that runs out first */
    limiting: number;
    /** how many times the balanced equation runs */
    extent: number;
    productGrams: number[];
    /** grams left over of each reactant */
    leftover: number[];
};

/** Runs a reaction with the given grams of each reactant. Uses the smallest balanced coefficients. */
export function react(eq: Equation, grams: number[]): Reaction {
    const coeffs = solveBalance(eq);
    if (!coeffs) throw new Error("equation cannot be balanced");
    const moles = eq.reactants.map((f, i) => gramsToMoles(f, grams[i]));
    const runs = moles.map((m, i) => m / coeffs[i]);
    const extent = Math.min(...runs);
    const limiting = runs.indexOf(extent);
    return {
        coeffs,
        limiting,
        extent,
        productGrams: eq.products.map((f, j) => molesToGrams(f, extent * coeffs[eq.reactants.length + j])),
        leftover: eq.reactants.map((f, i) => molesToGrams(f, moles[i] - extent * coeffs[i])),
    };
}

/** Grams of species `want` needed or made when `known` has `grams` (indices count reactants first, then products) */
export function gramsOf(eq: Equation, known: number, grams: number, want: number): number {
    const coeffs = solveBalance(eq);
    if (!coeffs) throw new Error("equation cannot be balanced");
    const species = [...eq.reactants, ...eq.products];
    const extent = gramsToMoles(species[known], grams) / coeffs[known];
    return molesToGrams(species[want], extent * coeffs[want]);
}
