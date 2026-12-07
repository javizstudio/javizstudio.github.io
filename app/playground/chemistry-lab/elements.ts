// Element data for Chemistry Lab: elements 1 to 36 plus a few famous heavier ones.
// Weights are standard atomic weights (conventional values, g/mol). Groups use the IUPAC numbers 1 to 18.

export type Category = "alkali metal" | "alkaline earth metal" | "transition metal" | "post-transition metal" | "metalloid" | "nonmetal" | "halogen" | "noble gas";

export type Element = { z: number; sym: string; name: string; mass: number; group: number; period: number; cat: Category };

const A = "alkali metal";
const E = "alkaline earth metal";
const T = "transition metal";
const P = "post-transition metal";
const M = "metalloid";
const N = "nonmetal";
const H = "halogen";
const G = "noble gas";

// z, symbol, name, weight, group, period, category
const ROWS: [number, string, string, number, number, number, Category][] = [
    [1, "H", "Hydrogen", 1.008, 1, 1, N],
    [2, "He", "Helium", 4.0026, 18, 1, G],
    [3, "Li", "Lithium", 6.94, 1, 2, A],
    [4, "Be", "Beryllium", 9.0122, 2, 2, E],
    [5, "B", "Boron", 10.81, 13, 2, M],
    [6, "C", "Carbon", 12.011, 14, 2, N],
    [7, "N", "Nitrogen", 14.007, 15, 2, N],
    [8, "O", "Oxygen", 15.999, 16, 2, N],
    [9, "F", "Fluorine", 18.998, 17, 2, H],
    [10, "Ne", "Neon", 20.18, 18, 2, G],
    [11, "Na", "Sodium", 22.99, 1, 3, A],
    [12, "Mg", "Magnesium", 24.305, 2, 3, E],
    [13, "Al", "Aluminium", 26.982, 13, 3, P],
    [14, "Si", "Silicon", 28.085, 14, 3, M],
    [15, "P", "Phosphorus", 30.974, 15, 3, N],
    // 32.065 is the long-standing textbook value (IUPAC range 32.059 to 32.076)
    [16, "S", "Sulfur", 32.065, 16, 3, N],
    [17, "Cl", "Chlorine", 35.45, 17, 3, H],
    [18, "Ar", "Argon", 39.948, 18, 3, G],
    [19, "K", "Potassium", 39.098, 1, 4, A],
    [20, "Ca", "Calcium", 40.078, 2, 4, E],
    [21, "Sc", "Scandium", 44.956, 3, 4, T],
    [22, "Ti", "Titanium", 47.867, 4, 4, T],
    [23, "V", "Vanadium", 50.942, 5, 4, T],
    [24, "Cr", "Chromium", 51.996, 6, 4, T],
    [25, "Mn", "Manganese", 54.938, 7, 4, T],
    [26, "Fe", "Iron", 55.845, 8, 4, T],
    [27, "Co", "Cobalt", 58.933, 9, 4, T],
    [28, "Ni", "Nickel", 58.693, 10, 4, T],
    [29, "Cu", "Copper", 63.546, 11, 4, T],
    [30, "Zn", "Zinc", 65.38, 12, 4, T],
    [31, "Ga", "Gallium", 69.723, 13, 4, P],
    [32, "Ge", "Germanium", 72.63, 14, 4, M],
    [33, "As", "Arsenic", 74.922, 15, 4, M],
    [34, "Se", "Selenium", 78.971, 16, 4, N],
    [35, "Br", "Bromine", 79.904, 17, 4, H],
    [36, "Kr", "Krypton", 83.798, 18, 4, G],
    [47, "Ag", "Silver", 107.8682, 11, 5, T],
    [50, "Sn", "Tin", 118.71, 14, 5, P],
    [53, "I", "Iodine", 126.904, 17, 5, H],
    [79, "Au", "Gold", 196.967, 11, 6, T],
    [80, "Hg", "Mercury", 200.592, 12, 6, T],
    [82, "Pb", "Lead", 207.2, 14, 6, P],
];

export const ELEMENTS: Element[] = ROWS.map(([z, sym, name, mass, group, period, cat]) => ({ z, sym, name, mass, group, period, cat }));
/** Elements 1 to 36: the ones shown in the main table */
export const TABLE_ELEMENTS = ELEMENTS.filter((e) => e.z <= 36);
/** Famous heavier elements, shown in the explorer only */
export const FAMOUS_ELEMENTS = ELEMENTS.filter((e) => e.z > 36);

export const bySymbol = (sym: string): Element | undefined => ELEMENTS.find((e) => e.sym === sym);
export const byZ = (z: number): Element | undefined => ELEMENTS.find((e) => e.z === z);

export const CAT_COLOR: Record<Category, string> = {
    "alkali metal": "#fb923c",
    "alkaline earth metal": "#facc15",
    "transition metal": "#60a5fa",
    "post-transition metal": "#94a3b8",
    metalloid: "#2dd4bf",
    nonmetal: "#4ade80",
    halogen: "#f472b6",
    "noble gas": "#c084fc",
};

/** Ball colours for the molecule builder */
export const ATOM_COLOR: Record<string, string> = {
    H: "#e2e8f0",
    C: "#475569",
    N: "#3b82f6",
    O: "#ef4444",
    Cl: "#22c55e",
    Na: "#a855f7",
    Mg: "#16a34a",
};
