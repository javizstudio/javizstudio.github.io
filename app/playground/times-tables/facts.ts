// Times-table facts, questions and answer choices. Pure functions, no React.

export const TABLE_ORDER = [1, 10, 2, 5, 11, 3, 4, 9, 6, 8, 7, 12];
export const MAX_FACTOR = 12;

export type QuestionKind = "mul" | "missing" | "div";

export type Question = {
    id: string; // the unordered fact, for example "3x4"
    kind: QuestionKind;
    table: number; // the table this question belongs to
    other: number; // the other factor
    a: number; // first factor as shown
    b: number; // second factor as shown
    product: number;
    answer: number;
    prompt: string;
    story: string;
};

export type Rng = () => number;

export function makeRng(seed: number): Rng {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const pick = <T,>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)];

export function shuffle<T>(rng: Rng, list: readonly T[]): T[] {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

/** 3×4 and 4×3 are the same fact, so they share one id. */
export const factId = (a: number, b: number) => `${Math.min(a, b)}x${Math.max(a, b)}`;

/** The 11 table is learned up to 11 × 9 first. */
export const maxOther = (table: number, elevenTo9 = true) => (table === 11 && elevenTo9 ? 9 : MAX_FACTOR);

export type Pair = { table: number; other: number };

/** Every fact a level may ask, each fact once. */
export function poolFor(tables: readonly number[], elevenTo9 = true): Pair[] {
    const seen = new Set<string>();
    const out: Pair[] = [];
    for (const table of tables) {
        for (let other = 1; other <= maxOther(table, elevenTo9); other++) {
            const id = factId(table, other);
            if (seen.has(id)) continue;
            seen.add(id);
            out.push({ table, other });
        }
    }
    return out;
}

/** All 78 different facts from 1×1 to 12×12. */
export function allFactIds(): string[] {
    const out: string[] = [];
    for (let a = 1; a <= MAX_FACTOR; a++) for (let b = a; b <= MAX_FACTOR; b++) out.push(factId(a, b));
    return out;
}

export function buildQuestion(kind: QuestionKind, pair: Pair, flip: boolean, hole: "a" | "b" = "b"): Question {
    const { table, other } = pair;
    const product = table * other;
    const a = flip ? other : table;
    const b = flip ? table : other;
    const id = factId(table, other);
    if (kind === "mul") {
        return { id, kind, table, other, a, b, product, answer: product, prompt: `${a} × ${b} = ?`, story: `${a} groups of ${b}. How many in all?` };
    }
    if (kind === "missing") {
        const prompt = hole === "b" ? `${a} × ? = ${product}` : `? × ${b} = ${product}`;
        return { id, kind, table, other, a, b, product, answer: hole === "b" ? b : a, prompt, story: "Find the missing number." };
    }
    return {
        id,
        kind,
        table,
        other,
        a,
        b,
        product,
        answer: other,
        prompt: `${product} ÷ ${table} = ?`,
        story: `${product} shared into ${table} equal groups. How many in each group?`,
    };
}

export const checkAnswer = (q: Question, value: number) => Number.isInteger(value) && value === q.answer;

/** Four answer buttons: the right one and three believable wrong ones. */
export function choicesFor(q: Question, rng: Rng, count = 4): number[] {
    const a = q.answer;
    const near: number[] = [a - 1, a + 1, a - 2, a + 2];
    if (q.kind === "mul") near.push(a - q.table, a + q.table, a - q.other, a + q.other, (q.a + 1) * q.b, q.a * (q.b + 1), (q.a - 1) * q.b);
    if (q.kind !== "mul") near.push(a + 3, a - 3, q.table, q.other);
    const wrong = shuffle(
        rng,
        [...new Set(near)].filter((n) => n >= 0 && n !== a),
    );
    for (let n = 0; wrong.length < count - 1; n++) if (n !== a && !wrong.includes(n)) wrong.push(n);
    return shuffle(rng, [a, ...wrong.slice(0, count - 1)]);
}
