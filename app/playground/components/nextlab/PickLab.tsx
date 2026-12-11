"use client";

import { useState } from "react";
import type { PickLab as PickLabData } from "../../next-lab/missions";

/** Tick every option that is true. */
export default function PickLab({ lab, onSolved }: { lab: PickLabData; onSolved: () => void }) {
    const [sel, setSel] = useState<number[]>([]);
    const [msg, setMsg] = useState("");
    function check() {
        const ok = sel.length === lab.correct.length && sel.every((x) => lab.correct.includes(x));
        if (ok) {
            setMsg("✅ Exactly right.");
            onSolved();
        } else setMsg(sel.length === 0 ? "Tick at least one." : `Not yet. You ticked ${sel.length}. Think about what needs a server at run time.`);
    }
    return (
        <div className="flex flex-col gap-3">
            <p className="font-bold">{lab.prompt}</p>
            <div className="grid gap-2">
                {lab.options.map((o, i) => {
                    const on = sel.includes(i);
                    return (
                        <button key={o} type="button" role="checkbox" aria-checked={on} onClick={() => { setSel(on ? sel.filter((x) => x !== i) : [...sel, i]); setMsg(""); }} className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold ${on ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}>
                            {on ? "☑ " : "☐ "}
                            {o}
                        </button>
                    );
                })}
            </div>
            <div className="flex items-center gap-3">
                <button type="button" onClick={check} className="btn-chunky btn-chunky-primary !py-2">
                    ✅ Check
                </button>
                <p className="text-sm font-semibold" aria-live="polite">
                    {msg}
                </p>
            </div>
        </div>
    );
}
