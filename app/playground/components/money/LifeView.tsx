"use client";

import { useMemo, useState } from "react";
import { money, toCents } from "../../money-manager/finance";
import type { LifeLevel, Verdict } from "../../money-manager/levels";
import { DEFAULT_PLAN, netIncome, simulate, startRecord, type LifeEvent, type Plan } from "../../money-manager/sim";
import { FlowBar, LineChart } from "./Charts";

const eventText = (e: LifeEvent, sym: string): string => {
    const m = (c: number) => money(c, sym);
    switch (e.kind) {
        case "car": return `🚗 The car needs a repair: ${m(e.amount)}.`;
        case "medical": return `🏥 A medical bill arrives: ${m(e.amount)}.`;
        case "disaster": return `🌊 A big loss: ${m(e.amount)}.`;
        case "bonus": return `🎉 A bonus of ${m(e.amount)} lands in your account.`;
        case "raise": return `📈 A raise of ${Math.round(e.amount * 100)}%.`;
        case "layoff": return `📦 The job ends. No pay for ${e.amount} months.`;
    }
};

function Slider({ label, value, min, max, step, onChange, sym, note }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; sym: string; note?: string }) {
    return (
        <label className="flex flex-col gap-1">
            <span className="flex items-baseline justify-between text-sm font-semibold">
                <span>{label}</span>
                <span className="font-mono">{money(toCents(value), sym, false)}</span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#22c55e]" aria-label={label} />
            {note && <span className="text-xs text-muted-foreground">{note}</span>}
        </label>
    );
}

export default function LifeView({ level, sym, onVerdict }: { level: LifeLevel; sym: string; onVerdict: (v: Verdict) => void }) {
    const sc = level.scenario;
    const [plans, setPlans] = useState<Plan[]>([]);
    const [draft, setDraft] = useState<Plan>(DEFAULT_PLAN);
    const [verdict, setVerdict] = useState<Verdict | null>(null);
    const history = useMemo(() => simulate(sc, plans), [sc, plans]);
    const start = useMemo(() => startRecord(sc), [sc]);
    const now = history.length ? history[history.length - 1] : start;
    const prev = history.length > 1 ? history[history.length - 2] : start;
    const done = plans.length >= sc.months;
    const uses = level.uses;
    const set = (o: Partial<Plan>) => setDraft((d) => ({ ...d, ...o }));

    function play(count: number) {
        const next = [...plans];
        for (let i = 0; i < count && next.length < sc.months; i++) next.push(draft);
        setPlans(next);
        if (next.length >= sc.months) {
            const v = level.check(simulate(sc, next));
            setVerdict(v);
            onVerdict(v);
        }
    }
    function undo() {
        setPlans(plans.slice(0, -1));
        setVerdict(null);
    }
    function restart() {
        setPlans([]);
        setVerdict(null);
        setDraft(DEFAULT_PLAN);
    }

    const net = netIncome(sc);
    const planned = sc.needs + draft.wants + (draft.insured ? sc.premium : 0) + draft.save + Math.max(0, draft.invest) + draft.extraDebt;
    const worth = [start.netWorth, ...history.map((r) => r.netWorth)].map((c) => c / 100);
    const debt = [start.card + start.loan, ...history.map((r) => r.card + r.loan)].map((c) => c / 100);
    const savings = [start.savings + start.cash, ...history.map((r) => r.savings + r.cash)].map((c) => c / 100);
    const invested = [start.invested, ...history.map((r) => r.invested)].map((c) => c / 100);
    const hasDebt = sc.card.balance > 0 || sc.loan.balance > 0 || history.some((r) => r.card > 0);
    const wantsD = draft.wants / 100;
    const cell = (label: string, value: number, bad = false) => (
        <div className="rounded-xl border-2 border-border bg-card px-3 py-2">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className={`font-mono text-base font-bold ${bad ? "text-[#b91c1c]" : ""}`}>{money(value, sym, false)}</p>
        </div>
    );

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
                <p className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-bold">
                    {done ? "Finished" : `Month ${plans.length + 1} of ${sc.months}`}
                </p>
                <p className="text-sm text-muted-foreground">Usual take-home pay: {money(net, sym, false)} a month (flat made-up tax).</p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {cell("Cash", now.cash)}
                {cell("Savings", now.savings)}
                {cell("Invested", now.invested)}
                {cell("Card debt", now.card, now.card > 0)}
                {cell("Loan", now.loan, now.loan > 0)}
                {cell("Net worth", now.netWorth, now.netWorth < 0)}
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <section className="card-pop flex flex-col gap-3 p-4" aria-label="Your plan for the month">
                    <h3 className="text-lg font-bold">{done ? "Your plan" : "Plan this month"}</h3>
                    <Slider label="Fun money (wants)" value={wantsD} min={0} max={2000} step={50} sym={sym} onChange={(v) => set({ wants: v * 100 })} />
                    {uses.includes("save") && <Slider label="Into savings" value={draft.save / 100} min={0} max={1500} step={50} sym={sym} onChange={(v) => set({ save: v * 100 })} />}
                    {uses.includes("invest") && <Slider label="Into the index fund (below 0 sells)" value={draft.invest / 100} min={sc.startInvest > 0 ? -20000 : 0} max={1500} step={sc.startInvest > 0 ? 50 : 10} sym={sym} onChange={(v) => set({ invest: v * 100 })} note={draft.invest < 0 ? "Selling turns a fall into a real loss." : sc.match.rate > 0 ? `Your employer adds ${Math.round(sc.match.rate * 100)}% of what you put in, up to ${Math.round(sc.match.cap * 100)}% of your gross pay.` : undefined} />}
                    {uses.includes("debt") && hasDebt && <Slider label="Extra payment on debt (on top of the minimum)" value={draft.extraDebt / 100} min={0} max={2000} step={50} sym={sym} onChange={(v) => set({ extraDebt: v * 100 })} />}
                    {uses.includes("insure") && (
                        <label className="flex items-center gap-2 text-sm font-semibold">
                            <input type="checkbox" checked={draft.insured} onChange={(e) => set({ insured: e.target.checked })} className="h-5 w-5 accent-[#22c55e]" />
                            Insurance ({money(sc.premium, sym, false)} a month). It pays most of a big bill.
                        </label>
                    )}
                    <p className="rounded-lg bg-muted/40 p-2 text-sm">
                        Needs {money(sc.needs, sym, false)} + your plan = <b>{money(planned, sym, false)}</b> of {money(net, sym, false)}.{" "}
                        {planned > net ? <span className="text-[#b45309]">That is more than you earn. The gap comes from cash, savings or the card.</span> : <span>{money(net - planned, sym, false)} is left over.</span>}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={done} onClick={() => play(1)} className="btn-chunky btn-chunky-primary">
                            ▶ Next month
                        </button>
                        <button type="button" disabled={done} onClick={() => play(sc.months - plans.length)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent disabled:opacity-40">
                            ⏩ Play to the end
                        </button>
                        <button type="button" disabled={plans.length === 0} onClick={undo} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent disabled:opacity-40">
                            ↩ Undo
                        </button>
                        <button type="button" disabled={plans.length === 0} onClick={restart} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent disabled:opacity-40">
                            🔄 Restart
                        </button>
                    </div>
                </section>
                <section className="card-pop flex flex-col gap-3 p-4" aria-live="polite">
                    <h3 className="text-lg font-bold">{history.length ? `Cash flow, month ${history.length}` : "Cash flow"}</h3>
                    {history.length === 0 && <p className="text-sm text-muted-foreground">Set your plan, then press Next month. The dashboard shows where the money went.</p>}
                    {history.length > 0 && (
                        <>
                            {now.events.map((e, i) => (
                                <p key={i} className="rounded-lg bg-[#f59e0b]/15 p-2 text-sm font-semibold">
                                    {eventText(e, sym)}
                                </p>
                            ))}
                            {now.match > 0 && <p className="rounded-lg bg-[#22c55e]/15 p-2 text-sm font-semibold">🎁 Employer match: {money(now.match, sym)} added.</p>}
                            {!now.employed && <p className="rounded-lg bg-[#ef4444]/10 p-2 text-sm font-semibold">No pay this month.</p>}
                            <FlowBar rec={now} prevCash={prev.cash} sym={sym} />
                            {(now.borrowed > 0 || now.fromSavings > 0) && (
                                <p className="rounded-lg bg-[#ef4444]/10 p-2 text-sm">
                                    {now.fromSavings > 0 && `Cash ran out, so ${money(now.fromSavings, sym)} came out of savings. `}
                                    {now.borrowed > 0 && `Then ${money(now.borrowed, sym)} went on the card at ${Math.round(sc.card.apr * 100)}% APR.`}
                                </p>
                            )}
                        </>
                    )}
                </section>
            </div>
            {history.length > 0 && (
                <div className="grid gap-4 md:grid-cols-2">
                    <LineChart spec={{ title: "Net worth", xLabel: "months", money: true, series: [{ name: "net worth", color: "#22c55e", values: worth }] }} sym={sym} />
                    <LineChart
                        spec={{
                            title: "Debt, savings and investments",
                            xLabel: "months",
                            money: true,
                            series: [
                                { name: "debt", color: "#ef4444", values: debt },
                                { name: "cash + savings", color: "#3b82f6", values: savings },
                                ...(sc.startInvest > 0 || invested.some((v) => v > 0) ? [{ name: "invested", color: "#a855f7", values: invested }] : []),
                            ],
                        }}
                        sym={sym}
                    />
                </div>
            )}
            {verdict && (
                <p className={`rounded-xl border-2 p-3 font-semibold ${verdict.ok ? "border-[#22c55e] bg-[#22c55e]/10" : "border-[#f59e0b] bg-[#f59e0b]/10"}`} role="status">
                    {verdict.ok ? "✅ " : "❌ "}
                    {verdict.why}
                    {!verdict.ok && " Press Restart or Undo and change your plan."}
                </p>
            )}
        </div>
    );
}
