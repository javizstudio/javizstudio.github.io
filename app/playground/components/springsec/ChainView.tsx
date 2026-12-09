"use client";

import type { Step, StepState } from "../../spring-security-lab/engine";

const ROW = 40;
const TOP = 12;
const W = 640;
const COLORS: Record<StepState, string> = { pass: "#22c55e", act: "#3b82f6", stop: "#ef4444", off: "#64748b", unreached: "#334155" };
const LABEL: Record<StepState, string> = { pass: "passed", act: "did something", stop: "ended the request here", off: "not in this chain", unreached: "never reached" };

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function Glyph({ state, cx, cy }: { state: StepState; cx: number; cy: number }) {
    const c = COLORS[state];
    if (state === "stop")
        return (
            <g>
                <circle cx={cx} cy={cy} r={11} fill={c} />
                <path d={`M${cx - 4.5} ${cy - 4.5} L${cx + 4.5} ${cy + 4.5} M${cx + 4.5} ${cy - 4.5} L${cx - 4.5} ${cy + 4.5}`} stroke="#fff" strokeWidth={2.4} strokeLinecap="round" fill="none" />
            </g>
        );
    if (state === "pass" || state === "act")
        return (
            <g>
                <circle cx={cx} cy={cy} r={11} fill={c} />
                <path d={`M${cx - 5} ${cy} L${cx - 1.5} ${cy + 4} L${cx + 5.5} ${cy - 4}`} stroke="#fff" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                {state === "act" && <circle cx={cx} cy={cy} r={14} fill="none" stroke={c} strokeWidth={1.5} />}
            </g>
        );
    return (
        <g>
            <circle cx={cx} cy={cy} r={10} fill="none" stroke={c} strokeWidth={2} strokeDasharray={state === "off" ? "3 3" : undefined} />
            {state === "off" && <path d={`M${cx - 4} ${cy} L${cx + 4} ${cy}`} stroke={c} strokeWidth={2} strokeLinecap="round" />}
        </g>
    );
}

/** The filter chain as a vertical pipeline. Each row is a filter; click one to read what it did. */
export default function ChainView({ steps, stoppedAt, selected, onSelect }: { steps: Step[]; stoppedAt: string | null; selected: string | null; onSelect: (filter: string) => void }) {
    const H = TOP + steps.length * ROW + 8;
    const sel = steps.find((s) => s.filter === selected) ?? steps.find((s) => s.filter === stoppedAt) ?? null;
    return (
        <div>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="The filter chain. Each row is one filter and shows what it did with the request.">
                <rect x={0} y={0} width={W} height={H} rx={14} fill="#0f172a" />
                {steps.map((s, i) => {
                    const y = TOP + i * ROW;
                    const cy = y + ROW / 2;
                    const isStop = s.filter === stoppedAt;
                    const isSel = s.filter === sel?.filter;
                    return (
                        <g
                            key={s.filter}
                            role="button"
                            tabIndex={0}
                            aria-label={`${s.filter}: ${LABEL[s.state]}. ${s.note}`}
                            onClick={() => onSelect(s.filter)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    onSelect(s.filter);
                                }
                            }}
                            className="cursor-pointer outline-none"
                        >
                            <rect x={6} y={y + 1} width={W - 12} height={ROW - 2} rx={9} fill={isStop ? "#3b1d2a" : isSel ? "#1e293b" : "transparent"} stroke={isSel ? "#60a5fa" : "none"} strokeWidth={1.5} />
                            {i < steps.length - 1 && <line x1={26} y1={cy + 12} x2={26} y2={cy + ROW - 12} stroke="#334155" strokeWidth={2} />}
                            <Glyph state={s.state} cx={26} cy={cy} />
                            <text x={50} y={cy - 2} fontFamily="ui-monospace, Menlo, Consolas, monospace" fontSize={13.5} fontWeight={700} fill={s.state === "unreached" || s.state === "off" ? "#94a3b8" : "#e2e8f0"}>
                                {s.filter === "Controller" ? "DispatcherServlet → Controller" : s.filter}
                            </text>
                            <text x={50} y={cy + 13} fontFamily="ui-sans-serif, system-ui, sans-serif" fontSize={11.5} fill={s.state === "stop" ? "#fca5a5" : "#94a3b8"}>
                                {clip(s.note, 92)}
                            </text>
                        </g>
                    );
                })}
            </svg>
            {sel && (
                <p className="mt-2 rounded-xl border border-[#334155] bg-[#111c33] px-3 py-2 text-[13px] text-[#e2e8f0]" aria-live="polite">
                    <strong className="font-mono text-[#93c5fd]">{sel.filter}</strong> <span className="text-[#94a3b8]">({LABEL[sel.state]})</span>
                    <br />
                    {sel.note}
                </p>
            )}
        </div>
    );
}
