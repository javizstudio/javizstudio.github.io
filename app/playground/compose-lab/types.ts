import type { SimMission } from "../components/sim";
import type { CiEvent, CiWorld, RunResult } from "./ci";
import type { ComposeHost, Result } from "./engine";
import type { Program } from "./programs";

export type Files = Record<string, string>;
/** null deletes the file */
export type Patch = Record<string, string | null>;

export type FileTab = { name: string; note?: string; locked?: boolean };

export type ComposeRun = { host: ComposeHost; res: Result[] };
export type ComposeScenario = {
    title: string;
    patch?: Patch;
    /** An earlier life of the project: these files and commands run first, then your files take over */
    before?: { files: Files; cmds: string[] };
    cmds: string[];
    expect: (r: ComposeRun) => string | null;
};

export type CiRun = { runs: RunResult[]; world: CiWorld };
export type CiScenario = {
    title: string;
    patch?: Patch;
    events: CiEvent[];
    expect: (r: CiRun, workflow: string) => string | null;
};

type Base = SimMission & {
    hint: string;
    files: FileTab[];
    start: Files;
    /** Files that change in the model answer (full new contents) */
    solution: Files;
    /** Plausible wrong fixes. Each must be rejected. */
    wrong: { why: string; patch: Files }[];
};

export type ComposeMission = Base & {
    part: "compose";
    apps?: Record<string, Program>;
    busyPorts?: number[];
    scenarios: ComposeScenario[];
    quick: string[];
    /** What the program in the image does, for the player */
    appNote?: string;
};

export type CiMission = Base & {
    part: "ci";
    repo: () => CiWorld;
    scenarios: CiScenario[];
    /** Buttons for trying the pipeline by hand */
    play: { label: string; event: CiEvent }[];
};

export type Mission = ComposeMission | CiMission;

export type Report = { passed: boolean; items: { title: string; ok: boolean; message: string }[] };
