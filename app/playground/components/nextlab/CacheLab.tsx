"use client";

import { useMemo, useState } from "react";
import { cacheCfgFor, cacheScene, runCache, stepLabel, toCacheCfg, type LogLine, type Outcome } from "../../next-lab/cache-sim";
import type { CacheLab as CacheLabData } from "../../next-lab/missions";
import type { Cfg } from "../../next-lab/types";
import { CodeBox, SwitchRow } from "./parts";

const BADGE: Record<Outcome, string> = { HIT: "bg-mint/40", MISS: "bg-sunny/50", STALE: "bg-[#fed7aa]", NOCACHE: "bg-muted" };

/** A cached function and a timeline of requests. Change the code, run the timeline, read HIT, MISS or STALE. */
export default function CacheLab({ lab, onSolved }: { lab: CacheLabData; onSolved: () => void }) {
    const scene = cacheScene(lab.scene);
    const [cfg, setCfg] = useState<Cfg>(() => cacheCfgFor(scene));
    const [log, setLog] = useState<LogLine[] | null>(null);
    const code = useMemo(() => scene.code(cfg), [scene, cfg]);

    function run() {
        const out = runCache(toCacheCfg(cfg), scene.steps);
        setLog(out);
        if (lab.check(out)) onSolved();
    }
    return (
        <div className="flex flex-col gap-3">
            <div className="space-y-2 rounded-2xl border-2 border-border bg-card p-3">
                {scene.switches.map((s) => (
                    <SwitchRow key={s.id} sw={s} value={cfg[s.id]} onChange={(v) => { setCfg({ ...cfg, [s.id]: v }); setLog(null); }} />
                ))}
            </div>
            <CodeBox code={code} />
            <p className="text-xs text-muted-foreground">Simplified model: one server, one clock, and all entries share one tag. Needs cacheComponents: true in next.config.ts.</p>
            <div>
                <button type="button" onClick={run} className="btn-chunky btn-chunky-primary !py-2">
                    ▶ Run the timeline
                </button>
            </div>
            <ol className="space-y-2" aria-label="Timeline" aria-live="polite">
                {(log ?? scene.steps.map((s) => ({ step: s, label: stepLabel(s), text: "" }) as LogLine)).map((l, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-sm">
                        <span className="font-bold">
                            {i + 1}. {l.label}
                        </span>
                        {l.outcome && <span className={`rounded-full px-2 py-0.5 font-mono text-xs font-bold ${BADGE[l.outcome]}`}>{l.outcome}</span>}
                        {l.outcome && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${l.fresh ? "bg-mint/40" : "bg-coral/30"}`}>data v{l.data} {l.fresh ? "(newest)" : "(old)"}</span>}
                        {l.text && <span className="basis-full text-muted-foreground">{l.text}</span>}
                    </li>
                ))}
            </ol>
        </div>
    );
}
