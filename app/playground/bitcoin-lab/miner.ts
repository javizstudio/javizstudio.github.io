// A browser miner that works in small chunks (with setTimeout) so the page stays responsive.
// A Web Worker would use another CPU core, but chunks keep the build simple and work everywhere.

import { mineChunk, toyBits, toyTarget } from "./chain";
import { HEADER_BASE } from "./scenes";

export type MiningProgress = { tries: number; nonce: number; hash: string; ms: number };

/**
 * Start mining the demo header at `zeroBits` leading zero bits. Calls onProgress after every chunk and onFound once.
 * Returns a function that stops the miner.
 */
export function startMining(zeroBits: number, onProgress: (p: MiningProgress) => void, onFound: (p: MiningProgress) => void, chunk = 1200): () => void {
    const header = { ...HEADER_BASE, bits: toyBits(zeroBits) };
    const target = toyTarget(zeroBits);
    const t0 = performance.now();
    let nonce = 0;
    let tries = 0;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const step = () => {
        if (stopped) return;
        const res = mineChunk(header, target, nonce, chunk);
        tries += res.tries;
        nonce = res.nonce + 1;
        const p = { tries, nonce: res.nonce, hash: res.hash, ms: performance.now() - t0 };
        if (res.found) {
            stopped = true;
            onFound(p);
            return;
        }
        onProgress(p);
        if (nonce > 0xffffffff) {
            stopped = true;
            return;
        }
        timer = setTimeout(step, 0);
    };
    timer = setTimeout(step, 0);
    return () => {
        stopped = true;
        if (timer !== undefined) clearTimeout(timer);
    };
}
