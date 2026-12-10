// The shapes shared by the missions, the checker and the screens.

import type { SimMission } from "../components/sim";
import type { SetId } from "./entropy";
import type { Email } from "./email";
import type { AppId } from "./sandbox";

export type Verdict = { ok: boolean; message: string; details?: string[] };

// ---------- what the player has built (the "answer") ----------

export type GenAnswer = { kind: "gen"; mode: "chars" | "words"; length: number; sets: SetId[]; words: number };
export type SelectAnswer = { kind: "select"; picked: string[] };
export type AssignAnswer = { kind: "assign"; picks: Record<string, number> };
export type OrderAnswer = { kind: "order"; order: string[] };
export type FixAnswer = { kind: "fix"; picks: number[] };
export type AlertAnswer = { kind: "alert"; threshold: number };
export type Answer = GenAnswer | SelectAnswer | AssignAnswer | OrderAnswer | FixAnswer | AlertAnswer;

// ---------- the tasks ----------

export type GenTask = { kind: "gen"; modes: ("chars" | "words")[]; sets: SetId[]; minBits: number; start: GenAnswer };

export type SelItem = { id: string; label: string; sub?: string };
export type SelGroup = { id: string; title?: string; view: "list" | "url" | "email"; single?: boolean; items: SelItem[]; email?: Email; url?: string };
export type SelectTask = {
    kind: "select";
    prompt: string;
    groups: SelGroup[];
    /** the exact set to pick; or use judge for rules */
    correct?: string[];
    judge?: (picked: string[]) => Verdict;
    /** why each correct item is correct, shown after the mission is solved */
    why?: Record<string, string>;
    /** a small panel of facts the player can look at, shown above the choices */
    facts?: string[];
};

export type AssignRow = { id: string; text: string; at?: string; options: string[]; correct: number };
export type AssignTask = { kind: "assign"; prompt: string; rows: AssignRow[]; diagram?: boolean; facts?: string[] };

export type OrderTask = { kind: "order"; prompt: string; steps: { id: string; text: string }[]; correct: string[]; start: string[] };

export type SlotVariant = { code: string; value: string; why: string };
export type Slot = { id: string; label: string; variants: SlotVariant[]; start: number };
export type FixTask = { kind: "fix"; app: AppId; file: string; code: string[]; slots: Slot[] };

export type AlertTask = { kind: "alert"; start: number };

export type Task = GenTask | SelectTask | AssignTask | OrderTask | FixTask | AlertTask;

export type Mission = SimMission & {
    hint: string;
    task: Task;
    /** the answer that solves it */
    solution: Answer;
    /** plausible wrong answers; each must be turned away */
    wrong: Answer[];
    links?: { href: string; label: string }[];
};
