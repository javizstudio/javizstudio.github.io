// Money Manager: simulated markets for the investing levels. Made-up, seeded numbers for learning.
// Past performance does not tell you what will happen. Educational only, not financial advice.
import { mulberry32, normal, roundC, type Cents } from "./finance";

export const STOCK_YEARS = 30;
export const STOCK_SEED = 13;

export type StockWorld = { market: number[]; stocks: number[][] };
/** 20 pretend stocks. Each year: the market moves (mean 7%, spread 12%) and each stock adds its own surprise (spread 25%). */
export function stockWorld(seed = STOCK_SEED, n = 20, years = STOCK_YEARS): StockWorld {
    const r = mulberry32(seed);
    const market: number[] = [];
    const stocks: number[][] = Array.from({ length: n }, () => []);
    for (let y = 0; y < years; y++) {
        const mk = 0.07 + 0.12 * normal(r);
        market.push(mk);
        for (let i = 0; i < n; i++) stocks[i].push(Math.max(-0.9, mk + 0.25 * normal(r)));
    }
    return { market, stocks };
}
/** Yearly returns of an equal-weight mix of the first n stocks. */
export function mixReturns(w: StockWorld, n: number): number[] {
    return w.market.map((_, y) => {
        let s = 0;
        for (let i = 0; i < n; i++) s += w.stocks[i][y];
        return s / n;
    });
}
export function valuePath(P: Cents, returns: number[]): Cents[] {
    const out = [P];
    let v = P;
    for (const r of returns) {
        v = roundC(v * (1 + r));
        out.push(v);
    }
    return out;
}
/** Sample standard deviation of the yearly returns. */
export function stdev(xs: number[]): number {
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    return Math.sqrt(xs.reduce((a, b) => a + (b - m) * (b - m), 0) / (xs.length - 1));
}

/** Monthly index fund returns for the "do not panic" scenario: a 35% fall over three months, then a slow recovery. */
export const CRASH_MARKET: number[] = [0, 0, -0.15, -0.15, -0.1, ...Array.from({ length: 19 }, () => 0.025)];
