"use client";

import { useState } from "react";
import type { FixLab as FixLabData } from "../../next-lab/missions";
import { CodeBox } from "./parts";

/** The options are written with the right one first. Show them in a different order for each gap. */
const order = (n: number, shift: number) => Array.from({ length: n }, (_, i) => (i + shift) % n);

/** Code with gaps. The player picks the right text for each gap. */
export default function FixLab({ lab, seed, onSolved }: { lab: FixLabData; seed: number; onSolved: () => void }) {
    const [picks, setPicks] = useState<number[]>(() => lab.blanks.map(() => -1));
    const [msg, setMsg] = useState("");
    const parts = lab.code.split(/(⟦\d+⟧)/);

    function check() {
        const wrong = picks.map((p, i) => (p === lab.blanks[i].answer ? -1 : i)).filter((i) => i >= 0);
        if (!wrong.length) {
            setMsg("✅ Every gap is right.");
            onSolved();
        } else if (picks.some((p) => p < 0)) setMsg("Fill every gap first.");
        else setMsg(`Not yet. Gap ${wrong.map((i) => i + 1).join(" and ")} ${wrong.length > 1 ? "need" : "needs"} another look.`);
    }
    return (
        <div className="flex flex-col gap-3">
            <CodeBox code={lab.code.replace(/⟦(\d+)⟧/g, (_, n) => `[ gap ${Number(n) + 1} ]`)} label="Code with gaps" />
            <div className="space-y-3">
                {lab.blanks.map((b, i) => (
                    <label key={i} className="block rounded-2xl border-2 border-border bg-card p-3">
                        <span className="mb-1 block text-sm font-bold">Gap {i + 1}</span>
                        <select
                            value={picks[i]}
                            onChange={(e) => {
                                setPicks(picks.map((p, j) => (j === i ? Number(e.target.value) : p)));
                                setMsg("");
                            }}
                            className="w-full rounded-xl border-2 border-border bg-background p-2 font-mono text-sm"
                        >
                            <option value={-1}>Choose…</option>
                            {order(b.options.length, seed + i).map((k) => (
                                <option key={k} value={k}>
                                    {b.options[k]}
                                </option>
                            ))}
                        </select>
                    </label>
                ))}
            </div>
            {parts.length > 1 && picks.every((p) => p >= 0) && <CodeBox code={parts.map((s) => (/^⟦\d+⟧$/.test(s) ? lab.blanks[Number(s.slice(1, -1))].options[picks[Number(s.slice(1, -1))]] : s)).join("")} label="Your code" />}
            <div className="flex items-center gap-3">
                <button type="button" onClick={check} className="btn-chunky btn-chunky-primary !py-2">
                    ✅ Check my code
                </button>
                <p className="text-sm font-semibold" aria-live="polite">
                    {msg}
                </p>
            </div>
        </div>
    );
}
