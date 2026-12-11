"use client";

import { choicesOf } from "../../security-lab/check";
import { APPS } from "../../security-lab/sandbox";
import type { FixTask } from "../../security-lab/types";

const short = (code: string) => {
    const first = code.split("\n").map((l) => l.trim()).find(Boolean) ?? code;
    return first.length > 70 ? `${first.slice(0, 68)}…` : first;
};

export function FixPanel({ task, picks, onChange }: { task: FixTask; picks: number[]; onChange: (p: number[]) => void }) {
    const probes = APPS[task.app](choicesOf(task, picks));
    const attacks = probes.filter((p) => p.kind === "attack");
    const stopped = attacks.filter((p) => !p.bad).length;
    return (
        <div className="flex flex-col gap-4">
            <section aria-label={`Code: ${task.file}`} className="overflow-hidden rounded-2xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0]">
                <div className="flex items-center justify-between bg-[#1e293b] px-3 py-1.5 text-xs">
                    <span className="font-semibold">✏ {task.file}</span>
                    <span className="text-[#94a3b8]">Fake app. It runs only in this page.</span>
                </div>
                <div className="overflow-x-auto p-3 font-mono text-[12.5px] leading-relaxed">
                    {task.code.map((line, i) => {
                        const m = /^\{\{(\w+)\}\}$/.exec(line);
                        if (!m) return (
                            <pre key={i} className="whitespace-pre text-[#cbd5e1]">
                                {line || " "}
                            </pre>
                        );
                        const si = task.slots.findIndex((s) => s.id === m[1]);
                        const slot = task.slots[si];
                        const cur = slot.variants[picks[si] ?? slot.start];
                        return (
                            <div key={i} className="my-2 rounded-xl border-2 border-[#f59e0b] bg-[#1e293b] p-2">
                                <label className="mb-1 block font-sans text-xs font-semibold text-[#fde68a]">
                                    ✏ {slot.label}
                                    <select value={picks[si] ?? slot.start} onChange={(e) => onChange(picks.map((p, k) => (k === si ? Number(e.target.value) : p)))} className="mt-1 block w-full rounded-lg border border-[#475569] bg-[#0f172a] px-2 py-1.5 font-mono text-[12px] text-[#e2e8f0]">
                                        {slot.variants.map((v, vi) => (
                                            <option key={v.value} value={vi}>
                                                {vi + 1}. {short(v.code)}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <pre className="whitespace-pre text-[#86efac]">{cur.code}</pre>
                                <p className="mt-1 whitespace-normal font-sans text-xs text-[#fde68a]">💬 {cur.why}</p>
                            </div>
                        );
                    })}
                </div>
            </section>

            <section aria-label="What the fake app does" aria-live="polite" className="rounded-2xl border-2 border-border bg-background p-3">
                <p className="mb-2 text-sm font-bold">
                    🧪 The sandbox: {stopped} of {attacks.length} attacks stopped
                </p>
                <ul className="grid gap-2">
                    {probes.map((p) => (
                        <li key={p.id} className={`rounded-xl border-2 p-2 text-sm ${p.bad ? "border-coral bg-coral/15" : "border-mint bg-mint/15"}`}>
                            <p className="font-semibold">
                                {p.kind === "attack" ? (p.bad ? "⚠ Attack works: " : "🛡 Attack stopped: ") : p.bad ? "❌ Normal use broken: " : "✅ Normal use works: "}
                                {p.title}
                            </p>
                            <pre className="mt-1 max-h-40 overflow-auto rounded-lg bg-[#0f172a] p-2 font-mono text-[11.5px] break-all whitespace-pre-wrap text-[#e2e8f0]">
                                {p.request}
                                {"\n→ "}
                                {p.response}
                            </pre>
                            <p className="mt-1 text-xs">{p.note}</p>
                        </li>
                    ))}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">A simplified model for learning. Real apps and real attacks are messier. Nothing here is sent anywhere.</p>
            </section>
        </div>
    );
}
