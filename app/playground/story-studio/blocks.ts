// Story Studio: the block types, what each block looks like and which values it can take.
// Pure data, no React.

export type BlockType =
    | "flag" | "tap" | "recv"
    | "move" | "turn" | "changex" | "changey" | "goto" | "glide" | "point" | "bounce"
    | "say" | "think" | "costume" | "nextcostume" | "size" | "show" | "hide" | "nextbackdrop"
    | "sound"
    | "wait" | "repeat" | "forever" | "iftouch" | "ifkey"
    | "broadcast"
    | "setscore" | "addscore" | "sayscore";

export type Block = { id: string; t: BlockType; a?: number; b?: number; c?: number; s?: string; body?: Block[] };
export type Script = { id: string; hat: Block; body: Block[] };
/** The scripts of every sprite, by sprite id. */
export type Program = { scripts: Record<string, Script[]> };

export type Category = "events" | "motion" | "looks" | "sound" | "control" | "message" | "vars";
export const CATEGORIES: { id: Category; name: string; icon: string; color: string; edge: string }[] = [
    { id: "events", name: "Start", icon: "🚩", color: "#eab308", edge: "#a16207" },
    { id: "motion", name: "Move", icon: "👣", color: "#3b82f6", edge: "#1d4ed8" },
    { id: "looks", name: "Looks", icon: "👀", color: "#a855f7", edge: "#7e22ce" },
    { id: "sound", name: "Sound", icon: "🔊", color: "#ec4899", edge: "#be185d" },
    { id: "control", name: "Control", icon: "⏱", color: "#f97316", edge: "#c2410c" },
    { id: "message", name: "Talk", icon: "📣", color: "#14b8a6", edge: "#0f766e" },
    { id: "vars", name: "Score", icon: "🏆", color: "#ef4444", edge: "#b91c1c" },
];
export const CATEGORY = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<Category, (typeof CATEGORIES)[number]>;

export const TEXTS = ["Hello!", "Hmm...", "Hi!", "I am Cat", "Wow!", "Ouch!", "Got you!", "Run!", "Yay!", "Oops!", "Boo!", "Let's go!", "Once upon a time...", "The end"];
export const MESSAGES = ["go", "your turn", "my turn", "scene 2", "scene 3", "run", "the end"];
export const SOUNDS = ["meow", "beep", "pop", "drum", "magic"] as const;
export const SOUND_ICON: Record<string, string> = { meow: "🐱", beep: "📟", pop: "🫧", drum: "🥁", magic: "✨" };
export const KEYS = ["right", "left", "up", "down", "space"] as const;
export const KEY_ICON: Record<string, string> = { right: "➡️", left: "⬅️", up: "⬆️", down: "⬇️", space: "⏺" };

export type NumField = { key: "a" | "b" | "c"; kind: "num"; label: string; min: number; max: number; step: number; big?: number };
export type ChoiceField = { key: "s"; kind: "text" | "msg" | "sound" | "key" | "target"; label: string };
export type Field = NumField | ChoiceField;

export type Spec = {
    cat: Category;
    icon: string;
    name: string;
    /** Starting values. */
    def: Partial<Pick<Block, "a" | "b" | "c" | "s">>;
    fields: Field[];
    hat?: boolean;
    /** C blocks hold other blocks inside. */
    c?: boolean;
};

const n = (key: "a" | "b" | "c", label: string, min: number, max: number, step: number, big?: number): NumField => ({ key, kind: "num", label, min, max, step, big });
const secs = (key: "a" | "b" | "c", max = 10) => n(key, "seconds", 0.5, max, 0.5, 2);

export const SPECS: Record<BlockType, Spec> = {
    flag: { cat: "events", icon: "🚩", name: "when ▶ clicked", def: {}, fields: [], hat: true },
    tap: { cat: "events", icon: "👆", name: "when I am tapped", def: {}, fields: [], hat: true },
    recv: { cat: "events", icon: "📩", name: "when I get", def: { s: "go" }, fields: [{ key: "s", kind: "msg", label: "message" }], hat: true },
    move: { cat: "motion", icon: "👣", name: "move", def: { a: 10 }, fields: [n("a", "steps", -100, 100, 10, 50)] },
    turn: { cat: "motion", icon: "↻", name: "turn", def: { a: 90 }, fields: [n("a", "degrees", -360, 360, 15, 90)] },
    changex: { cat: "motion", icon: "↔️", name: "slide sideways", def: { a: 10 }, fields: [n("a", "right (minus is left)", -200, 200, 10, 50)] },
    changey: { cat: "motion", icon: "↕️", name: "slide up", def: { a: 10 }, fields: [n("a", "up (minus is down)", -200, 200, 10, 50)] },
    goto: { cat: "motion", icon: "📍", name: "go to", def: { a: 0, b: 0 }, fields: [n("a", "x (left to right)", -240, 240, 20, 100), n("b", "y (down to up)", -180, 180, 20, 100)] },
    glide: { cat: "motion", icon: "🛹", name: "glide", def: { a: 1, b: 0, c: 0 }, fields: [secs("a", 5), n("b", "x (left to right)", -240, 240, 20, 100), n("c", "y (down to up)", -180, 180, 20, 100)] },
    point: { cat: "motion", icon: "🧭", name: "point at", def: { s: "" }, fields: [{ key: "s", kind: "target", label: "who" }] },
    bounce: { cat: "motion", icon: "🏓", name: "bounce on edge", def: {}, fields: [] },
    say: { cat: "looks", icon: "💬", name: "say", def: { s: "Hello!", a: 2 }, fields: [{ key: "s", kind: "text", label: "words" }, secs("a")] },
    think: { cat: "looks", icon: "💭", name: "think", def: { s: "Hmm...", a: 2 }, fields: [{ key: "s", kind: "text", label: "words" }, secs("a")] },
    costume: { cat: "looks", icon: "👗", name: "costume", def: { a: 2 }, fields: [n("a", "costume number", 1, 3, 1)] },
    nextcostume: { cat: "looks", icon: "🔄", name: "next costume", def: {}, fields: [] },
    size: { cat: "looks", icon: "🔍", name: "grow by", def: { a: 10 }, fields: [n("a", "size (minus shrinks)", -50, 50, 10)] },
    show: { cat: "looks", icon: "👁", name: "show", def: {}, fields: [] },
    hide: { cat: "looks", icon: "🙈", name: "hide", def: {}, fields: [] },
    nextbackdrop: { cat: "looks", icon: "🖼", name: "next backdrop", def: {}, fields: [] },
    sound: { cat: "sound", icon: "🔊", name: "play", def: { s: "meow" }, fields: [{ key: "s", kind: "sound", label: "sound" }] },
    wait: { cat: "control", icon: "⏳", name: "wait", def: { a: 1 }, fields: [secs("a")] },
    repeat: { cat: "control", icon: "🔁", name: "repeat", def: { a: 10 }, fields: [n("a", "times", 1, 50, 1, 5)], c: true },
    forever: { cat: "control", icon: "♾️", name: "forever", def: {}, fields: [], c: true },
    iftouch: { cat: "control", icon: "🤝", name: "if touching", def: { s: "" }, fields: [{ key: "s", kind: "target", label: "who" }], c: true },
    ifkey: { cat: "control", icon: "⌨️", name: "if key", def: { s: "right" }, fields: [{ key: "s", kind: "key", label: "key" }], c: true },
    broadcast: { cat: "message", icon: "📣", name: "tell", def: { s: "go" }, fields: [{ key: "s", kind: "msg", label: "message" }] },
    setscore: { cat: "vars", icon: "0️⃣", name: "set score to", def: { a: 0 }, fields: [n("a", "score", 0, 99, 1, 10)] },
    addscore: { cat: "vars", icon: "➕", name: "add to score", def: { a: 1 }, fields: [n("a", "points", -10, 10, 1)] },
    sayscore: { cat: "vars", icon: "🏆", name: "say score", def: { a: 1 }, fields: [secs("a")] },
};

export const ALL_TYPES = Object.keys(SPECS) as BlockType[];
export const HAT_TYPES = ALL_TYPES.filter((t) => SPECS[t].hat);
export const isHat = (t: BlockType) => !!SPECS[t].hat;
export const isC = (t: BlockType) => !!SPECS[t].c;

/** A fresh block with its starting values. `others` are the other sprites, used for "point at" and "if touching". */
export function makeBlock(t: BlockType, id: string, others: string[] = []): Block {
    const spec = SPECS[t];
    const b: Block = { id, t, ...spec.def };
    if (spec.fields.some((f) => f.kind === "target")) b.s = others[0] ?? "";
    if (spec.c) b.body = [];
    return b;
}

export function clampNum(f: NumField, v: number): number {
    const x = Math.min(f.max, Math.max(f.min, v));
    // keep to the step grid (0.5, 10, 15...), counted from the minimum so 0.5 steps stay exact
    return Math.round((Math.round((x - f.min) / f.step) * f.step + f.min) * 100) / 100;
}

/** Short words for the block, with its values filled in. */
export function describe(b: Block): string {
    switch (b.t) {
        case "move":
            return `move ${b.a ?? 0}`;
        case "turn":
            return `turn ${(b.a ?? 0) < 0 ? "↺" : "↻"} ${Math.abs(b.a ?? 0)}°`;
        case "changex":
            return `slide ${(b.a ?? 0) < 0 ? "←" : "→"} ${Math.abs(b.a ?? 0)}`;
        case "changey":
            return `slide ${(b.a ?? 0) < 0 ? "↓" : "↑"} ${Math.abs(b.a ?? 0)}`;
        case "goto":
            return `go to ${b.a ?? 0}, ${b.b ?? 0}`;
        case "glide":
            return `glide ${b.a ?? 1}s to ${b.b ?? 0}, ${b.c ?? 0}`;
        case "point":
            return `point at ${b.s || "?"}`;
        case "say":
        case "think":
            return `${b.t} "${b.s ?? ""}" ${b.a ?? 1}s`;
        case "costume":
            return `costume ${b.a ?? 1}`;
        case "size":
            return `${(b.a ?? 0) < 0 ? "shrink" : "grow"} ${Math.abs(b.a ?? 0)}`;
        case "sound":
            return `play ${b.s ?? ""}`;
        case "wait":
            return `wait ${b.a ?? 1}s`;
        case "repeat":
            return `repeat ${b.a ?? 1}`;
        case "iftouch":
            return `if touching ${b.s || "?"}`;
        case "ifkey":
            return `if ${b.s ?? ""} key`;
        case "broadcast":
            return `tell "${b.s ?? ""}"`;
        case "recv":
            return `when I get "${b.s ?? ""}"`;
        case "setscore":
            return `set score ${b.a ?? 0}`;
        case "addscore":
            return `score ${(b.a ?? 0) < 0 ? "−" : "+"}${Math.abs(b.a ?? 0)}`;
        case "sayscore":
            return `say score ${b.a ?? 1}s`;
        default:
            return SPECS[b.t].name;
    }
}

// ---------- small builders (used by the levels and the tests) ----------
let counter = 0;
const nid = () => `d${++counter}`;

/** Build a block: `blk("move", { a: 10 })`. C blocks take their inner blocks as `body`. */
export function blk(t: BlockType, p: Partial<Omit<Block, "id" | "t">> = {}): Block {
    const b = makeBlock(t, nid());
    return { ...b, ...p };
}
/** Build a script from a hat and the blocks under it. */
export function script(hat: Block, ...body: Block[]): Script {
    return { id: nid(), hat, body };
}
export const emptyProgram = (): Program => ({ scripts: {} });
export function program(scripts: Record<string, Script[]>): Program {
    return { scripts };
}
export const cloneProgram = <T extends Program>(p: T): T => JSON.parse(JSON.stringify(p)) as T;
