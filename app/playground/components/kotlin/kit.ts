// Kotlin Quest: the mission type and small helpers for writing missions.
import type { SimMission } from "../sim";

export type Rule = { re: RegExp; why: string };
export type Case = { main?: string; stdin?: string; out: string };
export type KMission = SimMission & {
    hint: string;
    starter: string;
    solution: string;
    /** "coming from Java" note, shown after the mission is solved (and in the cheat sheet) */
    java?: string;
    /** fn: the player writes declarations, a hidden main runs them. prog: the player writes the whole program. */
    kind: "fn" | "prog";
    cases: Case[];
    /** plausible wrong answers that must be rejected */
    wrong: string[];
    need?: Rule[];
    ban?: Rule[];
    /** show the virtual clock beside the output */
    clock?: boolean;
};

/** Write Kotlin in a template string and use § where Kotlin needs a dollar sign. */
export const k = (s: TemplateStringsArray): string => s.raw[0].replace(/^\n/, "").replace(/§/g, "$");
/** A hidden main for tests */
const indent = (body: string) => body.replace(/^\n/, "").replace(/\s+$/, "").split("\n").map((l) => (l ? "    " + l : l)).join("\n");
export const m = (body: string): string => `fun main() {\n${indent(body)}\n}\n`.replace(/§/g, "$");
/** A hidden main that runs inside runBlocking */
export const mr = (body: string): string => `fun main() = runBlocking {\n${indent(body)}\n}\n`.replace(/§/g, "$");
/** Expected output from lines */
export const out = (...lines: string[]): string => lines.join("\n");
