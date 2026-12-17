// Seeded data for the lessons. Seed 1 is what the player sees. Seeds 2 and 3 are the hidden data a formula must also handle.

import type { NumFmt } from "./format";
import { addr } from "./refs";

export function rng(seed: number) {
    let a = (seed * 2654435761) >>> 0;
    const next = () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
    const pick = <T>(xs: readonly T[]): T => xs[int(0, xs.length - 1)];
    const shuffle = <T>(xs: readonly T[]): T[] => {
        const o = [...xs];
        for (let i = o.length - 1; i > 0; i--) {
            const j = int(0, i);
            [o[i], o[j]] = [o[j], o[i]];
        }
        return o;
    };
    return { next, int, pick, shuffle };
}

export const VISIBLE = 1;
export const HIDDEN = [2, 3];

export type Cells = Record<string, string>;

/** Puts values down a column starting at row `row` (1-based) */
export function col(letter: string, row: number, vals: readonly (string | number)[]): Cells {
    const out: Cells = {};
    vals.forEach((v, i) => (out[`${letter}${row + i}`] = String(v)));
    return out;
}

/** Puts a header row starting at column letter index 0 */
export function head(row: number, names: readonly string[], startCol = 0): Cells {
    const out: Cells = {};
    names.forEach((n, i) => (out[addr(startCol + i, row - 1)] = n));
    return out;
}

export const merge = (...xs: Cells[]): Cells => Object.assign({}, ...xs);

export const NAMES = ["Ana", "Ben", "Chen", "Dina", "Eli", "Farah", "Gus", "Hana", "Ivan", "Jo"];
export const ITEMS = ["Pens", "Books", "Mugs", "Lamps", "Bags", "Cups", "Maps", "Hats"];
export const REGIONS = ["North", "South", "East", "West"];

export const pct = (dp = 0): NumFmt => ({ kind: "percent", dp });

/** The sales table used in several lessons: Region, Product, Units, Sales in A1:D17 */
export type SaleRow = { region: string; product: string; units: number; sales: number };
export const UNIT_PRICE: Record<string, number> = { Pen: 3, Book: 12, Lamp: 25 };

export function salesRows(seed: number): SaleRow[] {
    const r = rng(seed * 31 + 7);
    const prods = ["Pen", "Book", "Lamp"];
    return Array.from({ length: 16 }, (_, i) => {
        // the player's data is tidy (every region in turn). The hidden data mixes the rows, so counts and totals differ.
        const product = seed === VISIBLE ? prods[(i + Math.floor(i / 4)) % 3] : r.pick(prods);
        const units = r.int(2, 20);
        const region = seed === VISIBLE ? REGIONS[i % 4] : i < 8 ? REGIONS[(i + seed) % 4] : r.pick(REGIONS);
        return { region, product, units, sales: units * UNIT_PRICE[product] };
    });
}

export function salesCells(rows: SaleRow[]): Cells {
    return merge(
        head(1, ["Region", "Product", "Units", "Sales"]),
        col("A", 2, rows.map((x) => x.region)),
        col("B", 2, rows.map((x) => x.product)),
        col("C", 2, rows.map((x) => x.units)),
        col("D", 2, rows.map((x) => x.sales)),
    );
}
