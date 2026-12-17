"use client";

import { blocked, findCycle, holds, statusText, type Explored, type Frame, type Kind, type Outcome, type Program, type State } from "../../java-concurrency/engine";

export const LANE_COLORS = ["#60a5fa", "#f472b6", "#4ade80", "#fbbf24", "#a78bfa", "#fb923c", "#22d3ee", "#f87171"];
export const laneColor = (i: number) => LANE_COLORS[i % LANE_COLORS.length];
const KIND_COLOR: Record<Kind, string> = { good: "#4ade80", bad: "#f87171", deadlock: "#ef4444", stuck: "#fbbf24", hang: "#fb923c" };
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, Math.max(1, n - 1)) + "…" : s);
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

// ---------------------------------------------------------------- swim lanes: one column per thread, one row per step
export function SwimLanes({ prog, frames, upto }: { prog: Program; frames: Frame[]; upto: number }) {
    const n = Math.min(prog.threads.length, 8);
    const W = 640;
    const left = 26;
    const colW = (W - left - 4) / n;
    const rowH = 24;
    const shown = frames.slice(1, upto + 1);
    const rows = shown.slice(-14);
    const first = shown.length - rows.length;
    const H = 30 + Math.max(1, rows.length) * rowH + 6;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Thread lanes">
            <rect x="0" y="0" width={W} height={H} rx="10" fill="#0f172a" />
            {prog.threads.slice(0, n).map((t, i) => (
                <g key={t.id}>
                    <rect x={left + i * colW + 2} y="4" width={colW - 4} height="20" rx="6" fill={laneColor(i)} />
                    <text x={left + i * colW + colW / 2} y="18" textAnchor="middle" fontSize="12" fontWeight="700" fill="#0f172a" fontFamily={MONO}>
                        {clip(t.name, Math.floor(colW / 7.5))}
                    </text>
                    <line x1={left + i * colW + colW / 2} y1="26" x2={left + i * colW + colW / 2} y2={H - 4} stroke="#334155" strokeDasharray="3 4" />
                </g>
            ))}
            {rows.map((f, r) => {
                const col = Math.max(0, prog.threads.findIndex((t) => t.id === f.tid));
                const y = 30 + r * rowH;
                const last = first + r === shown.length - 1;
                const c = Math.min(col, n - 1);
                const text = f.skipped ? "blocked: turn skipped" : (f.ev?.text ?? "");
                return (
                    <g key={f.n}>
                        <text x="2" y={y + 16} fontSize="10" fill="#64748b" fontFamily={MONO}>
                            {f.n}
                        </text>
                        <rect x={left + c * colW + 3} y={y + 1} width={colW - 6} height={rowH - 4} rx="5" fill={f.skipped ? "#1e293b" : "#1e3a5f"} stroke={last ? "#facc15" : laneColor(c)} strokeWidth={last ? 2.5 : 1} opacity={f.skipped ? 0.7 : 1} />
                        <text x={left + c * colW + 8} y={y + 15} fontSize="10.5" fill={f.ev?.note === "stale" ? "#fca5a5" : "#e2e8f0"} fontFamily={MONO}>
                            {clip(text, Math.floor((colW - 14) / 6.1))}
                        </text>
                    </g>
                );
            })}
            {rows.length === 0 && (
                <text x={W / 2} y={H / 2 + 8} textAnchor="middle" fontSize="12" fill="#94a3b8">
                    Nothing has run yet
                </text>
            )}
        </svg>
    );
}

// ---------------------------------------------------------------- memory view: main memory, each thread's own copies, queues
export function MemoryView({ prog, state }: { prog: Program; state: State }) {
    const W = 640;
    const fields = Object.entries(state.mem).filter(([k]) => !k.includes("#"));
    const cellW = 150;
    const perRow = Math.max(1, Math.floor((W - 16) / (cellW + 8)));
    const rowsMem = Math.max(1, Math.ceil(fields.length / perRow));
    const extra: string[] = [];
    for (const [k, v] of Object.entries(state.latch)) extra.push(`${k}: count ${v}`);
    for (const [k, v] of Object.entries(state.sem)) extra.push(`${k}: ${v} permits`);
    for (const [k, v] of Object.entries(state.q)) extra.push(`${k} queue: [${v.items.join(", ")}]${v.closed ? " (closed)" : ""}`);
    for (const [k, v] of Object.entries(state.fut)) extra.push(`${k}: ${v.done ? (v.exc ? "failed" : `= ${v.v}`) : "not done"}`);
    if (prog.timed) extra.push(`clock: ${state.clock}`);
    const threads = prog.threads.map((t, i) => ({ t, i, copies: Object.entries(state.th[i].cache).filter(([k]) => !k.includes("#")) })).filter((x) => x.copies.length > 0).slice(0, 6);
    const extraRows = Math.ceil(extra.length / 2);
    const H = 24 + rowsMem * 34 + (extra.length ? 8 + extraRows * 18 : 0) + (threads.length ? 22 + threads.length * 26 : 0) + 8;
    let y = 22;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Shared memory and thread copies">
            <rect x="0" y="0" width={W} height={H} rx="10" fill="#0f172a" />
            <text x="10" y="15" fontSize="11" fontWeight="700" fill="#94a3b8" fontFamily={MONO}>
                MAIN MEMORY
            </text>
            {fields.length === 0 && (
                <text x="12" y="40" fontSize="12" fill="#64748b">
                    (no shared fields)
                </text>
            )}
            {fields.map(([k, v], i) => {
                const cx = 8 + (i % perRow) * (cellW + 8);
                const cy = y + Math.floor(i / perRow) * 34;
                const vol = prog.volatile.includes(k.replace(/\d+$/, "")) || prog.volatile.includes(k);
                return (
                    <g key={k}>
                        <rect x={cx} y={cy} width={cellW} height="28" rx="6" fill="#1e293b" stroke={vol ? "#38bdf8" : "#475569"} strokeWidth={vol ? 2 : 1} />
                        <text x={cx + 8} y={cy + 18} fontSize="12" fill="#e2e8f0" fontFamily={MONO}>
                            {clip(k, 14)} = <tspan fontWeight="700" fill="#facc15">{v}</tspan>
                        </text>
                        {vol && (
                            <text x={cx + cellW - 6} y={cy + 18} textAnchor="end" fontSize="9" fill="#38bdf8" fontFamily={MONO}>
                                volatile
                            </text>
                        )}
                    </g>
                );
            })}
            {(() => {
                y += rowsMem * 34 + 4;
                return null;
            })()}
            {extra.map((e, i) => (
                <text key={e} x={10 + (i % 2) * (W / 2)} y={y + 12 + Math.floor(i / 2) * 18} fontSize="11" fill="#cbd5e1" fontFamily={MONO}>
                    {clip(e, 46)}
                </text>
            ))}
            {(() => {
                y += extra.length ? 8 + extraRows * 18 : 0;
                return null;
            })()}
            {threads.length > 0 && (
                <text x="10" y={y + 12} fontSize="11" fontWeight="700" fill="#94a3b8" fontFamily={MONO}>
                    EACH THREAD&apos;S OWN COPIES (red = out of date)
                </text>
            )}
            {threads.map(({ t, i, copies }, r) => (
                <g key={t.id}>
                    <circle cx="16" cy={y + 32 + r * 26} r="6" fill={laneColor(i)} />
                    <text x="28" y={y + 36 + r * 26} fontSize="11" fill="#e2e8f0" fontFamily={MONO}>
                        {clip(t.name, 10)}
                    </text>
                    {copies.slice(0, 5).map(([k, v], j) => {
                        const stale = (state.mem[k] ?? 0) !== v;
                        return (
                            <g key={k}>
                                <rect x={110 + j * 110} y={y + 22 + r * 26} width="104" height="20" rx="5" fill={stale ? "#7f1d1d" : "#14532d"} stroke={stale ? "#f87171" : "#4ade80"} />
                                <text x={116 + j * 110} y={y + 36 + r * 26} fontSize="11" fill="#fff" fontFamily={MONO}>
                                    {clip(k, 8)}={v}
                                    {stale ? " ≠ " + (state.mem[k] ?? 0) : ""}
                                </text>
                            </g>
                        );
                    })}
                </g>
            ))}
        </svg>
    );
}

// ---------------------------------------------------------------- lock graph: threads on the left, locks on the right
export function LockGraph({ prog, state }: { prog: Program; state: State }) {
    const n = Math.min(prog.threads.length, 6);
    const b = blocked(state, prog);
    const cycle = findCycle(b);
    const locks = new Set<string>(Object.keys(state.mon));
    for (const x of b) if (x.on) locks.add(x.on);
    const names = [...locks].filter((l) => !l.includes("#")).slice(0, 6);
    if (names.length === 0 && b.length === 0) return null;
    const W = 640;
    const H = 40 + Math.max(n, names.length, 1) * 46;
    const ty = (i: number) => 36 + i * ((H - 50) / Math.max(1, n - 1 || 1)) * (n > 1 ? 1 : 0) + (n > 1 ? 0 : (H - 50) / 2);
    const ly = (i: number) => 36 + i * ((H - 50) / Math.max(1, names.length - 1 || 1)) * (names.length > 1 ? 1 : 0) + (names.length > 1 ? 0 : (H - 50) / 2);
    const inCycle = (t: number) => !!cycle && cycle.includes(t);
    const edges: { t: number; l: number; kind: "holds" | "waits" }[] = [];
    for (let t = 0; t < n; t++) {
        for (const h of holds(state, t)) {
            const li = names.indexOf(h);
            if (li >= 0) edges.push({ t, l: li, kind: "holds" });
        }
        const w = b.find((x) => x.t === t && x.on);
        if (w) {
            const li = names.indexOf(w.on!);
            if (li >= 0) edges.push({ t, l: li, kind: "waits" });
        }
    }
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={cycle ? "Lock graph with a deadlock cycle" : "Lock graph"}>
            <rect x="0" y="0" width={W} height={H} rx="10" fill="#0f172a" />
            <text x="10" y="16" fontSize="11" fontWeight="700" fill="#94a3b8" fontFamily={MONO}>
                LOCKS: green line = holds, dashed orange = waits for{cycle ? " · red = deadlock cycle" : ""}
            </text>
            {edges.map((e, i) => {
                const x1 = 150;
                const x2 = 470;
                const red = e.kind === "waits" && inCycle(e.t);
                return <line key={i} x1={x1} y1={ty(e.t)} x2={x2} y2={ly(e.l)} stroke={red ? "#ef4444" : e.kind === "holds" ? "#4ade80" : "#fb923c"} strokeWidth={red ? 3.5 : 2.5} strokeDasharray={e.kind === "waits" ? "7 5" : undefined} />;
            })}
            {prog.threads.slice(0, n).map((t, i) => (
                <g key={t.id}>
                    <circle cx="130" cy={ty(i)} r="18" fill={laneColor(i)} stroke={inCycle(i) ? "#ef4444" : "#0f172a"} strokeWidth={inCycle(i) ? 4 : 2} />
                    <text x="130" y={ty(i) + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="#0f172a" fontFamily={MONO}>
                        {t.id}
                    </text>
                    <text x="106" y={ty(i) + 4} textAnchor="end" fontSize="10" fill="#94a3b8" fontFamily={MONO}>
                        {clip(statusText(state, prog, i).split(" (")[0], 18)}
                    </text>
                </g>
            ))}
            {names.map((l, i) => {
                const o = state.mon[l]?.o ?? -1;
                return (
                    <g key={l}>
                        <rect x="470" y={ly(i) - 16} width="120" height="32" rx="7" fill={o >= 0 ? "#78350f" : "#1e293b"} stroke={o >= 0 ? "#fbbf24" : "#64748b"} strokeWidth="2" />
                        <text x="530" y={ly(i) + 4} textAnchor="middle" fontSize="12" fill="#f8fafc" fontFamily={MONO}>
                            🔒 {clip(l, 11)}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

// ---------------------------------------------------------------- outcomes histogram
export function Histogram({ ex, onPick }: { ex: Explored; onPick: (o: Outcome) => void }) {
    const rows: Outcome[] = [...ex.outcomes, ...(ex.hang ? [ex.hang] : [])];
    const W = 640;
    const rowH = 34;
    const labelW = 330;
    const H = 8 + rows.length * rowH + 8;
    const max = Math.max(1, ...rows.map((r) => r.count ?? 0));
    const total = ex.interleavings ?? 0;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="group" aria-label="Outcomes of all interleavings">
            <rect x="0" y="0" width={W} height={H} rx="10" fill="#0f172a" />
            {rows.map((r, i) => {
                const y = 8 + i * rowH;
                const barMax = W - labelW - 16;
                const w = r.count === null ? barMax * 0.25 : Math.max(4, (r.count / max) * (barMax - 70));
                return (
                    <g key={r.label} onClick={() => onPick(r)} style={{ cursor: "pointer" }} tabIndex={0} role="button" aria-label={`Replay: ${r.label}`} onKeyDown={(e) => (e.key === "Enter" || e.key === " " ? onPick(r) : undefined)}>
                        <rect x="4" y={y} width={W - 8} height={rowH - 4} rx="6" fill="#111c33" />
                        <text x="12" y={y + 14} fontSize="11" fill="#e2e8f0" fontFamily={MONO}>
                            {clip(r.label, 50)}
                        </text>
                        <text x="12" y={y + 27} fontSize="9.5" fill="#64748b" fontFamily={MONO}>
                            ▶ click to watch one such run
                        </text>
                        <rect x={labelW} y={y + 6} width={w} height={rowH - 16} rx="4" fill={KIND_COLOR[r.kind]} />
                        <text x={labelW + w + 6} y={y + 21} fontSize="11" fill="#cbd5e1" fontFamily={MONO}>
                            {r.count === null ? "never ends" : `${r.count.toLocaleString("en-US")}${total ? ` (${Math.round((r.count / total) * 1000) / 10}%)` : ""}`}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}
