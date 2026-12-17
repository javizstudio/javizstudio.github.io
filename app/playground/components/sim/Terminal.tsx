"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { SimLine } from "./types";

/**
 * The black terminal box: output, a command line with history (↑/↓) and Tab completion,
 * and quick-command buttons. The parent owns the input text so hints can fill it in.
 */
export function Terminal({
    id,
    lines,
    input,
    setInput,
    onSubmit,
    prompt,
    disabled,
    placeholder,
    quick,
    onHelp,
    completions,
    inputRef,
}: {
    id: string;
    lines: SimLine[];
    input: string;
    setInput: (v: string) => void;
    onSubmit: (cmd: string) => void;
    /** Shown in the title bar, e.g. "captain@my-cluster (default)" */
    prompt: ReactNode;
    disabled: boolean;
    placeholder: string;
    quick: string[];
    onHelp: () => void;
    /** Names Tab can complete (pods, containers, files…) */
    completions: () => string[];
    inputRef: RefObject<HTMLInputElement | null>;
}) {
    const [history, setHistory] = useState<string[]>([]);
    const [histIdx, setHistIdx] = useState(-1);
    const termRef = useRef<HTMLDivElement>(null);

    // Keep the newest output in view
    useEffect(() => {
        termRef.current?.scrollTo({ top: termRef.current.scrollHeight });
    }, [lines]);

    function run(cmd: string) {
        if (!cmd.trim() || disabled) return;
        setHistory((h) => [...h, cmd.trim()]);
        setHistIdx(-1);
        onSubmit(cmd);
    }

    function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.key === "Enter") run(input);
        else if (e.key === "ArrowUp" && history.length) {
            e.preventDefault();
            const i = histIdx < 0 ? history.length - 1 : Math.max(0, histIdx - 1);
            setHistIdx(i);
            setInput(history[i]);
        } else if (e.key === "ArrowDown" && histIdx >= 0) {
            e.preventDefault();
            const i = histIdx + 1;
            setHistIdx(i >= history.length ? -1 : i);
            setInput(i >= history.length ? "" : history[i]);
        } else if (e.key === "Tab") {
            e.preventDefault();
            const words = input.split(" ");
            const last = words[words.length - 1];
            if (!last) return;
            const hits = [...new Set(completions())].filter((n) => n.startsWith(last));
            if (hits.length === 1) setInput([...words.slice(0, -1), hits[0]].join(" ") + " ");
        }
    }

    return (
        <section aria-label="Terminal" className="flex min-h-80 flex-1 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
            <div className="flex items-center gap-2 bg-[#1e293b] px-4 py-2">
                <span className="size-3 rounded-full bg-[#f87171]" />
                <span className="size-3 rounded-full bg-[#fbbf24]" />
                <span className="size-3 rounded-full bg-[#4ade80]" />
                <span className="ml-2 font-mono text-sm text-[#94a3b8]">{prompt}</span>
            </div>
            <div ref={termRef} onClick={() => inputRef.current?.focus()} className="min-h-0 max-h-[26rem] flex-1 overflow-y-auto p-4 font-mono text-[13px] leading-relaxed lg:max-h-none">
                {lines.map((l, i) => (
                    <div key={i} className={`whitespace-pre-wrap break-words ${l.kind === "cmd" ? "mt-2 text-[#7dd3fc]" : l.kind === "err" ? "text-[#fca5a5]" : l.kind === "info" ? "text-[#fde68a]" : ""}`}>
                        {l.kind === "cmd" ? `$ ${l.text}` : l.text}
                    </div>
                ))}
            </div>
            <div className="flex items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                <label htmlFor={id} className="font-mono text-[#4ade80]">
                    $
                </label>
                <input
                    id={id}
                    ref={inputRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={onKeyDown}
                    disabled={disabled}
                    autoFocus
                    autoComplete="off"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder={placeholder}
                    className="min-w-0 flex-1 bg-transparent font-mono text-base outline-none placeholder:text-[#64748b] disabled:opacity-50"
                />
                <button type="button" onClick={() => run(input)} disabled={disabled} className="rounded-full bg-[#4ade80] px-4 py-1.5 font-semibold text-[#0f172a] disabled:opacity-40">
                    Run
                </button>
            </div>
            <div className="flex flex-wrap gap-2 px-4 pb-3">
                <button type="button" onClick={onHelp} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]">
                    ❓ help
                </button>
                {quick.map((cmd) => (
                    <button key={cmd} type="button" onClick={() => run(cmd)} disabled={disabled} className="rounded-full border border-[#334155] px-3 py-1 font-mono text-sm hover:bg-[#1e293b] disabled:opacity-40">
                        {cmd}
                    </button>
                ))}
            </div>
        </section>
    );
}
