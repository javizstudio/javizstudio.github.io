"use client";

import type { Frame, Lane, LogEntry, RowShown, Val } from "../../jpa-lab/engine";
import { LANE_STYLE } from "./Timeline";

const KIND: Record<LogEntry["kind"], string> = {
    sql: "text-[#93c5fd]",
    info: "text-[#94a3b8]",
    wait: "text-[#fde68a]",
    commit: "text-[#86efac]",
    rollback: "text-[#fdba74]",
    err: "text-[#fca5a5]",
    skip: "text-[#64748b] italic",
    warn: "text-[#fbbf24]",
};

const show = (v: Val | undefined) => (v === null || v === undefined ? "NULL" : String(v));

/** The SQL log of each lane up to the current frame. The newest lines are marked. */
export function LaneLogs({ frames, upto, lanes, jpa }: { frames: Frame[]; upto: number; lanes: Lane[]; jpa: boolean }) {
    return (
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(0, 1fr))` }}>
            {lanes.map((l) => {
                const lines: { e: LogEntry; fresh: boolean }[] = [];
                frames.slice(0, upto + 1).forEach((f, i) => f.log.filter((e) => e.lane === l).forEach((e) => lines.push({ e, fresh: i === upto })));
                const st = LANE_STYLE[l];
                return (
                    <section key={l} aria-label={`${st.name} log`} className="flex min-h-40 min-w-0 flex-col overflow-hidden rounded-xl border-2 border-[#1e293b] bg-[#0f172a]">
                        <h3 className={`px-2 py-0.5 text-xs font-bold ${st.bg} ${st.text}`}>{st.name} · SQL log</h3>
                        <div className="max-h-72 flex-1 space-y-1 overflow-auto p-2 font-mono text-[11.5px] leading-snug">
                            {lines.length === 0 && <p className="text-[#475569]">nothing yet</p>}
                            {lines.map(({ e, fresh }, i) => (
                                <p key={i} className={`break-words ${KIND[e.kind]} ${fresh ? "rounded bg-[#1e293b]" : ""}`}>
                                    {e.kind === "sql" ? (jpa ? "Hibernate: " : "SQL: ") : ""}
                                    {e.text}
                                    {e.params && <span className="block text-[10.5px] text-[#64748b]">? = {e.params}</span>}
                                </p>
                            ))}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}

function Cell({ committed, pending, col }: { committed: Val | undefined; pending: { lane: Lane; v: Val | undefined } | null; col: string }) {
    const changed = pending && pending.v !== committed;
    return (
        <td className="border-b border-[#1e293b] px-2 py-0.5" title={col}>
            <span className={changed ? "text-[#64748b] line-through" : ""}>{show(committed)}</span>
            {changed && (
                <span className="ml-1 rounded bg-[#78350f] px-1 text-[#fde68a]" title={`Uncommitted value from lane ${pending.lane}`}>
                    {show(pending.v)}
                </span>
            )}
        </td>
    );
}

/** The rows of every table: committed values, and uncommitted changes marked with the lane that made them. */
export function TableView({ frame }: { frame: Frame }) {
    return (
        <div className="space-y-2" aria-label="Tables">
            {Object.entries(frame.tables).map(([name, rows]) => {
                const cols = Array.from(new Set(rows.flatMap((r: RowShown) => [...Object.keys(r.committed ?? {}), ...Object.keys(r.pending?.row ?? {})])));
                const ordered = ["id", ...cols.filter((c) => c !== "id")];
                return (
                    <div key={name} className="overflow-auto rounded-xl border border-[#334155] bg-[#0f172a]">
                        <p className="bg-[#1e293b] px-2 py-0.5 font-mono text-xs font-semibold text-[#93c5fd]">{name}</p>
                        <table className="w-full border-collapse font-mono text-[12px] text-[#e2e8f0]">
                            <thead>
                                <tr className="text-left text-[#94a3b8]">
                                    {ordered.map((c) => (
                                        <th key={c} className="px-2 py-0.5 font-semibold">
                                            {c}
                                        </th>
                                    ))}
                                    <th className="px-2 py-0.5 font-semibold">state</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.length === 0 && (
                                    <tr>
                                        <td colSpan={ordered.length + 1} className="px-2 py-1 text-[#64748b]">
                                            (empty)
                                        </td>
                                    </tr>
                                )}
                                {rows.map((r) => (
                                    <tr key={r.id} className={r.pending ? "bg-[#1c1917]" : ""}>
                                        {ordered.map((c) => (
                                            <Cell key={c} col={c} committed={r.committed?.[c]} pending={r.pending ? { lane: r.pending.lane, v: r.pending.row ? r.pending.row[c] : null } : null} />
                                        ))}
                                        <td className="border-b border-[#1e293b] px-2 py-0.5 text-[11px]">
                                            {!r.pending && <span className="text-[#86efac]">committed</span>}
                                            {r.pending && !r.committed && <span className="text-[#fde68a]">new, uncommitted ({r.pending.lane})</span>}
                                            {r.pending && r.committed && !r.pending.row && <span className="text-[#fdba74]">deleted, uncommitted ({r.pending.lane})</span>}
                                            {r.pending && r.committed && r.pending.row && <span className="text-[#fde68a]">changed, uncommitted ({r.pending.lane})</span>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                );
            })}
        </div>
    );
}

/** Who holds which lock and who waits. */
export function LockView({ frame, lanes }: { frame: Frame; lanes: Lane[] }) {
    return (
        <div className="rounded-xl border border-[#334155] bg-[#0f172a] p-2 font-mono text-[12px] text-[#e2e8f0]" aria-label="Locks">
            <p className="mb-1 text-xs font-semibold text-[#93c5fd]">🔒 Locks</p>
            {frame.locks.length === 0 && <p className="text-[#64748b]">no locks held</p>}
            <ul className="space-y-0.5">
                {frame.locks.map((l, i) => (
                    <li key={i}>
                        <span className={`mr-1 rounded px-1 ${LANE_STYLE[l.holder].bg} ${LANE_STYLE[l.holder].text}`}>{l.holder}</span>
                        holds {l.mode === "X" ? "an exclusive (X)" : l.mode === "S" ? "a shared (S)" : "a gap lock (blocks inserts)"} lock on {l.table}
                        {l.id === "gap" ? "" : `#${l.id}`}
                    </li>
                ))}
            </ul>
            {lanes.map((l) =>
                frame.lanes[l].waitingFor.length ? (
                    <p key={l} className="mt-1 text-[#fde68a]">
                        ⏳ {l} is waiting for {frame.lanes[l].waitingFor.join(" and ")}
                    </p>
                ) : null,
            )}
        </div>
    );
}

export function LaneChips({ frame, lanes }: { frame: Frame; lanes: Lane[] }) {
    return (
        <div className="flex flex-wrap gap-2 text-xs">
            {lanes.map((l) => (
                <span key={l} className={`rounded-full border-2 px-2 py-0.5 font-semibold ${LANE_STYLE[l].bg} ${LANE_STYLE[l].text} ${LANE_STYLE[l].border}`}>
                    {l}: {frame.lanes[l].status} · {frame.lanes[l].sql} SQL
                </span>
            ))}
        </div>
    );
}
