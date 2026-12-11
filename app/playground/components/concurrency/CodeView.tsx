"use client";

import { curStep, type Event, type Program, type State } from "../../java-concurrency/engine";
import { laneColor } from "./Views";

/** The Java for each thread. The line the thread will run next is marked; the line that just ran is lit. */
export function CodeView({ prog, state, last }: { prog: Program; state: State | null; last: Event | null }) {
    const ids = [...new Set(prog.threads.slice(0, 8).map((t) => t.code))];
    const tasks = Object.keys(prog.codes).filter((k) => !prog.threads.some((t) => t.code === k) && Object.keys(prog.codes).length < 12);
    return (
        <div className="space-y-2">
            {prog.shared.length > 0 && (
                <pre className="overflow-x-auto rounded-xl bg-[#0f172a] p-2 text-[12px] leading-snug text-[#94a3b8]">{prog.shared.join("\n")}</pre>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
                {[...ids, ...tasks].map((c, ci) => {
                    const code = prog.codes[c];
                    const owners = prog.threads.map((t, i) => ({ t, i })).filter((x) => x.t.code === c);
                    const next = new Set<number>();
                    if (state)
                        for (const { i } of owners) {
                            const st = curStep(state, prog, i);
                            const top = state.th[i].fr[state.th[i].fr.length - 1];
                            if (st?.line !== undefined && top?.c === c && state.th[i].st !== "done") next.add(st.line);
                        }
                    if (state && owners.length === 0)
                        for (let i = 0; i < state.th.length; i++) {
                            const top = state.th[i].fr[state.th[i].fr.length - 1];
                            if (top?.c === c) {
                                const st = curStep(state, prog, i);
                                if (st?.line !== undefined) next.add(st.line);
                            }
                        }
                    const lit = last && last.code === c ? last.line : null;
                    const color = laneColor(owners[0]?.i ?? ci);
                    return (
                        <div key={c} className="min-w-0 rounded-xl border-2 bg-[#0f172a]" style={{ borderColor: color }}>
                            <p className="px-2 pt-1 text-xs font-bold" style={{ color }}>
                                {owners.length ? owners.map((o) => o.t.name).slice(0, 3).join(", ") : c}
                            </p>
                            <pre className="overflow-x-auto px-1 pb-1.5 text-[12px] leading-[1.45] text-[#e2e8f0]">
                                {code.lines.map((l, i) => (
                                    <div key={i} className={`whitespace-pre px-1 ${lit === i ? "bg-[#365314]" : next.has(i) ? "bg-[#713f12]" : ""}`}>
                                        {next.has(i) ? "▶ " : "  "}
                                        {l}
                                    </div>
                                ))}
                            </pre>
                        </div>
                    );
                })}
            </div>
            <p className="text-xs text-muted-foreground">▶ on a brown line = runs next. Green = just ran.</p>
        </div>
    );
}
