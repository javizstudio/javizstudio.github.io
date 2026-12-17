"use client";

import { useState } from "react";
import { buildPivot, CF_COLORS, type Agg, type Book, type CfRule, type ChartType } from "../../sheet-school/book";
import { addr, parseRange, rectStr } from "../../sheet-school/refs";
import { ChartView } from "./ChartView";
import { selRect, type Mutate, type Sel } from "./Grid";

type Tab = "chart" | "pivot" | "rules" | "filter";

const field = "rounded-lg border-2 border-border bg-card px-2 py-1 text-sm";
const btn = "rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent disabled:opacity-40";

function headersOf(book: Book, range: string): string[] {
    const g = parseRange(range);
    if (!g) return [];
    return Array.from({ length: g.c2 - g.c1 + 1 }, (_, i) => book.sheet.headerOf(g.c1 + i, g.r1));
}

function ChartTab({ book, mutate, sel }: { book: Book; mutate: Mutate; sel: Sel }) {
    const [type, setType] = useState<ChartType>("column");
    const [range, setRange] = useState<string | null>(null);
    const [msg, setMsg] = useState<string | null>(null);
    const shownRange = range ?? rectStr(selRect(sel));
    return (
        <div className="space-y-2">
            <p className="text-sm">Select the labels and numbers, with the header row, then make a chart.</p>
            <div className="flex flex-wrap items-center gap-2">
                {(["column", "line", "pie"] as const).map((t) => (
                    <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)} className={`${btn} ${type === t ? "bg-sunny/50" : ""}`}>
                        {t === "column" ? "📊 Column" : t === "line" ? "📈 Line" : "🥧 Pie"}
                    </button>
                ))}
                <label className="flex items-center gap-1 text-sm">
                    Range
                    <input value={shownRange} onChange={(e) => setRange(e.target.value)} className={`${field} w-28 font-mono`} aria-label="Chart range" />
                </label>
                <button type="button" className={btn} onClick={() => setMsg(mutate((b) => b.setChart(type, shownRange)))}>
                    Make chart
                </button>
                {book.chart && (
                    <button type="button" className={btn} onClick={() => mutate((b) => void (b.chart = null))}>
                        Remove
                    </button>
                )}
            </div>
            {msg && <p className="text-sm text-[#b45309]">⚠ {msg}</p>}
            {book.chart && (
                <div>
                    <p className="text-xs text-muted-foreground">
                        {book.chart.type} chart of {book.chart.range}
                    </p>
                    <ChartView sheet={book.sheet} spec={book.chart} />
                </div>
            )}
        </div>
    );
}

function PivotTab({ book, mutate, sel }: { book: Book; mutate: Mutate; sel: Sel }) {
    const guess = rectStr(book.sheet.region(sel.f.c, sel.f.r));
    const p = book.pivot;
    const source = p?.source ?? guess;
    const heads = headersOf(book, source);
    const update = (patch: Partial<NonNullable<Book["pivot"]>>) =>
        mutate((b) => {
            const cur = b.pivot ?? { source: guess, row: "", value: "", agg: "sum" as Agg };
            const next = { ...cur, ...patch };
            if (next.col === "") delete next.col;
            b.pivot = next;
        });
    const result = p ? buildPivot(book.sheet, p) : null;
    const sel2 = (label: string, value: string, onChange: (v: string) => void, none: string) => (
        <label className="flex flex-col text-xs font-semibold">
            {label}
            <select value={value} onChange={(e) => onChange(e.target.value)} className={`${field} font-normal`}>
                <option value="">{none}</option>
                {heads.map((h) => (
                    <option key={h} value={h}>
                        {h}
                    </option>
                ))}
            </select>
        </label>
    );
    return (
        <div className="space-y-2">
            <p className="text-sm">Pick a source range with a header row, then choose the fields.</p>
            <div className="flex flex-wrap items-end gap-2">
                <label className="flex flex-col text-xs font-semibold">
                    Source
                    <input value={source} onChange={(e) => update({ source: e.target.value.toUpperCase() })} className={`${field} w-24 font-mono font-normal`} aria-label="Pivot source range" />
                </label>
                {sel2("Rows", p?.row ?? "", (v) => update({ row: v }), "(choose)")}
                {sel2("Columns", p?.col ?? "", (v) => update({ col: v }), "(none)")}
                {sel2("Values", p?.value ?? "", (v) => update({ value: v }), "(choose)")}
                <label className="flex flex-col text-xs font-semibold">
                    Summarise
                    <select value={p?.agg ?? "sum"} onChange={(e) => update({ agg: e.target.value as Agg })} className={`${field} font-normal`}>
                        <option value="sum">Sum</option>
                        <option value="count">Count</option>
                        <option value="average">Average</option>
                    </select>
                </label>
                {p && (
                    <button type="button" className={btn} onClick={() => mutate((b) => void (b.pivot = null))}>
                        Remove
                    </button>
                )}
            </div>
            {result?.error && <p className="text-sm text-[#b45309]">⚠ {result.error}</p>}
            {result && !result.error && (
                <div className="overflow-auto rounded-xl border-2 border-border">
                    <table className="w-full border-collapse text-sm" aria-label="Pivot table">
                        <thead className="bg-[#dbeafe] text-[#0f172a]">
                            <tr>
                                {result.header.map((h, i) => (
                                    <th key={i} className={`border border-[#cbd5e1] px-2 py-1 ${i ? "text-right" : "text-left"}`}>
                                        {h}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="bg-white text-[#0f172a]">
                            {[...result.rows, result.total].map((r, i, all) => (
                                <tr key={i} className={i === all.length - 1 ? "bg-[#f1f5f9] font-bold" : ""}>
                                    {r.map((x, j) => (
                                        <td key={j} className={`border border-[#e2e8f0] px-2 py-0.5 ${j ? "text-right" : ""}`}>
                                            {typeof x === "number" ? String(Math.round(x * 100) / 100) : x}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

function RulesTab({ book, mutate, sel }: { book: Book; mutate: Mutate; sel: Sel }) {
    const [kind, setKind] = useState<"gt" | "lt" | "equals" | "scale">("gt");
    const [value, setValue] = useState("500");
    const [range, setRange] = useState<string | null>(null);
    const [color, setColor] = useState<keyof typeof CF_COLORS>("red");
    const [dvRange, setDvRange] = useState<string | null>(null);
    const [dvList, setDvList] = useState("Open, Done, Waiting");
    const [msg, setMsg] = useState<string | null>(null);
    const here = rectStr(selRect(sel));
    const r1 = range ?? here;
    const r2 = dvRange ?? here;
    const describe = (r: CfRule) => (r.kind === "scale" ? `${r.range}: colour scale` : r.kind === "equals" ? `${r.range}: equals "${r.text}"` : `${r.range}: ${r.kind === "gt" ? "greater than" : "less than"} ${r.value}`);
    return (
        <div className="space-y-3">
            <div>
                <p className="text-sm font-bold">🎨 Conditional formatting</p>
                <div className="mt-1 flex flex-wrap items-end gap-2">
                    <label className="flex flex-col text-xs font-semibold">
                        Rule
                        <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className={`${field} font-normal`}>
                            <option value="gt">Greater than</option>
                            <option value="lt">Less than</option>
                            <option value="equals">Text equals</option>
                            <option value="scale">Colour scale</option>
                        </select>
                    </label>
                    {kind !== "scale" && (
                        <label className="flex flex-col text-xs font-semibold">
                            Value
                            <input value={value} onChange={(e) => setValue(e.target.value)} className={`${field} w-24 font-normal`} aria-label="Rule value" />
                        </label>
                    )}
                    <label className="flex flex-col text-xs font-semibold">
                        Range
                        <input value={r1} onChange={(e) => setRange(e.target.value)} className={`${field} w-24 font-mono font-normal`} aria-label="Rule range" />
                    </label>
                    {kind !== "scale" && (
                        <label className="flex flex-col text-xs font-semibold">
                            Colour
                            <select value={color} onChange={(e) => setColor(e.target.value as keyof typeof CF_COLORS)} className={`${field} font-normal`}>
                                {Object.keys(CF_COLORS).map((c) => (
                                    <option key={c}>{c}</option>
                                ))}
                            </select>
                        </label>
                    )}
                    <button
                        type="button"
                        className={btn}
                        onClick={() => {
                            const g = parseRange(r1);
                            const num = Number(value);
                            if (!g) return setMsg("Type a range like B2:B11.");
                            if ((kind === "gt" || kind === "lt") && (value.trim() === "" || Number.isNaN(num))) return setMsg("The value must be a number.");
                            setMsg(null);
                            const rule: CfRule = kind === "scale" ? { kind, range: rectStr(g), low: "#f8696b", high: "#63be7b" } : kind === "equals" ? { kind, range: rectStr(g), text: value, color: CF_COLORS[color] } : { kind, range: rectStr(g), value: num, color: CF_COLORS[color] };
                            mutate((b) => void b.cf.push(rule));
                        }}
                    >
                        Add rule
                    </button>
                </div>
                <ul className="mt-1 space-y-1 text-sm">
                    {book.cf.map((r, i) => (
                        <li key={i} className="flex items-center gap-2">
                            <span>{describe(r)}</span>
                            <button type="button" className="text-xs underline" onClick={() => mutate((b) => void b.cf.splice(i, 1))}>
                                remove
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
            <div>
                <p className="text-sm font-bold">🔒 Data validation (drop-down list)</p>
                <div className="mt-1 flex flex-wrap items-end gap-2">
                    <label className="flex flex-col text-xs font-semibold">
                        Range
                        <input value={r2} onChange={(e) => setDvRange(e.target.value)} className={`${field} w-24 font-mono font-normal`} aria-label="Validation range" />
                    </label>
                    <label className="flex flex-col text-xs font-semibold">
                        Allowed words, separated by commas
                        <input value={dvList} onChange={(e) => setDvList(e.target.value)} className={`${field} w-56 font-normal`} aria-label="Allowed words" />
                    </label>
                    <button
                        type="button"
                        className={btn}
                        onClick={() => {
                            const g = parseRange(r2);
                            const list = dvList.split(",").map((x) => x.trim()).filter(Boolean);
                            if (!g || !list.length) return setMsg("Type a range and at least one word.");
                            setMsg(null);
                            mutate((b) => void b.dv.push({ range: rectStr(g), list }));
                        }}
                    >
                        Add list
                    </button>
                </div>
                <ul className="mt-1 space-y-1 text-sm">
                    {book.dv.map((r, i) => (
                        <li key={i} className="flex items-center gap-2">
                            <span>
                                {r.range}: {r.list.join(", ")}
                            </span>
                            <button type="button" className="text-xs underline" onClick={() => mutate((b) => void b.dv.splice(i, 1))}>
                                remove
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
            {msg && <p className="text-sm text-[#b45309]">⚠ {msg}</p>}
        </div>
    );
}

function FilterTab({ book, mutate, sel }: { book: Book; mutate: Mutate; sel: Sel }) {
    const range = rectStr(book.sheet.region(sel.f.c, sel.f.r));
    const heads = headersOf(book, range);
    const [col, setCol] = useState(0);
    const [crit, setCrit] = useState("");
    const g = parseRange(range);
    return (
        <div className="space-y-2">
            <p className="text-sm">
                Filter the table <span className="font-mono">{range}</span>. Rows that do not match are hidden, not deleted. Try North, or &gt;300.
            </p>
            <div className="flex flex-wrap items-end gap-2">
                <label className="flex flex-col text-xs font-semibold">
                    Column
                    <select value={Math.min(col, Math.max(0, heads.length - 1))} onChange={(e) => setCol(Number(e.target.value))} className={`${field} font-normal`}>
                        {heads.map((h, i) => (
                            <option key={i} value={i}>
                                {h}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="flex flex-col text-xs font-semibold">
                    Shows rows that match
                    <input value={crit} onChange={(e) => setCrit(e.target.value)} className={`${field} w-32 font-normal`} aria-label="Filter criteria" />
                </label>
                <button type="button" className={btn} disabled={!g || g.r2 <= g.r1} onClick={() => mutate((b) => b.filter(range, Math.min(col, heads.length - 1), crit))}>
                    Apply
                </button>
                <button
                    type="button"
                    className={btn}
                    onClick={() => {
                        setCrit("");
                        mutate((b) => void (b.filters = []));
                    }}
                >
                    Clear all
                </button>
            </div>
            <ul className="text-sm">
                {book.filters.map((f, i) => (
                    <li key={i}>
                        🔍 {f.range}: column {addr(parseRange(f.range)!.c1 + f.col, 0).replace(/\d+/, "")} matches “{f.crit}”
                    </li>
                ))}
            </ul>
        </div>
    );
}

export function ToolPanels({ book, mutate, sel, tab, setTab }: { book: Book; mutate: Mutate; sel: Sel; tab: Tab; setTab: (t: Tab) => void }) {
    const tabs: [Tab, string][] = [
        ["chart", "📈 Chart"],
        ["pivot", "🧮 Pivot"],
        ["rules", "🎨 Rules"],
        ["filter", "🔍 Filter"],
    ];
    return (
        <section aria-label="Tools" className="card-pop p-3">
            <div role="tablist" className="mb-2 flex flex-wrap gap-1.5">
                {tabs.map(([t, label]) => (
                    <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full px-3 py-1 text-sm font-semibold ${tab === t ? "bg-primary text-primary-foreground" : "border-2 border-border hover:bg-accent"}`}>
                        {label}
                    </button>
                ))}
            </div>
            {tab === "chart" && <ChartTab book={book} mutate={mutate} sel={sel} />}
            {tab === "pivot" && <PivotTab book={book} mutate={mutate} sel={sel} />}
            {tab === "rules" && <RulesTab book={book} mutate={mutate} sel={sel} />}
            {tab === "filter" && <FilterTab book={book} mutate={mutate} sel={sel} />}
        </section>
    );
}

export type { Tab };
