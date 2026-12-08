"use client";

import { SLOW_API_FACTOR, SPIKE_X } from "../../system-design-lab/config";
import { fmtDowntime, downtimeSecondsPerYear } from "../../system-design-lab/avail";
import type { Report } from "../../system-design-lab/engine";
import type { Scenario } from "../../system-design-lab/graph";
import { fmtRps } from "./Board";

export const CHAOS: { key: string; icon: string; label: string; title: string; on: Scenario; isOn: (s: Scenario) => boolean }[] = [
    { key: "spike", icon: "⚡", label: `Traffic ×${SPIKE_X}`, title: "Ten times the traffic for a minute", on: { spike: SPIKE_X }, isOn: (s) => (s.spike ?? 1) > 1 },
    { key: "db", icon: "💥", label: "Database fails", title: "The SQL primary dies. A replica takes over if there is one.", on: { dbFail: true }, isOn: (s) => !!s.dbFail },
    { key: "region", icon: "🌍", label: "Region A down", title: "Everything in region A is lost", on: { regionDown: "A" }, isOn: (s) => !!s.regionDown },
    { key: "hot", icon: "🌟", label: "Celebrity key", title: "Half of all requests ask for one key", on: { hotKey: 0.5 }, isOn: (s) => (s.hotKey ?? 0) > 0 },
    { key: "slow", icon: "🐢", label: "Slow 3rd-party API", title: `The third-party API becomes ${SLOW_API_FACTOR} times slower`, on: { slowExternal: SLOW_API_FACTOR }, isOn: (s) => (s.slowExternal ?? 1) > 1 },
    { key: "cold", icon: "🧊", label: "Cache cold start", title: "The caches were just restarted and are empty", on: { coldCache: true }, isOn: (s) => !!s.coldCache },
];

export function ChaosBar({ scn, onToggle, running, onRun }: { scn: Scenario; onToggle: (key: string) => void; running: boolean; onRun: () => void }) {
    return (
        <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Traffic and chaos">
            <button type="button" onClick={onRun} aria-pressed={running} className={`rounded-full px-4 py-1 text-sm font-bold ${running ? "bg-[#fde68a] text-[#78350f]" : "bg-[#4ade80] text-[#0f172a]"}`}>
                {running ? "⏸ Pause traffic" : "▶ Run traffic"}
            </button>
            {CHAOS.map((c) => (
                <button key={c.key} type="button" title={c.title} aria-pressed={c.isOn(scn)} onClick={() => onToggle(c.key)} className={`rounded-full border-2 px-3 py-0.5 text-sm font-semibold ${c.isOn(scn) ? "border-[#f87171] bg-[#fee2e2] text-[#7f1d1d]" : "border-border bg-card hover:bg-accent"}`}>
                    {c.icon} {c.label}
                </button>
            ))}
        </div>
    );
}

const pct = (x: number, d = 1) => `${(x * 100).toFixed(x > 0 && x < 0.001 ? 2 : d)}%`;
const ms = (x: number) => (!Number.isFinite(x) ? "—" : x >= 1000 ? `${(x / 1000).toFixed(1)} s` : `${Math.round(x)} ms`);

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "warn" | "bad" }) {
    const c = tone === "bad" ? "text-[#b91c1c]" : tone === "warn" ? "text-[#b45309]" : tone === "good" ? "text-[#15803d]" : "";
    return (
        <div className="rounded-xl bg-background px-2 py-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{label}</p>
            <p className={`font-mono text-base font-bold leading-tight ${c}`}>{value}</p>
            {sub && <p className="text-[11px] leading-tight text-muted-foreground">{sub}</p>}
        </div>
    );
}

export function Metrics({ r, scn }: { r: Report; scn: Scenario }) {
    const down = downtimeSecondsPerYear(r.availability);
    return (
        <section className="card-pop p-3" aria-label="Live metrics" aria-live="polite">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                <Tile label="Throughput" value={`${fmtRps(r.throughputRps)}/s`} sub={`of ${fmtRps(r.offeredRps)}/s asked`} tone={r.offeredRps > 0 && r.throughputRps < r.offeredRps * 0.99 ? "warn" : "good"} />
                <Tile label="Errors" value={pct(r.errorRate)} sub={r.rejectedRate > 0 ? `${pct(r.rejectedRate, 0)} turned away (429)` : r.degradedRate > 0 ? `${pct(r.degradedRate, 0)} fallback answers` : "failed or timed out"} tone={r.errorRate > 0.05 ? "bad" : r.errorRate > 0.01 ? "warn" : "good"} />
                <Tile label="p50 latency" value={ms(r.p50Ms)} sub="about, from the model" />
                <Tile label="p99 latency" value={ms(r.p99Ms)} sub="about, a bit pessimistic" tone={r.p99Ms > 1000 ? "bad" : r.p99Ms > 300 ? "warn" : undefined} />
                <Tile label="Availability" value={pct(r.availability, 3)} sub={`${fmtDowntime(down)} down a year`} tone={r.availability >= 0.999 ? "good" : "warn"} />
                <Tile label="Cost" value={`$${Math.round(r.costMonthly).toLocaleString("en-US")}/mo`} sub="game prices" />
                {r.cacheHit !== null && <Tile label="Cache hit rate" value={pct(r.cacheHit, 0)} sub={r.staleReadRate > 0.0005 ? `${pct(r.staleReadRate)} stale reads` : "fresh"} tone={r.cacheHit < 0.5 ? "warn" : "good"} />}
                {r.cdnHit !== null && <Tile label="CDN hit rate" value={pct(r.cdnHit, 0)} />}
                {r.replicaLagMs !== null && <Tile label="Replica lag" value={ms(r.replicaLagMs)} sub={`${pct(r.rywViolationRate)} read-your-writes misses`} tone={r.rywViolationRate > 0.001 ? "warn" : "good"} />}
                {r.queue && <Tile label="Queue" value={r.queue.growthPerSec > 0 ? `+${fmtRps(r.queue.growthPerSec)}/s` : "keeps up"} sub={r.queue.growthPerSec > 0 ? `${fmtRps(r.queue.depthAfter60s)} waiting after 1 min${Number.isFinite(r.queue.drainSec) && r.queue.drainSec > 0 ? `, drains in ${Math.round(r.queue.drainSec)} s` : ""}` : `${fmtRps(r.queue.drainRate)}/s drain`} tone={r.queue.growthPerSec > 0 ? "warn" : "good"} />}
                {r.retryAmplification > 1.01 && <Tile label="Retry load" value={`×${r.retryAmplification.toFixed(2)}`} sub="on the third-party API" tone={r.retryAmplification > 1.6 ? "bad" : "warn"} />}
                {r.outageSec > 0 && <Tile label="Outage" value={r.outageSec >= 900 ? "until restored" : `${r.outageSec} s`} sub={r.dataLossWrites > 0 ? `${Math.round(r.dataLossWrites)} writes lost` : "no writes lost"} tone="bad" />}
                {r.sessionLoss > 0 && <Tile label="Logged out" value={pct(r.sessionLoss, 0)} sub="sessions live in server memory" tone="bad" />}
                {r.connRefusal > 0 && <Tile label="Refused connections" value={pct(r.connRefusal, 0)} sub="too many for the database" tone="bad" />}
                {r.duplicatesPerSec > 0 && <Tile label="Duplicates" value={`${r.duplicatesPerSec.toFixed(1)}/s`} sub="workers are not idempotent" tone="warn" />}
                {r.poisonBlocked && <Tile label="Poison message" value="can block" sub="no dead letter queue" tone="warn" />}
                {r.shardImbalance > 1.05 && <Tile label="Busiest shard" value={`${r.shardImbalance.toFixed(1)}× avg`} tone={r.shardImbalance > 1.5 ? "bad" : "warn"} />}
                {!r.persisted && <Tile label="Writes stored?" value="no" sub="no database on the path" tone="warn" />}
            </div>
            {r.problems.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm text-[#7f1d1d]">
                    {r.problems.map((p) => (
                        <li key={p}>⚠ {p}</li>
                    ))}
                </ul>
            )}
            <p className="mt-2 text-[11px] text-muted-foreground">
                {Object.keys(scn).length > 0 ? "A chaos button is on. " : ""}Capacities, latencies and prices are illustrative game values, not vendor numbers. Percentiles are approximate (they come from a queueing model, not real traffic).
            </p>
        </section>
    );
}
