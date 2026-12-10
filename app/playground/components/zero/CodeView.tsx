"use client";

import { useEffect, useRef } from "react";

export type ViewLine = { n: number; text: string; tag: "given" | "yours" | "call" };

/** The program as a list of lines. The line being run is highlighted, an error line is red. */
export function CodeView({ lines, current, errorLine }: { lines: ViewLine[]; current: number | null; errorLine: number | null }) {
    const box = useRef<HTMLOListElement>(null);
    useEffect(() => {
        const el = box.current?.querySelector('[data-current="true"]') as HTMLElement | null;
        const parent = box.current?.parentElement;
        if (!el || !parent) return;
        const top = el.offsetTop - parent.offsetTop;
        if (top < parent.scrollTop || top + el.offsetHeight > parent.scrollTop + parent.clientHeight) parent.scrollTo({ top: Math.max(0, top - 40), behavior: "smooth" });
    }, [current]);
    return (
        <div className="max-h-72 min-h-40 flex-1 overflow-auto rounded-xl border border-[#334155] bg-[#0b1220] py-2 font-mono text-[13.5px] leading-relaxed" role="group" aria-label="Your program, line by line">
            <ol ref={box}>
                {lines.map((l, i) => {
                    const isCur = current === l.n && !(errorLine === l.n);
                    const isErr = errorLine === l.n;
                    return (
                        <li key={i} data-current={isCur || isErr ? "true" : "false"} className={`flex gap-2 px-2 ${isErr ? "bg-[#7f1d1d] text-white" : isCur ? "bg-[#facc15] text-[#0f172a]" : l.tag === "yours" ? "" : "text-[#64748b]"}`} aria-current={isCur ? "step" : undefined}>
                            <span aria-hidden="true" className="w-5 shrink-0 select-none text-right text-[11px] leading-[1.9] opacity-70">
                                {l.tag === "given" ? "" : l.n}
                            </span>
                            <span aria-hidden="true" className="w-3 shrink-0 select-none">
                                {isErr ? "✖" : isCur ? "▶" : ""}
                            </span>
                            <pre className="min-w-0 flex-1 whitespace-pre-wrap break-words">{l.text || " "}</pre>
                            {l.tag !== "yours" && <span className="shrink-0 self-center text-[10px] uppercase tracking-wide opacity-60">{l.tag === "given" ? "given" : "test call"}</span>}
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}
