"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { ADAPTERS, adapterById } from "../lab-terminal/adapters";
import { LabSession, menuLines, type Adapter, type Saved, type TLine } from "../lab-terminal/session";

const COLOR: Record<TLine["kind"], string> = { cmd: "text-[#86efac]", out: "text-[#e2e8f0]", err: "text-[#fca5a5]", info: "text-[#93c5fd]", head: "font-bold text-[#fde047]", good: "text-[#86efac]", dim: "text-[#64748b]" };
const GUI: Record<string, string> = { docker: "/playground/docker-captain", eks: "/playground/eks-captain", aws: "/playground/aws-captain", redis: "/playground/redis-lab", kafka: "/playground/kafka-lab", spring: "/playground/spring-integration", git: "/playground/git-lab" };
const CLEAR = "\u0000clear";
const MAX_LINES = 900;

const readSaved = (a: Adapter): Saved | null => {
    try {
        const s = JSON.parse(localStorage.getItem(a.saveKey) ?? "null") as Saved | null;
        return s && typeof s.step === "number" ? s : null;
    } catch {
        return null;
    }
};

export default function LabTerminal() {
    const params = useSearchParams();
    const wanted = params.get("lab");
    const [lab, setLab] = useState<Adapter | null>(null);
    const [session, setSession] = useState<LabSession | null>(null);
    const [lines, setLines] = useState<TLine[]>([]);
    const [input, setInput] = useState("");
    const [, setVersion] = useState(0);
    const history = useRef<string[]>([]);
    const histIdx = useRef(-1);
    const inputRef = useRef<HTMLInputElement>(null);
    const logRef = useRef<HTMLDivElement>(null);

    const show = useCallback((out: TLine[]) => {
        if (!out.length) return;
        setLines((prev) => (out.some((l) => l.text === CLEAR) ? [] : [...prev, ...out].slice(-MAX_LINES)));
    }, []);

    /** Save progress the same way the graphical lab does, so both share one save */
    const persist = useCallback((s: LabSession | null) => {
        if (!s) return;
        const save = s.toSave();
        if (save) localStorage.setItem(s.lab.saveKey, JSON.stringify(save));
        else if (s.phase === "done") localStorage.removeItem(s.lab.saveKey);
        setVersion((v) => v + 1);
    }, []);

    const showMenu = useCallback(() => {
        setSession(null);
        setLab(null);
        setLines(menuLines(ADAPTERS, Object.fromEntries(ADAPTERS.map((a) => [a.id, readSaved(a)]))));
    }, []);

    const openLab = useCallback((a: Adapter) => {
        const s = new LabSession(a, readSaved(a));
        setSession(s);
        setLab(a);
        setLines(s.banner());
        setVersion((v) => v + 1);
    }, []);

    const start = useEffectEvent(() => {
        const a = adapterById(wanted);
        if (a) openLab(a);
        else showMenu();
    });
    useEffect(() => {
        const t = setTimeout(() => start(), 0);
        return () => clearTimeout(t);
    }, []);

    // time passes in the lab (pods become ready, containers start...), and a mission can finish by itself
    const onTick = useEffectEvent(() => {
        if (!session) return;
        const out = session.tick();
        if (out.length) {
            show(out);
            persist(session);
        }
    });
    useEffect(() => {
        const id = setInterval(() => onTick(), 1000);
        return () => clearInterval(id);
    }, []);

    useEffect(() => {
        logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
    }, [lines]);

    function submit(raw: string) {
        setInput("");
        histIdx.current = -1;
        const s = session;
        if (!s) {
            // the list of labs
            const word = raw.trim().toLowerCase();
            const echo: TLine = { kind: "cmd", text: `lab> ${raw}` };
            if (!word) return;
            if (word === "clear") return setLines([]);
            const a = adapterById(word);
            if (a) return openLab(a);
            if (word === "help") return show([echo, ...menuLines(ADAPTERS, {})]);
            return show([echo, { kind: "err", text: `There is no lab called "${raw.trim()}". Type one of: ${ADAPTERS.map((x) => x.id).join(", ")}` }]);
        }
        if (raw.trim()) history.current = [...history.current.slice(-100), raw.trim()];
        const out = s.input(raw);
        show(out);
        persist(s);
        if (s.wantsExit) showMenu();
    }

    function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
        const h = history.current;
        if (e.key === "Enter") submit(input);
        else if (e.key === "ArrowUp" && h.length) {
            e.preventDefault();
            histIdx.current = histIdx.current < 0 ? h.length - 1 : Math.max(0, histIdx.current - 1);
            setInput(h[histIdx.current]);
        } else if (e.key === "ArrowDown" && histIdx.current >= 0) {
            e.preventDefault();
            histIdx.current++;
            if (histIdx.current >= h.length) {
                histIdx.current = -1;
                setInput("");
            } else setInput(h[histIdx.current]);
        } else if (e.key === "l" && e.ctrlKey) {
            e.preventDefault();
            setLines([]);
        } else if (e.key === "Tab") {
            e.preventDefault();
            const words = input.split(" ");
            const last = words[words.length - 1];
            const pool = session ? session.completions() : ADAPTERS.map((a) => a.id);
            if (!last || session?.phase === "edit") return;
            const hits = [...new Set(pool)].filter((n) => n.startsWith(last));
            if (hits.length === 1) setInput([...words.slice(0, -1), hits[0]].join(" ") + " ");
            else if (hits.length > 1) show([{ kind: "dim", text: hits.slice(0, 14).join("   ") + (hits.length > 14 ? "   …" : "") }]);
        }
    }

    const s = session;
    const prompt = s ? s.prompt() : "lab>";
    const mission = s ? Math.min(s.step + 1, s.total) : 0;
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-3 py-4 sm:px-5">
            <section aria-label="Lab terminal" className="flex min-h-[28rem] flex-1 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0b1020] text-[13px] leading-relaxed text-[#e2e8f0] shadow-lg sm:text-sm lg:h-[calc(100vh-8rem)] lg:flex-none">
                <div className="flex flex-wrap items-center gap-2 bg-[#1e293b] px-4 py-2 font-sans">
                    <span className="size-3 rounded-full bg-[#f87171]" />
                    <span className="size-3 rounded-full bg-[#fbbf24]" />
                    <span className="size-3 rounded-full bg-[#4ade80]" />
                    <span className="ml-2 font-mono text-sm text-[#94a3b8]">{lab ? `${lab.icon} ${lab.name}` : "⌨ Lab terminal"}</span>
                    {s && (
                        <span className="ml-auto flex flex-wrap items-center gap-2 text-xs text-[#cbd5e1]">
                            <span>
                                mission {mission}/{s.total}
                            </span>
                            <span>⭐ {s.score}</span>
                            <button type="button" onClick={() => submit("labs")} className="rounded-full border border-[#475569] px-2 py-0.5 hover:bg-[#334155]">
                                ⇄ labs
                            </button>
                            {lab && GUI[lab.id] && (
                                <Link href={GUI[lab.id]} className="rounded-full border border-[#475569] px-2 py-0.5 hover:bg-[#334155]">
                                    🖥 Graphical lab
                                </Link>
                            )}
                        </span>
                    )}
                </div>

                <div ref={logRef} role="log" aria-live="polite" onClick={() => !window.getSelection()?.toString() && inputRef.current?.focus()} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                    {lines.map((l, i) => (
                        <div key={i} className={`whitespace-pre-wrap break-words ${COLOR[l.kind]}`}>
                            {l.text || "\u00a0"}
                        </div>
                    ))}
                </div>

                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                    }}
                    className="flex items-center gap-2 border-t border-[#1e293b] px-4 py-2"
                >
                    <label htmlFor="lab-terminal-input" className="shrink-0 font-bold text-[#4ade80]">
                        {prompt}
                    </label>
                    <input
                        id="lab-terminal-input"
                        ref={inputRef}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={onKeyDown}
                        autoFocus
                        autoCapitalize="off"
                        autoCorrect="off"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={s ? "type a command, or next" : "type a lab name, like docker"}
                        className="min-w-0 flex-1 bg-transparent font-mono text-[#f8fafc] caret-[#4ade80] outline-none placeholder:text-[#475569]"
                    />
                </form>
                {!s && (
                    <div className="flex flex-wrap gap-2 border-t border-[#1e293b] px-4 py-2 font-sans">
                        {ADAPTERS.map((a) => (
                            <button key={a.id} type="button" onClick={() => submit(a.id)} className="rounded-full border border-[#475569] px-3 py-0.5 font-mono text-xs text-[#cbd5e1] hover:bg-[#334155]">
                                {a.icon} {a.id}
                            </button>
                        ))}
                    </div>
                )}
                {s && (
                    <div className="flex flex-wrap gap-2 border-t border-[#1e293b] px-4 py-2 font-sans">
                        {["next", "hint", "mission", "help"].map((w) => (
                            <button key={w} type="button" onClick={() => submit(w)} className="rounded-full border border-[#475569] px-3 py-0.5 font-mono text-xs text-[#cbd5e1] hover:bg-[#334155]">
                                {w}
                            </button>
                        ))}
                        <span className="ml-auto self-center text-xs text-[#64748b]">↑↓ history · Tab completes · Ctrl+L clears</span>
                    </div>
                )}
            </section>
        </div>
    );
}
