"use client";

import { useMemo, useState } from "react";
import { analyse, boundaryScene, type Mod } from "../../next-lab/boundary-sim";
import type { BoundaryLab as BoundaryLabData } from "../../next-lab/missions";
import { defaultsOf, type Cfg } from "../../next-lab/types";
import { SwitchRow } from "./parts";

function Card({ m, client }: { m: Mod; client: boolean }) {
    return (
        <li className={`rounded-xl border-2 px-3 py-2 ${client ? "border-[#f59e0b] bg-[#fef3c7]" : "border-[#3b82f6] bg-[#dbeafe]"}`}>
            <p className="flex flex-wrap items-center gap-2 font-mono text-sm font-bold text-[#0f172a]">
                {m.file}
                {m.client && <span className="rounded-full bg-[#0f172a] px-2 py-0.5 text-[10px] font-semibold text-white">&quot;use client&quot;</span>}
                <span className="ml-auto text-xs font-normal text-[#475569]">{m.kb} KB</span>
            </p>
            <p className="mt-0.5 text-xs text-[#334155]">{m.uses.length ? `uses: ${m.uses.join(", ")}` : "uses: nothing special"}</p>
        </li>
    );
}

/** Which files stay on the server, which are sent to the browser, and what breaks. */
export default function BoundaryLab({ lab, onSolved }: { lab: BoundaryLabData; onSolved: () => void }) {
    const scene = boundaryScene(lab.scene);
    const [cfg, setCfg] = useState<Cfg>(() => defaultsOf(scene.switches, scene.start));
    const graph = useMemo(() => scene.build(cfg), [scene, cfg]);
    const a = useMemo(() => analyse(graph), [graph]);
    const byId = new Map(graph.mods.map((m) => [m.id, m]));

    function set(id: string, v: string) {
        const next = { ...cfg, [id]: v };
        setCfg(next);
        if (lab.check(analyse(scene.build(next)))) onSolved();
    }
    return (
        <div className="flex flex-col gap-3">
            <div className="space-y-2 rounded-2xl border-2 border-border bg-card p-3">
                {scene.switches.map((s) => (
                    <SwitchRow key={s.id} sw={s} value={cfg[s.id]} onChange={(v) => set(s.id, v)} />
                ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                <section aria-label="Server" className="rounded-2xl border-4 border-[#3b82f6] bg-card p-3">
                    <h3 className="mb-2 font-bold">🖥 Stays on the server</h3>
                    <ul className="space-y-2">{a.server.length ? a.server.map((id) => <Card key={id} m={byId.get(id)!} client={false} />) : <li className="text-sm text-muted-foreground">Nothing.</li>}</ul>
                </section>
                <section aria-label="Browser" className="rounded-2xl border-4 border-[#f59e0b] bg-card p-3">
                    <h3 className="mb-2 font-bold">🌐 Sent to the browser</h3>
                    <ul className="space-y-2">{a.bundle.length ? a.bundle.map((id) => <Card key={id} m={byId.get(id)!} client />) : <li className="text-sm text-muted-foreground">Nothing: no JavaScript for these files.</li>}</ul>
                    <p className="mt-2 text-sm font-bold">Download: {a.kb} KB</p>
                </section>
            </div>
            <section aria-label="Imports" className="rounded-2xl border-2 border-border bg-card p-3 text-sm">
                <h3 className="mb-1 font-bold">🔗 Who uses whom</h3>
                <ul className="space-y-1 font-mono text-xs">
                    {graph.edges.map((e, i) => (
                        <li key={i}>
                            {byId.get(e.from)?.file} → {byId.get(e.to)?.file}
                            {e.asChildOf ? ` (passed as children of ${byId.get(e.asChildOf)?.file})` : ""}
                            {(e.props ?? []).map((p) => (
                                <span key={p.name} className={`ml-2 rounded-full px-2 py-0.5 ${p.type === "function" ? "bg-coral/30" : "bg-muted"}`}>
                                    {p.name}: {p.type}
                                </span>
                            ))}
                        </li>
                    ))}
                </ul>
            </section>
            <section aria-live="polite" className={`rounded-2xl border-2 p-3 text-sm ${a.errors.length ? "border-coral bg-coral/15" : "border-mint bg-mint/25"}`}>
                {a.errors.length ? (
                    <ul className="space-y-1">
                        {a.errors.map((e, i) => (
                            <li key={i}>⛔ {e}</li>
                        ))}
                    </ul>
                ) : (
                    <p className="font-semibold">✅ No errors. The build would pass.</p>
                )}
            </section>
        </div>
    );
}
