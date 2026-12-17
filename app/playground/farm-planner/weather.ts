// A tiny weather model: rain comes in spells. Each hour it rains with chance `stay` if it rained the hour before,
// otherwise with chance `start`. The same seed always gives the same week.

export function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function weather(seed: number, slots: number, start = 0.15, stay = 0.6): boolean[] {
    const rnd = mulberry32(seed);
    const out: boolean[] = [];
    let wet = false;
    for (let i = 0; i < slots; i++) {
        wet = rnd() < (wet ? stay : start);
        out.push(wet);
    }
    return out;
}

/** Share of slots with rain, long run: start / (start + 1 - stay). */
export const expectedRainShare = (start = 0.15, stay = 0.6) => start / (start + 1 - stay);
