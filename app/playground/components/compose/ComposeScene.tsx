"use client";

import type { ComposeHost, Ctr } from "../../compose-lab/engine";
import { layoutCompose } from "../../compose-lab/scene-layout";

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function look(c: Ctr): { fill: string; stroke: string; text: string; dot: string } {
    if (c.state === "running") {
        if (c.health === "healthy") return { fill: "#bbf7d0", stroke: "#16a34a", text: "running, healthy", dot: "#16a34a" };
        if (c.health === "starting") return { fill: "#fef9c3", stroke: "#ca8a04", text: "running, checking…", dot: "#ca8a04" };
        if (c.health === "unhealthy") return { fill: "#fecaca", stroke: "#dc2626", text: "running, UNHEALTHY", dot: "#dc2626" };
        return { fill: "#dcfce7", stroke: "#22c55e", text: "running", dot: "#22c55e" };
    }
    if (c.state === "restarting") return { fill: "#fed7aa", stroke: "#ea580c", text: `crash loop (exit ${c.exitCode}, ${c.restarts}x)`, dot: "#ea580c" };
    if (c.state === "exited") return c.exitCode === 0 ? { fill: "#e5e7eb", stroke: "#6b7280", text: "finished (exit 0)", dot: "#6b7280" } : { fill: "#fecaca", stroke: "#dc2626", text: `stopped (exit ${c.exitCode})`, dot: "#dc2626" };
    return { fill: "#dbeafe", stroke: "#3b82f6", text: c.error ? "could not start" : "created, not started", dot: "#3b82f6" };
}

/** A live picture of the stack: containers, the networks they share, published ports and volumes. */
export function ComposeScene({ host }: { host: ComposeHost }) {
    const s = layoutCompose(host);
    if (!s.boxes.length && !s.vols.length) {
        return (
            <svg viewBox="0 0 720 120" className="w-full" role="img" aria-label="No containers yet">
                <rect x="8" y="8" width="704" height="104" rx="16" fill="#f8fafc" stroke="#cbd5e1" strokeDasharray="6 5" />
                <text x="360" y="58" textAnchor="middle" fontSize="15" fill="#475569">
                    Nothing is running yet.
                </text>
                <text x="360" y="82" textAnchor="middle" fontSize="13" fill="#64748b">
                    Type docker compose up -d in the terminal.
                </text>
            </svg>
        );
    }
    return (
        <svg viewBox={`0 0 ${s.width} ${s.height}`} className="w-full" role="img" aria-label={`Stack picture: ${s.boxes.length} containers, ${s.nets.length} networks, ${s.vols.length} volumes`}>
            <rect x="0" y="0" width={s.width} height={s.height} rx="14" fill="#f8fafc" />
            {/* networks */}
            {s.nets.map((n) => (
                <g key={n.name}>
                    <line x1="14" x2={s.width - 14} y1={n.y} y2={n.y} stroke={n.color} strokeWidth="4" strokeLinecap="round" opacity="0.85" />
                    <rect x="18" y={n.y - 17} width={n.full.length * 6.6 + 14} height="14" rx="7" fill="#ffffff" stroke={n.color} />
                    <text x="25" y={n.y - 7} fontSize="10" fontFamily="monospace" fill={n.color}>
                        {n.full}
                    </text>
                </g>
            ))}
            {s.stubs.map((st, i) => (
                <g key={i}>
                    <line x1={st.x} x2={st.x} y1={st.y1} y2={st.y2} stroke={st.color} strokeWidth="3" />
                    <circle cx={st.x} cy={st.y1} r="4.5" fill={st.color} />
                </g>
            ))}
            {/* links to volumes, drawn under the boxes */}
            {s.links.map((l, i) => {
                const x1 = l.from.x + l.from.w / 2;
                const y1 = l.from.y + l.from.h;
                const x2 = l.to.x + l.to.w / 2;
                const y2 = l.to.y;
                return <path key={i} d={`M ${x1} ${y1} C ${x1} ${y1 + 30}, ${x2} ${y2 - 30}, ${x2} ${y2}`} fill="none" stroke={l.to.kind === "bind" ? "#92400e" : "#475569"} strokeWidth="1.6" strokeDasharray={l.to.kind === "bind" ? "5 3" : undefined} />;
            })}
            {/* containers */}
            {s.boxes.map((b) => {
                const c = b.ctr;
                const lk = look(c);
                const chips = c.ports.slice(0, 2).map((p) => `localhost:${p.host} → ${p.container}`);
                if (c.ports.length > 2) chips.push(`+${c.ports.length - 2} more`);
                return (
                    <g key={c.id}>
                        <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="12" fill={lk.fill} stroke={lk.stroke} strokeWidth="2.5" />
                        <circle cx={b.x + b.w - 14} cy={b.y + 15} r="6" fill={lk.dot} />
                        <text x={b.x + 12} y={b.y + 22} fontSize="13" fontWeight="700" fontFamily="monospace" fill="#0f172a">
                            {clip(c.name, 18)}
                        </text>
                        <text x={b.x + 12} y={b.y + 40} fontSize="11" fontFamily="monospace" fill="#334155">
                            {clip(c.image, 22)}
                        </text>
                        <text x={b.x + 12} y={b.y + 58} fontSize="11.5" fill="#0f172a">
                            {clip(lk.text, 26)}
                        </text>
                        {chips.map((t, i) => (
                            <g key={t}>
                                <rect x={b.x + 2} y={b.y + b.h + 5 + i * 15} width={t.length * 6 + 12} height="14" rx="7" fill="#dbeafe" stroke="#60a5fa" />
                                <text x={b.x + 8} y={b.y + b.h + 15.5 + i * 15} fontSize="10" fontFamily="monospace" fill="#1e3a8a">
                                    {t}
                                </text>
                            </g>
                        ))}
                    </g>
                );
            })}
            {/* volumes */}
            {s.vols.map((v) => (
                <g key={v.key}>
                    {v.kind === "bind" ? (
                        <path d={`M ${v.x} ${v.y + 8} h 46 l 8 8 h ${v.w - 54} v ${v.h - 16} h -${v.w} z`} fill="#fef3c7" stroke="#92400e" strokeWidth="1.8" />
                    ) : (
                        <g>
                            <rect x={v.x} y={v.y + 6} width={v.w} height={v.h - 10} fill={v.kind === "anon" ? "#f1f5f9" : "#e0e7ff"} stroke="#475569" strokeWidth="1.8" />
                            <ellipse cx={v.x + v.w / 2} cy={v.y + 6} rx={v.w / 2} ry="6" fill={v.kind === "anon" ? "#f8fafc" : "#eef2ff"} stroke="#475569" strokeWidth="1.8" />
                            <ellipse cx={v.x + v.w / 2} cy={v.y + v.h - 4} rx={v.w / 2} ry="6" fill={v.kind === "anon" ? "#f1f5f9" : "#e0e7ff"} stroke="#475569" strokeWidth="1.8" />
                            <rect x={v.x + 1} y={v.y + 8} width={v.w - 2} height={v.h - 12} fill={v.kind === "anon" ? "#f1f5f9" : "#e0e7ff"} />
                        </g>
                    )}
                    <text x={v.x + v.w / 2} y={v.y + 22} textAnchor="middle" fontSize="11.5" fontWeight="700" fontFamily="monospace" fill="#0f172a">
                        {clip(v.kind === "bind" ? `📁 ${v.label}` : v.label, 20)}
                    </text>
                    <text x={v.x + v.w / 2} y={v.y + 36} textAnchor="middle" fontSize="9.5" fill="#334155">
                        {clip(v.mounts[0] ?? "", 26)}
                        {v.mounts.length > 1 ? ` +${v.mounts.length - 1}` : ""}
                    </text>
                </g>
            ))}
        </svg>
    );
}
