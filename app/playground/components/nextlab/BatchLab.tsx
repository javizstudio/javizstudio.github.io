"use client";

import { useState } from "react";
import type { BatchLab as BatchLabData } from "../../next-lab/missions";
import { runBatch } from "../../next-lab/reconcile";
import { CodeBox } from "./parts";

/** Pick a click handler, press the button, see the new score. */
export default function BatchLab({ lab, onSolved }: { lab: BatchLabData; onSolved: () => void }) {
    const [pick, setPick] = useState(0);
    const [result, setResult] = useState<number | null>(null);
    function press() {
        const out = runBatch(lab.start, lab.choices[pick].ops);
        setResult(out);
        if (out === lab.target) onSolved();
    }
    return (
        <div className="flex flex-col gap-3">
            <div className="rounded-2xl border-2 border-border bg-card p-3">
                <p className="mb-2 text-sm font-bold">The click handler (score is {lab.start}):</p>
                <div className="grid gap-2" role="radiogroup" aria-label="Handler">
                    {lab.choices.map((c, i) => (
                        <button key={i} type="button" role="radio" aria-checked={pick === i} onClick={() => { setPick(i); setResult(null); }} className={`rounded-xl border-2 p-2 text-left ${pick === i ? "border-primary bg-primary/15" : "border-border bg-background hover:bg-accent"}`}>
                            <pre className="whitespace-pre-wrap font-mono text-[12.5px]">{c.code}</pre>
                        </button>
                    ))}
                </div>
            </div>
            <CodeBox code={`function handleClick() {\n${lab.choices[pick].code.split("\n").map((l) => `  ${l}`).join("\n")}\n}`} label="Chosen handler" />
            <div className="flex items-center gap-3">
                <button type="button" onClick={press} className="btn-chunky btn-chunky-primary !py-2">
                    🖱 Click once
                </button>
                <p className="text-lg font-bold" aria-live="polite">
                    Score: {result === null ? lab.start : `${lab.start} → ${result}`}
                </p>
            </div>
            {result !== null && (
                <p className="rounded-2xl border-2 border-border bg-background p-3 text-sm">
                    {result === lab.target ? "✅ That is the score we wanted." : `Not ${lab.target}. React gave ${result}. Setters in one handler are queued, and each score + 1 reads the same old score.`}
                </p>
            )}
        </div>
    );
}
