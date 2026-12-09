"use client";

import { useEffect, useRef, useState } from "react";
import type { SimLine } from "../sim";

const COLOR: Record<SimLine["kind"], string> = { cmd: "text-[#93c5fd]", out: "text-[#e2e8f0]", err: "text-[#fca5a5]", info: "text-[#fde68a]" };

/** A small terminal for one host. The page owns the text and runs the commands. */
export function Term({
    host,
    hosts,
    labels,
    lines,
    input,
    history,
    onInput,
    onRun,
    onHost,
    onClear,
    compact,
}: {
    host: string;
    hosts: string[];
    labels: Record<string, string>;
    lines: SimLine[];
    input: string;
    history: string[];
    onInput: (v: string) => void;
    onRun: (cmd: string) => void;
    onHost?: (h: string) => void;
    onClear: () => void;
    compact?: boolean;
}) {
    const box = useRef<HTMLDivElement>(null);
    const [idx, setIdx] = useState<number | null>(null);
    useEffect(() => {
        const el = box.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [lines]);

    function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.key === "ArrowUp" && history.length) {
            e.preventDefault();
            const n = idx === null ? history.length - 1 : Math.max(0, idx - 1);
            setIdx(n);
            onInput(history[n]);
        } else if (e.key === "ArrowDown" && idx !== null) {
            e.preventDefault();
            const n = idx + 1;
            if (n >= history.length) {
                setIdx(null);
                onInput("");
            } else {
                setIdx(n);
                onInput(history[n]);
            }
        }
    }

    return (
        <section aria-label={`Terminal on ${labels[host]}`} className="flex min-h-0 flex-col overflow-hidden rounded-2xl border-4 border-[#1e293b] bg-[#0f172a] text-[13px] text-[#e2e8f0]">
            <div className="flex items-center gap-2 bg-[#1e293b] px-3 py-1.5">
                <span className="font-semibold">⌨ Terminal</span>
                {onHost && hosts.length > 1 ? (
                    <select value={host} onChange={(e) => onHost(e.target.value)} aria-label="Host" className="rounded-full bg-[#334155] px-2 py-0.5 text-white">
                        {hosts.map((h) => (
                            <option key={h} value={h}>
                                {labels[h]}
                            </option>
                        ))}
                    </select>
                ) : (
                    <span className="rounded-full bg-[#334155] px-2 py-0.5">{labels[host]}</span>
                )}
                <button type="button" onClick={onClear} className="ml-auto text-xs text-[#94a3b8] hover:text-white">
                    clear
                </button>
            </div>
            <div ref={box} className={`overflow-y-auto p-3 font-mono leading-snug ${compact ? "h-40" : "h-52"}`} aria-live="polite">
                {lines.length === 0 && <p className="text-[#64748b]">Type help to see the commands.</p>}
                {lines.map((l, i) => (
                    <p key={i} className={`whitespace-pre-wrap break-all ${COLOR[l.kind]}`}>
                        {l.kind === "cmd" ? `${labels[host]}$ ` : ""}
                        {l.text}
                    </p>
                ))}
            </div>
            <form
                className="flex items-center gap-2 border-t border-[#1e293b] px-3 py-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (!input.trim()) return;
                    setIdx(null);
                    onRun(input);
                }}
            >
                <span className="font-mono text-[#93c5fd]">$</span>
                <input value={input} onChange={(e) => onInput(e.target.value)} onKeyDown={onKey} aria-label="Command" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="ping 192.168.1.11" className="min-w-0 flex-1 bg-transparent font-mono outline-none" />
                <button type="submit" className="min-h-9 rounded-full bg-[#4ade80] px-4 font-semibold text-[#0f172a]">
                    Run
                </button>
            </form>
        </section>
    );
}
