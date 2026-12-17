"use client";

import { useMemo, useState } from "react";
import type { RenderLab as RenderLabData } from "../../next-lab/missions";
import { describeResult, runEvents } from "../../next-lab/render-sim";
import { sceneById, sceneDefaults } from "../../next-lab/scenes";
import type { Cfg } from "../../next-lab/types";
import { TreeSvg } from "./TreeSvg";
import { CodeBox, SwitchRow } from "./parts";

/** The React render lab: switch the code, press the buttons, watch which boxes render. */
export default function RenderLab({ lab, onSolved }: { lab: RenderLabData; onSolved: () => void }) {
    const scene = sceneById(lab.scene);
    const [cfg, setCfg] = useState<Cfg>(() => sceneDefaults(scene));
    const [ids, setIds] = useState<string[]>([]);
    const [run, setRun] = useState(0);

    const built = useMemo(() => scene.build(cfg), [scene, cfg]);
    const sim = useMemo(() => runEvents(built.root, built.events, ids), [built, ids]);
    const last = sim.history.at(-1) ?? sim.mount;
    const labelOf = (id: string) => built.events.find((e) => e.id === id)?.label;

    function update(nextCfg: Cfg, nextIds: string[]) {
        setCfg(nextCfg);
        setIds(nextIds);
        setRun((r) => r + 1);
        const b = scene.build(nextCfg);
        const s = runEvents(b.root, b.events, nextIds);
        if (lab.check(s.mount, s.history)) onSolved();
    }

    return (
        <div className="flex min-h-0 flex-col gap-3">
            {scene.switches.length > 0 && (
                <div className="space-y-2 rounded-2xl border-2 border-border bg-card p-3">
                    {scene.switches.map((s) => (
                        <SwitchRow key={s.id} sw={s} value={cfg[s.id]} onChange={(v) => update({ ...cfg, [s.id]: v }, [])} />
                    ))}
                    <p className="text-xs text-muted-foreground">Changing a switch rewrites the code and starts the page again.</p>
                </div>
            )}
            <CodeBox code={scene.code(cfg)} />
            <div className="rounded-2xl border-2 border-border bg-card p-2">
                <TreeSvg root={built.root} values={last.values} last={ids.length || sim.mount.rendered.length ? last : null} runId={run * 100 + ids.length} />
                <p className="px-1 text-xs text-muted-foreground">
                    <span className="mr-2 inline-block h-3 w-3 rounded-sm border-2 border-[#d97706] bg-[#fde68a] align-middle" /> rendered
                    <span className="mx-2 inline-block h-3 w-3 rounded-sm border-2 border-dashed border-[#2563eb] bg-[#dbeafe] align-middle" /> skipped by memo
                    <span className="mx-2 inline-block h-3 w-3 rounded-sm border-2 border-[#16a34a] bg-[#fde68a] align-middle" /> new on the page
                </p>
            </div>
            {built.events.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {built.events.map((e) => (
                        <button key={e.id} type="button" onClick={() => update(cfg, [...ids, e.id])} className="btn-chunky btn-chunky-primary !py-2 text-sm">
                            {e.label}
                        </button>
                    ))}
                    <button type="button" onClick={() => update(cfg, [])} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                        ↺ Start again
                    </button>
                </div>
            )}
            <section aria-live="polite" className="rounded-2xl border-2 border-border bg-background p-3 text-sm">
                {describeResult(last, ids.length ? labelOf(ids[ids.length - 1]) : undefined).map((t, i) => (
                    <p key={i} className={i ? "mt-1" : "font-semibold"}>
                        {t}
                    </p>
                ))}
                {ids.length > 1 && <p className="mt-2 text-xs text-muted-foreground">Presses so far: {ids.map((i) => labelOf(i)?.replace(/^\S+\s/, "")).join(" → ")}</p>}
            </section>
        </div>
    );
}
