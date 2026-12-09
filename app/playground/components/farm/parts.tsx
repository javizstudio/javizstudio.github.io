"use client";

import type { PointerEvent } from "react";
import { QUAD_NAME } from "../../farm-planner/goal";
import type { Level } from "../../farm-planner/levels";
import { listSchedule, validate, type Job, type Report, type Rule, type Schedule } from "../../farm-planner/schedule";
import { kindFill } from "./FarmBoard";

export const Stars = ({ n, big }: { n: number; big?: boolean }) => (
    <span aria-label={`${n} of 3 stars`} className={big ? "text-3xl" : ""}>
        {"⭐".repeat(n)}
        <span className="opacity-30">{"⭐".repeat(3 - n)}</span>
    </span>
);

export const Chip = ({ label, value, tone = "plain" }: { label: string; value: string | number; tone?: "plain" | "bad" | "good" | "warn" }) => {
    const tones = { plain: "border-border bg-card", bad: "border-[#dc2626] bg-[#fee2e2] text-[#7f1d1d]", good: "border-[#16a34a] bg-[#dcfce7] text-[#14532d]", warn: "border-[#d97706] bg-[#fef3c7] text-[#78350f]" };
    return (
        <span className={`rounded-full border-2 px-3 py-1 text-sm font-semibold ${tones[tone]}`}>
            {label}: <b>{value}</b>
        </span>
    );
};

/** The rules of one card, in plain words. */
export function rulesOf(level: Level, j: Job): string[] {
    const L = (i: number) => level.labels[i] ?? `slot ${i}`;
    const out = [`Takes ${j.flex ? `${j.flex[0]} to ${j.flex[1]}` : j.dur} hour${j.dur === 1 && !j.flex ? "" : "s"}${j.flex ? " (you choose the box)" : ""}.`];
    if (j.deadline !== undefined) out.push(`Should be finished by ${L(j.deadline)}.${j.decay ? (j.decay >= j.value ? " It spoils if it is late." : ` Each hour late costs ${j.decay} points.`) : ""}`);
    if (j.window) out.push(`Only between ${L(j.window[0])} and ${L(j.window[1])}.`);
    if (j.release !== undefined) out.push(`Cannot start before ${L(j.release)}.`);
    for (const d of j.deps ?? []) out.push(`Needs "${level.jobs.find((x) => x.id === d)?.name ?? d}" to be finished first.`);
    for (const n of j.needs ?? []) out.push(`Needs the ${n}. Only one job can use it at a time.`);
    if (j.outdoor) out.push("Outside job: it cannot be done in the rain.");
    if (level.switchCost) out.push(`Place: ${j.kind}. Changing place costs ${level.switchCost} hour.`);
    if (j.value > 0) out.push(`Worth ${j.value} points.`);
    if (j.weight) out.push(`Weight ${j.weight}.`);
    return out;
}

export function TrayCard({ job, selected, disabled, onDown, onKey }: { job: Job; selected: boolean; disabled: boolean; onDown: (e: PointerEvent) => void; onKey: () => void }) {
    return (
        <button
            type="button"
            disabled={disabled}
            style={{ touchAction: "none", background: kindFill(job.kind) }}
            onPointerDown={onDown}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onKey())}
            className={`flex cursor-grab select-none items-center gap-2 rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold text-[#0f172a] ${selected ? "border-[#2563eb] ring-2 ring-[#2563eb]" : "border-[#334155]"}`}
            aria-pressed={selected}
        >
            <span className="text-xl">{job.icon}</span>
            <span>
                {job.name}
                <span className="block text-xs font-normal text-[#334155]">{job.flex ? `${job.flex[0]}-${job.flex[1]}h` : `${job.dur}h`}{job.deadline !== undefined ? " · has a deadline" : ""}</span>
            </span>
        </button>
    );
}

export function QuadTrayCard({ job, selected, onDown, onKey }: { job: Job; selected: boolean; onDown: (e: PointerEvent) => void; onKey: () => void }) {
    return (
        <button type="button" style={{ touchAction: "none" }} onPointerDown={onDown} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onKey())} className={`flex cursor-grab select-none items-center gap-2 rounded-xl border-2 bg-white px-3 py-2 text-left text-sm font-semibold text-[#0f172a] ${selected ? "border-[#2563eb] ring-2 ring-[#2563eb]" : "border-[#334155]"}`} aria-pressed={selected}>
            <span className="text-xl">{job.icon}</span>
            {job.name}
        </button>
    );
}

const RULE_NAMES: [Rule, string][] = [
    ["edd", "Earliest due date first (EDD)"],
    ["spt", "Shortest job first (SPT)"],
    ["wspt", "Hours ÷ weight, smallest first (WSPT)"],
];

/** Your plan next to the three classic rules. The best number in each column is marked. */
export function CompareTable({ level, mine, onUse }: { level: Level; mine: Report; onUse: (s: Schedule) => void }) {
    const rows = RULE_NAMES.map(([rule, name]) => {
        const s = listSchedule(level, rule);
        return { name, s, r: validate(level, s) };
    });
    const cols: { key: "maxLateness" | "totalCompletion" | "weightedCompletion"; head: string }[] = [
        { key: "maxLateness", head: "Worst lateness" },
        { key: "totalCompletion", head: "Finish times added up" },
        { key: "weightedCompletion", head: "Weighted total" },
    ];
    const all = [{ name: "Your plan", s: null as Schedule | null, r: mine }, ...rows];
    const val = (r: Report, k: (typeof cols)[number]["key"]) => (r.placed.length === level.jobs.length ? (k === "maxLateness" ? (r.maxLateness ?? 0) : r[k]) : Infinity);
    const best = cols.map((c) => Math.min(...all.map((x) => val(x.r, c.key))));
    return (
        <div className="overflow-x-auto rounded-xl border-2 border-border bg-card p-3">
            <p className="mb-2 text-sm font-bold">Compare with the classic rules (lower is better)</p>
            <table className="w-full min-w-[480px] text-sm">
                <thead>
                    <tr className="text-left">
                        <th className="py-1 pr-2">Plan</th>
                        {cols.map((c) => (
                            <th key={c.key} className="py-1 pr-2">
                                {c.head}
                            </th>
                        ))}
                        <th />
                    </tr>
                </thead>
                <tbody>
                    {all.map((row) => (
                        <tr key={row.name} className="border-t border-border">
                            <td className="py-1 pr-2 font-semibold">{row.name}</td>
                            {cols.map((c, i) => {
                                const v = val(row.r, c.key);
                                return (
                                    <td key={c.key} className={`py-1 pr-2 ${v === best[i] ? "font-bold text-[#15803d]" : ""}`}>
                                        {Number.isFinite(v) ? v : "not complete"}
                                        {v === best[i] && Number.isFinite(v) ? " ✓" : ""}
                                    </td>
                                );
                            })}
                            <td className="py-1">
                                {row.s && (
                                    <button type="button" onClick={() => onUse(row.s!)} className="rounded-lg border-2 border-border px-2 py-0.5 text-xs font-semibold hover:bg-accent">
                                        Try this order
                                    </button>
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="mt-2 text-xs text-muted-foreground">With one worker and every job ready now, EDD gives the smallest worst lateness, SPT the smallest total of finish times, and ÷ weight the smallest weighted total.</p>
        </div>
    );
}

export const quadLabel = (q: keyof typeof QUAD_NAME) => QUAD_NAME[q];
