"use client";

import type { Cluster } from "../../kube-core/cluster";
import type { Obj } from "../../kube-core/model";
import { buildScene, type PodBox } from "../../kube-core/view";

const curve = (x1: number, y1: number, x2: number, y2: number) => {
    const my = (y1 + y2) / 2;
    return `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`;
};

function Pod({ p, onPick }: { p: PodBox; onPick?: (name: string, ns: string) => void }) {
    const cx = p.x + p.w / 2;
    return (
        <g
            role={onPick ? "button" : undefined}
            tabIndex={onPick ? 0 : undefined}
            aria-label={`Pod ${p.name}: ${p.status}`}
            onClick={onPick ? () => onPick(p.name, p.ns) : undefined}
            onKeyDown={onPick ? (e) => (e.key === "Enter" || e.key === " ") && onPick(p.name, p.ns) : undefined}
            className={onPick ? "cursor-pointer outline-none focus-visible:opacity-80" : undefined}
            opacity={p.faded ? 0.55 : 1}
        >
            <title>{`${p.name} (${p.status})${p.restarts ? `, restarted ${p.restarts} times` : ""}`}</title>
            {p.hit && <rect x={p.x - 4} y={p.y - 4} width={p.w + 8} height={p.h + 8} rx={10} fill="none" stroke="#fde047" strokeWidth={3} />}
            <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={7} fill={p.fill} stroke={p.stroke} strokeWidth={3} strokeDasharray={p.dashed ? "4 3" : undefined} />
            <text x={cx} y={p.y + 23} textAnchor="middle" fontSize={17} fontWeight={700} fill="#0f172a">
                {p.mark}
            </text>
            {p.restarts > 0 && (
                <text x={p.x + p.w - 2} y={p.y + 11} textAnchor="end" fontSize={10} fontWeight={700} fill="#7f1d1d">
                    {p.restarts}
                </text>
            )}
            <text x={cx} y={p.y + p.h + 13} textAnchor="middle" fontSize={11} fill="#e2e8f0">
                {p.label}
            </text>
        </g>
    );
}

/** The live picture: visitors, Services, ReplicaSets, nodes with their pods, and the traffic lines. */
export function ClusterView({ cluster, showSystem, onToggleSystem, onPodPick }: { cluster: Cluster; showSystem: boolean; onToggleSystem: () => void; onPodPick?: (pod: Obj) => void }) {
    const s = buildScene(cluster, { showSystem });
    const pick = (name: string, ns: string) => {
        const p = cluster.find("Pod", name, ns);
        if (p && onPodPick) onPodPick(p);
    };
    return (
        <section aria-label="Live view of your cluster" className="flex min-h-80 flex-1 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-[#1e293b] px-4 py-2 text-sm">
                <strong className="text-white">Live cluster</strong>
                <span className="text-[#94a3b8]">time +{Math.floor(cluster.now / 60)}m{String(cluster.now % 60).padStart(2, "0")}s</span>
                <label className="ml-auto flex items-center gap-1.5 text-[#cbd5e1]">
                    <input type="checkbox" checked={showSystem} onChange={onToggleSystem} />
                    show system pods
                </label>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-2">
                <svg viewBox={`0 0 ${s.width} ${s.height}`} className="h-auto w-full min-w-[640px]" role="img" aria-label="Diagram of nodes, pods, ReplicaSets and Services">
                    <defs>
                        <style>{`.kc-flow{stroke-dasharray:6 6;animation:kcflow 0.8s linear infinite}@keyframes kcflow{to{stroke-dashoffset:-12}}@media (prefers-reduced-motion: reduce){.kc-flow{animation:none}}`}</style>
                    </defs>
                    {/* lines first, so boxes sit on top */}
                    {s.links.map((l, i) => (
                        <path
                            key={i}
                            d={curve(l.x1, l.y1, l.x2, l.y2)}
                            fill="none"
                            stroke={l.active ? "#fde047" : l.kind === "outside" ? "#f472b6" : l.kind === "route" ? "#c084fc" : "#38bdf8"}
                            strokeOpacity={l.active ? 1 : l.kind === "traffic" ? 0.35 : 0.8}
                            strokeWidth={l.active ? 2.5 : 1.5}
                            className={l.active ? "kc-flow" : undefined}
                        />
                    ))}
                    <g>
                        <rect x={s.outside.x} y={s.outside.y} width={s.outside.w} height={s.outside.h} rx={15} fill="#831843" stroke="#f472b6" strokeWidth={2} />
                        <text x={s.outside.x + s.outside.w / 2} y={s.outside.y + 20} textAnchor="middle" fontSize={13} fontWeight={700} fill="#fce7f3">
                            🌐 outside
                        </text>
                    </g>
                    {s.services.map((v) => (
                        <g key={`${v.kind}/${v.ns}/${v.name}`}>
                            <title>{`${v.kind} ${v.ns}/${v.name}: ${v.type}, ${v.endpoints} ready ${v.kind === "Ingress" ? "address" : "endpoints"}`}</title>
                            <rect x={v.x} y={v.y} width={v.w} height={v.h} rx={9} fill={v.kind === "Ingress" ? "#3b0764" : "#082f49"} stroke={v.broken ? "#f87171" : v.kind === "Ingress" ? "#c084fc" : "#38bdf8"} strokeWidth={2} strokeDasharray={v.broken ? "5 3" : undefined} />
                            <text x={v.x + 7} y={v.y + 16} fontSize={12} fontWeight={700} fill="#f8fafc">
                                {v.name.length > 14 ? v.name.slice(0, 13) + "…" : v.name}
                            </text>
                            <text x={v.x + 7} y={v.y + 30} fontSize={10} fill="#bae6fd">
                                {v.type}
                            </text>
                            <text x={v.x + 7} y={v.y + 42} fontSize={10} fill={v.broken ? "#fca5a5" : "#94a3b8"}>
                                {v.kind === "Ingress" ? v.detail.slice(0, 18) : v.broken ? "no endpoints!" : `${v.endpoints} endpoint${v.endpoints === 1 ? "" : "s"}`}
                            </text>
                        </g>
                    ))}
                    {s.rs.map((r) => (
                        <g key={r.name} opacity={r.old ? 0.55 : 1}>
                            <title>{`ReplicaSet ${r.name}: ${r.ready} of ${r.desired} ready${r.revision ? `, revision ${r.revision}` : ""}`}</title>
                            <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={8} fill="#111c33" stroke={r.color} strokeWidth={3} strokeDasharray={r.old ? "4 3" : undefined} />
                            <text x={r.x + 7} y={r.y + 14} fontSize={11} fontWeight={700} fill="#f8fafc">
                                {r.name.length > 20 ? r.name.slice(0, 19) + "…" : r.name}
                            </text>
                            <text x={r.x + 7} y={r.y + 27} fontSize={10} fill="#94a3b8">
                                ReplicaSet · {r.ready}/{r.desired} ready{r.revision ? ` · rev ${r.revision}` : ""}
                            </text>
                        </g>
                    ))}
                    {s.pendingBox && (
                        <g>
                            <rect x={s.pendingBox.x} y={s.pendingBox.y} width={s.pendingBox.w} height={s.pendingBox.h} rx={10} fill="#1f2937" stroke="#94a3b8" strokeDasharray="6 4" />
                            <text x={s.pendingBox.x + 10} y={s.pendingBox.y + 16} fontSize={12} fontWeight={700} fill="#cbd5e1">
                                ⏳ waiting for a node
                            </text>
                            {s.pending.map((p) => (
                                <Pod key={p.uid} p={p} onPick={onPodPick ? pick : undefined} />
                            ))}
                        </g>
                    )}
                    {s.nodes.map((n) => (
                        <g key={n.name}>
                            <title>{`Node ${n.name}${n.taints.length ? ", taints: " + n.taints.join(", ") : ""}${n.cordoned ? ", cordoned" : ""}`}</title>
                            <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={12} fill="#1e293b" stroke={n.cordoned ? "#f59e0b" : "#475569"} strokeWidth={2} />
                            <text x={n.x + 9} y={n.y + 18} fontSize={13} fontWeight={700} fill="#f8fafc">
                                {n.name}
                            </text>
                            <text x={n.x + n.w - 9} y={n.y + 18} textAnchor="end" fontSize={10} fill="#94a3b8">
                                {n.zone}
                            </text>
                            {n.taints.slice(0, 1).map((t) => (
                                <text key={t} x={n.x + 9} y={n.y + 33} fontSize={10} fill="#fca5a5">
                                    taint {t.length > 26 ? t.slice(0, 25) + "…" : t}
                                </text>
                            ))}
                            {n.cordoned && (
                                <text x={n.x + 9} y={n.y + 33} fontSize={10} fill="#fcd34d">
                                    cordoned (no new pods)
                                </text>
                            )}
                            {n.extraLabels.slice(0, 1).map((t) => (
                                <text key={t} x={n.x + 9} y={n.y + 47} fontSize={10} fill="#86efac">
                                    label {t}
                                </text>
                            ))}
                            {n.hidden > 0 && (
                                <text x={n.x + n.w - 9} y={n.y + n.h - 6} textAnchor="end" fontSize={10} fill="#94a3b8">
                                    +{n.hidden} more
                                </text>
                            )}
                        </g>
                    ))}
                    {s.pods.map((p) => (
                        <Pod key={p.uid} p={p} onPick={onPodPick ? pick : undefined} />
                    ))}
                    {s.more.map((m, i) => (
                        <text key={m} x={14} y={s.height - 8 - i * 12} fontSize={10} fill="#94a3b8">
                            {m}
                        </text>
                    ))}
                </svg>
            </div>
            <p className="border-t border-[#1e293b] px-4 py-2 text-xs text-[#94a3b8]">
                Pods: <b className="text-[#86efac]">✓</b> ready · <b className="text-[#bae6fd]">…</b> starting · <b className="text-[#fde68a]">•</b> running, not ready · <b className="text-[#fca5a5]">!</b> problem · <b>?</b> waiting. The border colour is the ReplicaSet. Blue lines are Services sending traffic to ready pods. Tap a pod to describe it.
            </p>
        </section>
    );
}
