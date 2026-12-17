"use client";

import { segText, type Seg, type TcpResult } from "../../packet-quest/tcp";

const W = 760;
const XC = 200;
const XS = 560;
const ROW = 32;
const TOP = 74;

const colorOf = (s: Seg) => (s.flags.includes("RST") ? "#f87171" : s.flags.includes("SYN") ? "#60a5fa" : s.flags.includes("FIN") ? "#c084fc" : s.len > 0 ? "#4ade80" : "#cbd5e1");

function changes(res: TcpResult, who: "c" | "s") {
    const out: { row: number; state: string; k: number }[] = [];
    const used: Record<number, number> = {};
    let last = "";
    for (const st of res.states) {
        const state = st[who];
        if (state === last) continue;
        last = state;
        const idx = res.segs.findIndex((s) => s.t >= st.t);
        const row = idx < 0 ? res.segs.length : idx;
        out.push({ row, state, k: used[row] ?? 0 });
        used[row] = (used[row] ?? 0) + 1;
    }
    return out;
}

/** The conversation as a ladder: time runs downwards, each arrow is one segment. */
export function TcpTimeline({ result, selected, onSelect, clientName, serverName }: { result: TcpResult; selected: number | null; onSelect: (i: number) => void; clientName: string; serverName: string }) {
    const n = result.segs.length;
    const H = TOP + n * ROW + 40;
    const rowY = (i: number) => TOP + i * ROW;
    const cs = changes(result, "c");
    const ss = changes(result, "s");
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-2xl bg-[#0b1220]" role="img" aria-label={`TCP timeline with ${n} segments between ${clientName} and ${serverName}`}>
            <text x={XC} y={28} textAnchor="middle" fill="#f1f5f9" fontSize={16} fontWeight={700}>
                {clientName}
            </text>
            <text x={XS} y={28} textAnchor="middle" fill="#f1f5f9" fontSize={16} fontWeight={700}>
                {serverName}
            </text>
            <text x={XC} y={46} textAnchor="middle" fill="#94a3b8" fontSize={12}>
                client
            </text>
            <text x={XS} y={46} textAnchor="middle" fill="#94a3b8" fontSize={12}>
                server
            </text>
            <line x1={XC} y1={54} x2={XC} y2={H - 16} stroke="#475569" strokeWidth={3} />
            <line x1={XS} y1={54} x2={XS} y2={H - 16} stroke="#475569" strokeWidth={3} />
            <text x={12} y={62} fill="#64748b" fontSize={11}>
                time (ms)
            </text>
            {result.segs.map((s, i) => {
                const y = rowY(i) + 12;
                const fromC = s.from === "C";
                const x1 = fromC ? XC : XS;
                const x2 = fromC ? XS : XC;
                const y2 = y + 16;
                const endX = s.lost ? x1 + (x2 - x1) * 0.55 : x2;
                const endY = s.lost ? y + 9 : y2;
                const c = colorOf(s);
                const sel = selected === i;
                const mx = (x1 + endX) / 2;
                return (
                    <g key={i} onClick={() => onSelect(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(i)} tabIndex={0} role="button" aria-label={`Segment ${i + 1}: ${segText(s)}${s.lost ? ", lost" : ""}`} style={{ cursor: "pointer" }}>
                        <rect x={8} y={rowY(i) - 3} width={W - 16} height={ROW} rx={8} fill={sel ? "#1e3a8a" : "transparent"} opacity={sel ? 0.7 : 1} />
                        <text x={12} y={y + 5} fill="#64748b" fontSize={11}>
                            {s.t}
                        </text>
                        <line x1={x1} y1={y} x2={endX} y2={endY} stroke={c} strokeWidth={sel ? 3.5 : 2.5} strokeDasharray={s.retrans ? "7 4" : undefined} markerEnd={s.lost ? undefined : "url(#arrow)"} />
                        {s.lost && (
                            <text x={endX} y={endY + 6} textAnchor="middle" fill="#f87171" fontSize={20} fontWeight={700}>
                                ✖
                            </text>
                        )}
                        <text x={mx} y={y - 3} textAnchor="middle" fill={c} fontSize={11.5} fontFamily="monospace" fontWeight={600}>
                            {segText(s)}
                            {s.retrans ? "  (again)" : ""}
                        </text>
                    </g>
                );
            })}
            <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
                    <path d="M0 0 L10 5 L0 10 z" fill="#cbd5e1" />
                </marker>
            </defs>
            {cs.map((c, i) => (
                <text key={`c${i}`} x={XC - 12} y={rowY(c.row) + (c.row >= n ? 8 : 20) + c.k * 12} textAnchor="end" fill="#fde68a" fontSize={11.5} fontWeight={700}>
                    {c.state}
                </text>
            ))}
            {ss.map((c, i) => (
                <text key={`s${i}`} x={XS + 12} y={rowY(c.row) + (c.row >= n ? 8 : 20) + c.k * 12} fill="#fde68a" fontSize={11.5} fontWeight={700}>
                    {c.state}
                </text>
            ))}
        </svg>
    );
}

const FLAG_HELP: Record<string, string> = { SYN: "SYN: open a connection (uses 1 sequence number)", ACK: "ACK: the ack number is valid", FIN: "FIN: I am done sending (uses 1 sequence number)", RST: "RST: reset, refuse or abort", PSH: "PSH: hand the data to the app now" };

export function SegDetail({ s }: { s: Seg | undefined }) {
    if (!s) return <p className="text-sm text-muted-foreground">Click an arrow to see what that segment says.</p>;
    return (
        <div className="space-y-1 rounded-xl bg-[#0f172a] p-3 text-[13px] text-[#e2e8f0]">
            <p className="font-mono font-bold">{segText(s)}</p>
            <p>{s.why}</p>
            <p className="text-[#94a3b8]">
                Sent at {s.t} ms, {s.lost ? "lost on the way (it never arrives)." : `arrives at ${s.arrives} ms.`} {s.retrans ? "This is a retransmission." : ""}
            </p>
            {s.len > 0 && (
                <p className="text-[#94a3b8]">
                    Carries bytes {s.seq} to {s.seq + s.len - 1} ({s.len} bytes).
                </p>
            )}
            <ul className="text-[12px] text-[#94a3b8]">
                {s.flags.map((f) => (
                    <li key={f}>{FLAG_HELP[f]}</li>
                ))}
            </ul>
        </div>
    );
}
