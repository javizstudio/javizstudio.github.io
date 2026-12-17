import type { SimMission } from "../components/sim";
import type { Game } from "./engine";
import type { InputEvent } from "./runner";

/** null means the mission goal is met. Otherwise a friendly sentence about what is missing. */
export type Verdict = string | null;

type Common = SimMission & {
    hint: string;
};

export type CodeMission = Common & {
    kind: "code";
    starter: string;
    /** [text in the starter, text that solves it]. Applied in order to build the solution. */
    fixes: Array<[string, string]>;
    /** Plausible wrong answers. A string replaces fix 0. [n, text] replaces fix n. Every one must be rejected. */
    wrong: Array<string | [number, string]>;
    run: { frames: number; script?: InputEvent[]; seed?: number };
    /** Record a value after every frame (for things that happen over time) */
    trace?: (g: Game) => unknown;
    check: (g: Game, trace: unknown[]) => Verdict;
};

export type SvgMission = Common & {
    kind: "svg";
    starter: string;
    fixes: Array<[string, string]>;
    wrong: Array<string | [number, string]>;
    check: (svg: string) => Verdict;
    /** The picture is saved and used in the games that follow */
    savesAs?: string;
};

export type ReadBlock = { title: string; text?: string; code?: string; file?: string };

export type ReadMission = Common & {
    kind: "read";
    blocks: ReadBlock[];
    checklist: string[];
};

export type LabMission = CodeMission | SvgMission | ReadMission;
