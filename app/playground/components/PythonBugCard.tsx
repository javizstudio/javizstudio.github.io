"use client";

import { fmtTime, type SimIncidentRun } from "./sim";
import type { Bug } from "../python-captain/bugs";

/** The bug-hunt panel: the bug report, a timer, hint and give-up buttons, and the results of the round. */
export function PythonBugCard({
    run,
    nowMs,
    onHint,
    onGiveUp,
    onNext,
    onAgain,
    onLeave,
}: {
    run: SimIncidentRun<Bug>;
    nowMs: number;
    onHint: () => void;
    onGiveUp: () => void;
    onNext: () => void;
    onAgain: () => void;
    onLeave: () => void;
}) {
    const total = run.results.reduce((n, r) => n + r.points, 0);
    if (run.finished) {
        return (
            <section className="card-pop shrink-0 p-4 lg:max-h-[45%] lg:overflow-y-auto" aria-live="polite">
                <h2 className="text-xl font-bold">🏁 Bug hunt over: {total} points</h2>
                <ol className="mt-2 space-y-1 text-sm">
                    {run.results.map((r, i) => (
                        <li key={r.id}>
                            {r.gaveUp ? "🏳" : "✅"} {i + 1}. {r.alert.slice(0, 80)}
                            {r.alert.length > 80 ? "…" : ""} · {fmtTime(r.seconds)}
                            {r.hint ? " · hint" : ""} · <strong>{r.points}</strong>
                        </li>
                    ))}
                </ol>
                <div className="mt-3 flex gap-2">
                    <button type="button" onClick={onAgain} className="btn-chunky btn-chunky-primary !py-1.5">
                        🐛 New hunt
                    </button>
                    <button type="button" onClick={onLeave} className="btn-chunky btn-chunky-sunny !py-1.5">
                        ↩ Back to course
                    </button>
                </div>
            </section>
        );
    }
    const bug = run.list[run.round];
    const seconds = Math.max(0, Math.round(((run.endedAt ?? nowMs) - run.startedAt) / 1000));
    const last = run.results[run.results.length - 1];
    return (
        <section className="card-pop shrink-0 border-[#dc2626] p-4 lg:max-h-[45%] lg:overflow-y-auto" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-[#b91c1c]">
                    🐛 Bug {run.round + 1}/{run.list.length} · {bug.severity}
                </p>
                <p className="font-mono text-sm font-bold">
                    ⏱ {fmtTime(seconds)} · {total} pts
                </p>
            </div>
            <p className="mt-2 rounded-xl bg-[#fee2e2] px-3 py-2 font-semibold text-[#7f1d1d]">📟 {bug.alert}</p>
            {bug.stdin && <p className="mt-2 text-xs text-muted-foreground">When the program calls input(), the game types {bug.stdin.map((s) => JSON.stringify(s)).join(", ")} for you.</p>}
            {!run.endedAt ? (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                    {run.hint ? (
                        <p className="w-full rounded-xl bg-background px-3 py-2 text-sm">💡 {bug.hint}</p>
                    ) : (
                        <button type="button" onClick={onHint} className="text-sm font-semibold text-primary hover:underline">
                            💡 Hint (−30 points)
                        </button>
                    )}
                    <button type="button" onClick={onGiveUp} className="text-sm font-semibold text-muted-foreground hover:underline">
                        🏳 Give up and show the fix
                    </button>
                    <span className="text-xs text-muted-foreground">Fix the code, then press ▶ Run &amp; check.</span>
                </div>
            ) : (
                <div className="mt-3">
                    <p className="font-bold">{run.gaveUp ? "🏳 The cause" : `✅ Fixed in ${fmtTime(last?.seconds ?? seconds)} · +${last?.points ?? 0} points`}</p>
                    <p className="mt-1 text-sm">{bug.cause}</p>
                    <button type="button" onClick={onNext} className="btn-chunky btn-chunky-primary mt-3 w-full !py-1.5">
                        {run.round + 1 >= run.list.length ? "🏁 See the results" : "Next bug →"}
                    </button>
                </div>
            )}
        </section>
    );
}
