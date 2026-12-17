// The Type Quest cheat sheet. Every snippet is run through the engine and the real compiler by the tests, so none of them has an error.
export type Sheet = { title: string; icon: string; text: string; code: string };

const L = (...lines: string[]) => lines.join("\n") + "\n";

export const CHEAT_SHEET: Sheet[] = [
    {
        icon: "🧱",
        title: "Primitives and literals",
        text: "string, number and boolean describe kinds of values. A literal type is one exact value. const keeps the exact value, let widens it.",
        code: L("const age: number = 30;", 'const mode: "dark" | "light" = "dark";', 'const fixed = "hi"; // "hi"', 'let loose = "hi"; // string'),
    },
    {
        icon: "🔀",
        title: "Unions and intersections",
        text: "A | B is one of them. A & B is both at once.",
        code: L("type Id = string | number;", "type Named = { name: string };", "type Aged = { age: number };", "type Person = Named & Aged;"),
    },
    {
        icon: "📦",
        title: "Objects, optional and readonly",
        text: "? makes a property optional (T | undefined when you read it). readonly blocks assignment.",
        code: L("type User = {", "    readonly id: number;", "    name: string;", "    email?: string;", "};", 'const u: User = { id: 1, name: "Ada" };'),
    },
    {
        icon: "🧮",
        title: "Arrays and tuples",
        text: "T[] has any length. [A, B] has a fixed length with a type for each place. readonly stops changes.",
        code: L("type Scores = number[];", "type Point = [number, number];", "type Frozen = readonly string[];", "const p: Point = [3, 4];"),
    },
    {
        icon: "⚙",
        title: "Functions",
        text: "Types for what goes in and what comes out. ? and = make a parameter optional.",
        code: L("function area(w: number, h: number = 1): number {", "    return w * h;", "}", "type Handler = (name: string, count?: number) => void;"),
    },
    {
        icon: "🔍",
        title: "Narrowing",
        text: 'typeof, in, ===, truthiness and your own type guards (x is T) cut a union down inside an if.',
        code: L(
            "type Cat = { meow: () => void };",
            "type Dog = { bark: () => void };",
            "function isCat(p: Cat | Dog): p is Cat {",
            '    return "meow" in p;',
            "}",
            "function show(x: string | number | undefined) {",
            '    if (typeof x === "string") return x.length;',
            "    if (x) return x.toFixed(1);",
            "    return 0;",
            "}",
        ),
    },
    {
        icon: "🏷",
        title: "Discriminated unions",
        text: "A shared literal property tells the members apart. Checking it narrows the whole object.",
        code: L("type Shape =", '    | { kind: "circle"; radius: number }', '    | { kind: "rect"; w: number; h: number };', "function area(s: Shape): number {", '    return s.kind === "circle" ? s.radius * s.radius * 3 : s.w * s.h;', "}"),
    },
    {
        icon: "🛡",
        title: "any, unknown, never",
        text: "any turns the checker off. unknown must be checked before use. never has no values: use it to prove a switch is complete.",
        code: L(
            "declare const input: unknown;",
            'if (typeof input === "string") {',
            "    input.toUpperCase();",
            "}",
            "function assertNever(x: never): never {",
            '    throw new Error("unexpected");',
            "}",
        ),
    },
    {
        icon: "🧊",
        title: "as const and satisfies",
        text: "as const freezes a value to its exact, readonly type. satisfies checks a value against a type and keeps its own exact type.",
        code: L('const sizes = ["s", "m"] as const; // readonly ["s", "m"]', 'type Palette = Record<"red" | "green", string | number[]>;', 'const colors = { red: [255, 0, 0], green: "#0f0" } satisfies Palette;', "colors.green.toUpperCase();"),
    },
    {
        icon: "🧩",
        title: "Generics and constraints",
        text: "<T> is a type the caller picks. T extends X limits what T can be. TypeScript infers T from the arguments.",
        code: L("function identity<T>(x: T): T {", "    return x;", "}", "function longest<T extends { length: number }>(a: T, b: T): T {", "    return a.length >= b.length ? a : b;", "}", "type Box<T> = { value: T };"),
    },
    {
        icon: "🗝",
        title: "keyof and indexed access",
        text: 'keyof T is the union of the keys of T. T["k"] is the type at a key. K extends keyof T links a key to its object.',
        code: L("type User = { id: number; name: string };", "type Key = keyof User; // \"id\" | \"name\"", 'type Name = User["name"]; // string', "function getProp<T, K extends keyof T>(obj: T, key: K): T[K] {", "    return obj[key];", "}"),
    },
    {
        icon: "🪞",
        title: "Mapped types",
        text: "Loop over the keys of a type to build a new one. Add or remove ? and readonly with + and -.",
        code: L("type Flags<T> = { [K in keyof T]: boolean };", "type Mutable<T> = { -readonly [K in keyof T]: T[K] };", "type Required2<T> = { [K in keyof T]-?: T[K] };"),
    },
    {
        icon: "🔀",
        title: "Conditional types and infer",
        text: "T extends U ? A : B is an if for types. It distributes over unions. infer captures a piece of the matched type.",
        code: L("type IsString<T> = T extends string ? true : false;", "type ElementOf<T> = T extends (infer U)[] ? U : never;", "type Unwrap<T> = T extends Promise<infer V> ? V : T;"),
    },
    {
        icon: "🧵",
        title: "Template literal types",
        text: "Build string types with backticks. Unions multiply. Uppercase, Lowercase, Capitalize and Uncapitalize change case.",
        code: L("type EventName<T extends string> = `on${Capitalize<T>}`;", "type Route = `/${string}`;", 'type Pair = `${"a" | "b"}-${1 | 2}`;'),
    },
    {
        icon: "🧰",
        title: "Utility types",
        text: "Partial, Required, Readonly, Pick, Omit, Record, Exclude, Extract, NonNullable, ReturnType, Parameters, Awaited.",
        code: L(
            "type User = { id: number; name: string; email?: string };",
            "type Draft = Partial<User>;",
            "type Card = Pick<User, \"id\" | \"name\">;",
            'type NoId = Omit<User, "id">;',
            'type Counts = Record<"a" | "b", number>;',
            'type Rest = Exclude<"a" | "b" | "c", "a">; // "b" | "c"',
            "declare function load(): Promise<number>;",
            "type Loaded = Awaited<ReturnType<typeof load>>; // number",
        ),
    },
    {
        icon: "🧪",
        title: "Testing types",
        text: "Expect<Equal<A, B>> fails to compile when A and B are not the same type. // @ts-expect-error says the next line must be an error.",
        code: L("type Test1 = Expect<Equal<Partial<{ a: 1 }>, { a?: 1 }>>;", "// @ts-expect-error a string is not a number", "const n: number = \"5\";"),
    },
];
