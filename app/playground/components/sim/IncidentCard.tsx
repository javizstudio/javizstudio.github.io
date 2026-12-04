"use client";

import { fmtTime } from "./types";

/** What an incident needs for the card. Each game adds its own break, check and solve steps. */
export type SimIncident = { id: string; alert: string; severity: "SEV1" | "SEV2" | "SEV3"; hint: string; cause: string };

/** One on-call shift: a few incidents in a row, timed */
export type SimIncidentRun<I extends SimIncident = SimIncident> = {
    list: I[];
    round: number;
    startedAt: number;
    hint: boolean;
    /** Set once this round is resolved (or given up) */
    endedAt?: number;
    gaveUp?: boolean;
    results: { id: string; alert: string; seconds: number; hint: boolean; points: number; gaveUp: boolean }[];
    finished?: boolean;
};

/** The incident panel: the alert, a timer, hint and give-up buttons, and the shift results */
export function IncidentCard({
    run,
    nowMs,
    busy,
    settingUp,
    onHint,
    onGiveUp,
    onNext,
    onAgain,
    onLeave,
}: {
    run: SimIncidentRun;
    nowMs: number;
    busy: boolean;
    /** Shown while the next incident is being set up, e.g. "setting up the cluster" */
    settingUp: string;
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
                <h2 className="text-xl font-bold">🏁 Shift over: {total} points</h2>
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
                    <button type="button" disabled={busy} onClick={onAgain} className="btn-chunky btn-chunky-primary !py-1.5">
                        🚨 New shift
                    </button>
                    <button type="button" disabled={busy} onClick={onLeave} className="btn-chunky btn-chunky-sunny !py-1.5">
                        ↩ Back to course
                    </button>
                </div>
            </section>
        );
    }
    const inc = run.list[run.round];
    const seconds = Math.max(0, Math.round(((run.endedAt ?? nowMs) - run.startedAt) / 1000));
    const last = run.results[run.results.length - 1];
    return (
        <section className="card-pop shrink-0 border-[#dc2626] p-4 lg:max-h-[45%] lg:overflow-y-auto" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-[#b91c1c]">
                    🚨 Incident {run.round + 1}/{run.list.length} · {inc.severity}
                </p>
                <p className="font-mono text-sm font-bold">
                    ⏱ {fmtTime(seconds)} · {total} pts
                </p>
            </div>
            <p className="mt-2 rounded-xl bg-[#fee2e2] px-3 py-2 font-semibold text-[#7f1d1d]">📟 {inc.alert}</p>
            {busy && <p className="mt-2 text-sm">Paging you… {settingUp}.</p>}
            {!run.endedAt ? (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                    {run.hint ? (
                        <p className="w-full rounded-xl bg-background px-3 py-2 text-sm">💡 {inc.hint}</p>
                    ) : (
                        <button type="button" onClick={onHint} className="text-sm font-semibold text-primary hover:underline">
                            💡 Hint (−30 points)
                        </button>
                    )}
                    <button type="button" onClick={onGiveUp} className="text-sm font-semibold text-muted-foreground hover:underline">
                        🏳 Give up and show the cause
                    </button>
                    <span className="text-xs text-muted-foreground">It&apos;s checked automatically once fixed.</span>
                </div>
            ) : (
                <div className="mt-3">
                    <p className="font-bold">{run.gaveUp ? "🏳 The cause" : `✅ Resolved in ${fmtTime(last?.seconds ?? seconds)} · +${last?.points ?? 0} points`}</p>
                    <p className="mt-1 text-sm">{inc.cause}</p>
                    <button type="button" onClick={onNext} className="btn-chunky btn-chunky-primary mt-3 w-full !py-1.5">
                        {run.round + 1 >= run.list.length ? "🏁 See the results" : "Next incident →"}
                    </button>
                </div>
            )}
        </section>
    );
}
