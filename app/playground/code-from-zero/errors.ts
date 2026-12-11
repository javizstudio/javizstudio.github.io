// Friendly errors for beginners. Every error has a plain message and a "what this means" line.

export type ErrorKind =
    | "missing-quote"
    | "curly-quote"
    | "syntax"
    | "unexpected-end"
    | "equals-in-condition"
    | "double-equals"
    | "unknown-name"
    | "out-of-scope"
    | "not-called"
    | "not-a-function"
    | "nothing-has-parts"
    | "const-change"
    | "already-exists"
    | "too-long"
    | "too-deep"
    | "not-in-course"
    | "bad-target"
    | "bad-character"
    | "wrong-use"
    | "too-big";

export class ZeroError extends Error {
    kind: ErrorKind;
    line: number;
    means: string;
    constructor(kind: ErrorKind, line: number, message: string, means: string) {
        super(message);
        this.kind = kind;
        this.line = line;
        this.means = means;
    }
}

/** Edit distance, used for "Did you mean ...?" */
export function distance(a: string, b: string): number {
    const m = a.length;
    const n = b.length;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
        const cur = [i];
        for (let j = 1; j <= n; j++) {
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        prev = cur;
    }
    return prev[n];
}

/** The closest name from a list, if it is close enough to be a typo. */
export function didYouMean(name: string, options: string[]): string | null {
    let best: string | null = null;
    let bestD = Infinity;
    const lower = name.toLowerCase();
    for (const o of options) {
        const d = o.toLowerCase() === lower ? 0.5 : distance(lower, o.toLowerCase());
        if (d < bestD) {
            bestD = d;
            best = o;
        }
    }
    const limit = name.length <= 3 ? 1 : name.length <= 6 ? 2 : 3;
    return best !== null && bestD <= limit && best !== name ? best : null;
}

const UNSUPPORTED: Record<string, string> = {
    class: "classes",
    switch: "switch",
    case: "switch",
    do: "do ... while",
    try: "try and catch",
    catch: "try and catch",
    finally: "try and catch",
    throw: "throw",
    new: "new",
    this: "this",
    import: "import",
    export: "export",
    async: "async",
    await: "await",
    delete: "delete",
    void: "void",
    yield: "yield",
    with: "with",
    default: "default",
    static: "static",
    super: "super",
    extends: "extends",
};

export function unsupportedWord(w: string): string | null {
    return Object.prototype.hasOwnProperty.call(UNSUPPORTED, w) ? UNSUPPORTED[w] : null;
}

export const NOT_IN_COURSE = (word: string, line: number) =>
    new ZeroError(
        "not-in-course",
        line,
        `"${word}" is a real part of JavaScript, but this course keeps to a small, friendly set of tools and does not use it.`,
        "You do not need it for any mission. Try to say the same thing with if, loops, lists, objects and functions.",
    );
