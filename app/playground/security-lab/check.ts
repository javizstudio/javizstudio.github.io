// Checks an answer against a task. Pure functions, no React.

import { bitsChars, bitsWords, formatBits, poolSize } from "./entropy";
import { judgeAlert } from "./network";
import { APPS, isFixed, type Choices } from "./sandbox";
import type { Answer, FixTask, Task, Verdict } from "./types";

export function startAnswer(task: Task): Answer {
    switch (task.kind) {
        case "gen":
            return { ...task.start, sets: [...task.start.sets] };
        case "select":
            return { kind: "select", picked: [] };
        case "assign":
            return { kind: "assign", picks: {} };
        case "order":
            return { kind: "order", order: [...task.start] };
        case "fix":
            return { kind: "fix", picks: task.slots.map((s) => s.start) };
        case "alert":
            return { kind: "alert", threshold: task.start };
    }
}

export function choicesOf(task: FixTask, picks: number[]): Choices {
    return Object.fromEntries(task.slots.map((s, i) => [s.id, s.variants[picks[i] ?? s.start].value]));
}

export function checkTask(task: Task, a: Answer): Verdict {
    if (task.kind !== a.kind) return { ok: false, message: "That answer does not fit this task." };
    switch (task.kind) {
        case "gen": {
            const g = a as Extract<Answer, { kind: "gen" }>;
            if (!task.modes.includes(g.mode)) return { ok: false, message: "This site wants a different kind of password." };
            if (g.mode === "chars" && g.sets.some((s) => !task.sets.includes(s))) return { ok: false, message: "This site does not allow some of those characters." };
            const bits = g.mode === "chars" ? bitsChars(g.length, g.sets) : bitsWords(g.words);
            if (bits < task.minBits) return { ok: false, message: `${formatBits(bits)} is below the goal of ${task.minBits} bits. Try a longer one.` };
            return { ok: true, message: `${formatBits(bits)} (the goal was ${task.minBits}).` };
        }
        case "select": {
            const picked = (a as Extract<Answer, { kind: "select" }>).picked;
            if (task.judge) return task.judge(picked);
            const want = new Set(task.correct ?? []);
            const got = new Set(picked);
            const missed = [...want].filter((x) => !got.has(x)).length;
            const extra = [...got].filter((x) => !want.has(x)).length;
            if (!missed && !extra) return { ok: true, message: "Exactly right.", details: [...want].map((id) => task.why?.[id]).filter((x): x is string => !!x) };
            const bits: string[] = [];
            if (missed) bits.push(`you missed ${missed}`);
            if (extra) bits.push(`${extra} of your picks ${extra === 1 ? "is" : "are"} fine or not a problem`);
            return { ok: false, message: `Not yet: ${bits.join(" and ")}.` };
        }
        case "assign": {
            const picks = (a as Extract<Answer, { kind: "assign" }>).picks;
            const open = task.rows.filter((r) => picks[r.id] === undefined).length;
            if (open) return { ok: false, message: `Answer every row first (${open} left).` };
            const wrong = task.rows.filter((r) => picks[r.id] !== r.correct);
            if (!wrong.length) return { ok: true, message: "All rows are right." };
            return { ok: false, message: `${task.rows.length - wrong.length} of ${task.rows.length} right. Look again at: ${wrong.map((r) => `"${r.text.length > 40 ? `${r.text.slice(0, 38)}…` : r.text}"`).join(", ")}.` };
        }
        case "order": {
            const order = (a as Extract<Answer, { kind: "order" }>).order;
            const right = order.filter((id, i) => id === task.correct[i]).length;
            if (right === task.correct.length && order.length === task.correct.length) return { ok: true, message: "The order is right." };
            return { ok: false, message: `${right} of ${task.correct.length} steps are in the right place.` };
        }
        case "fix": {
            const probes = APPS[task.app](choicesOf(task, (a as Extract<Answer, { kind: "fix" }>).picks));
            const attacks = probes.filter((p) => p.kind === "attack" && p.bad);
            const broken = probes.filter((p) => p.kind === "normal" && p.bad);
            if (isFixed(probes)) return { ok: true, message: "Every attack is stopped and normal use still works." };
            const bits: string[] = [];
            if (attacks.length) bits.push(`${attacks.length} attack${attacks.length === 1 ? "" : "s"} still work${attacks.length === 1 ? "s" : ""}`);
            if (broken.length) bits.push(`${broken.length} normal use${broken.length === 1 ? " is" : "s are"} broken`);
            return { ok: false, message: `Not fixed yet: ${bits.join(" and ")}.` };
        }
        case "alert": {
            const r = judgeAlert((a as Extract<Answer, { kind: "alert" }>).threshold);
            if (r.ok) return { ok: true, message: "The alert fires for the attack and stays quiet the rest of the time." };
            const bits: string[] = [];
            if (r.missed) bits.push(`it misses ${r.missed} attack minute${r.missed === 1 ? "" : "s"}`);
            if (r.falseAlarms) bits.push(`it raises ${r.falseAlarms} false alarm${r.falseAlarms === 1 ? "" : "s"}`);
            return { ok: false, message: `Not yet: ${bits.join(" and ")}.` };
        }
    }
}

export const genBits = (g: Extract<Answer, { kind: "gen" }>) => (g.mode === "chars" ? bitsChars(g.length, g.sets) : bitsWords(g.words));
export const genPool = (g: Extract<Answer, { kind: "gen" }>) => poolSize(g.sets);
