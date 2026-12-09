// Question building for the "name the face" and "find the face" activities, plus quiz helpers.
import { FEELINGS, FEELING_BY_ID, type FeelingId, type Option, type QuizItem } from "./data";

export function hashString(s: string): number {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

export function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function shuffled<T>(items: T[], rnd: () => number): T[] {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

export type FaceRound = { answer: FeelingId; options: FeelingId[] };

/** `rounds` questions. The answer is always among `options`, options are distinct, and the answers do not repeat until all were used. */
export function makeRounds(pool: FeelingId[], rounds: number, seed: string, optionCount = 4): FaceRound[] {
    const rnd = mulberry32(hashString(seed));
    const everyone = FEELINGS.map((f) => f.id);
    const out: FaceRound[] = [];
    let queue: FeelingId[] = [];
    for (let r = 0; r < rounds; r++) {
        if (queue.length === 0) queue = shuffled(pool, rnd);
        let answer = queue.shift() as FeelingId;
        if (out.length > 0 && out[out.length - 1].answer === answer && queue.length > 0) {
            const swap = queue.shift() as FeelingId;
            queue.push(answer);
            answer = swap;
        }
        const others = shuffled(pool.filter((p) => p !== answer), rnd);
        const extras = shuffled(everyone.filter((p) => p !== answer && !others.includes(p)), rnd);
        const options = shuffled([answer, ...[...others, ...extras].slice(0, optionCount - 1)], rnd);
        out.push({ answer, options });
    }
    return out;
}

export function goodOptions(item: QuizItem): Option[] {
    return item.options.filter((o) => o.good);
}

/** The gentle sentence after a face is named. Never harsh. */
export function nameFeedback(chosen: FeelingId, answer: FeelingId): { ok: boolean; text: string } {
    if (chosen === answer) return { ok: true, text: `Yes! This is ${FEELING_BY_ID[answer].word.toLowerCase()}. ${FEELING_BY_ID[answer].clue}` };
    return { ok: false, text: `That face is ${FEELING_BY_ID[answer].word.toLowerCase()}. ${FEELING_BY_ID[answer].clue}` };
}

/** The order choices are shown in: mixed up the same way every time, so the kind choice is not always first. */
export function orderOptions(item: QuizItem): Option[] {
    return shuffled(item.options, mulberry32(hashString(item.id)));
}
