// The few built-in types the engine knows, written in the same small TypeScript the course teaches.
// The engine reads this text with its own parser, so the utility types are real type-level code, not special cases.

export const PRELUDE = `
interface Array<T> {
    length: number;
    push(...items: T[]): number;
    pop(): T | undefined;
    map<U>(fn: (value: T, index: number) => U): U[];
    filter(fn: (value: T, index: number) => unknown): T[];
    forEach(fn: (value: T, index: number) => void): void;
    find(fn: (value: T, index: number) => unknown): T | undefined;
    some(fn: (value: T, index: number) => unknown): boolean;
    every(fn: (value: T, index: number) => unknown): boolean;
    join(separator?: string): string;
    includes(item: T): boolean;
    indexOf(item: T): number;
    slice(start?: number, end?: number): T[];
}
interface ReadonlyArray<T> {
    length: number;
    map<U>(fn: (value: T, index: number) => U): U[];
    filter(fn: (value: T, index: number) => unknown): T[];
    forEach(fn: (value: T, index: number) => void): void;
    find(fn: (value: T, index: number) => unknown): T | undefined;
    some(fn: (value: T, index: number) => unknown): boolean;
    every(fn: (value: T, index: number) => unknown): boolean;
    join(separator?: string): string;
    includes(item: T): boolean;
    indexOf(item: T): number;
    slice(start?: number, end?: number): T[];
}
interface String {
    length: number;
    toUpperCase(): string;
    toLowerCase(): string;
    trim(): string;
    includes(search: string): boolean;
    startsWith(search: string): boolean;
    endsWith(search: string): boolean;
    split(separator: string): string[];
    slice(start?: number, end?: number): string;
    charAt(index: number): string;
    repeat(count: number): string;
}
interface Number {
    toFixed(digits?: number): string;
    toString(): string;
}
interface Boolean {
    toString(): string;
}
interface Error {
    name: string;
    message: string;
}
type Partial<T> = { [K in keyof T]?: T[K] };
type Required<T> = { [K in keyof T]-?: T[K] };
type Readonly<T> = { readonly [K in keyof T]: T[K] };
type Pick<T, K extends keyof T> = { [P in K]: T[P] };
type Record<K extends keyof any, T> = { [P in K]: T };
type Exclude<T, U> = T extends U ? never : T;
type Extract<T, U> = T extends U ? T : never;
type Omit<T, K extends keyof any> = Pick<T, Exclude<keyof T, K>>;
type NonNullable<T> = T & {};
type ReturnType<T extends (...args: any) => any> = T extends (...args: any) => infer R ? R : any;
type Parameters<T extends (...args: any) => any> = T extends (...args: infer P) => any ? P : never;
type Awaited<T> = T extends null | undefined ? T : T extends Promise<infer U> ? Awaited<U> : T;
type Expect<T extends true> = T;
declare const Array: { isArray: (value: unknown) => value is any[] };
declare const Object: { keys: (value: object) => string[] };
declare const Error: (message?: string) => Error;
declare const String: (value: unknown) => string;
declare const Number: (value: unknown) => number;
declare const Math: { floor: (x: number) => number; round: (x: number) => number; random: () => number; max: (...values: number[]) => number; min: (...values: number[]) => number };
`;

/** The same two helpers as real TypeScript code. The tests give this text to the real compiler. */
export const HELPERS_TEXT = `type Expect<T extends true> = T;
type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false;
`;
