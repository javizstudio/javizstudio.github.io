"use client";

import { useTheme } from "next-themes";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ROUTES } from "@/app/playground/site-shell/routes";
import { SiteShell, THEME_NAMES, type ShellLine } from "@/app/playground/site-shell/shell";

const COLOR: Record<ShellLine["kind"], string> = { cmd: "text-[#86efac]", out: "text-[#e2e8f0]", err: "text-[#fca5a5]", info: "text-[#93c5fd]", dim: "text-[#64748b]", head: "font-bold text-[#fde047]" };
const WELCOME: ShellLine[] = [
    { kind: "head", text: "⌨ Site terminal" },
    { kind: "info", text: "Move around the site with commands. ls shows where you can go, cd docker or open chess takes you there, help lists everything." },
];

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

/** A command prompt for moving between pages. Press ` (backtick) on any page to open it, Esc to close. */
export default function SiteTerminal() {
    const pathname = usePathname() || "/";
    const router = useRouter();
    const { theme, setTheme } = useTheme();
    const [shell] = useState(() => new SiteShell(ROUTES));
    const [open, setOpen] = useState(false);
    const [lines, setLines] = useState<ShellLine[]>(WELCOME);
    const [input, setInput] = useState("");
    const history = useRef<string[]>([]);
    const histIdx = useRef(-1);
    const inputRef = useRef<HTMLInputElement>(null);
    const logRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "`" && (e.ctrlKey || !typing(e.target)) && !e.metaKey && !e.altKey) {
                e.preventDefault();
                setOpen((o) => !o);
            } else if (e.key === "Escape") setOpen(false);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    useEffect(() => {
        if (open) setTimeout(() => inputRef.current?.focus(), 0);
    }, [open]);
    useEffect(() => {
        logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
    }, [lines, open]);

    function submit(raw: string) {
        setInput("");
        histIdx.current = -1;
        if (!raw.trim()) return;
        history.current = [...history.current.slice(-100), raw.trim()];
        const res = shell.exec(raw, pathname);
        setLines((prev) => (res.clear ? [] : [...prev, ...res.lines].slice(-400)));
        if (res.close) setOpen(false);
        if (res.back) router.back();
        if (res.theme) setTheme(res.theme === "next" ? THEME_NAMES[(Math.max(0, THEME_NAMES.indexOf(theme ?? "light")) + 1) % THEME_NAMES.length] : res.theme);
        if (res.go) router.push(res.go);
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
            if (!last) return;
            const hits = [...new Set(shell.completions(pathname))].filter((n) => n.startsWith(last));
            if (hits.length === 1) setInput([...words.slice(0, -1), hits[0]].join(" ") + " ");
            else if (hits.length > 1) setLines((p) => [...p, { kind: "dim", text: hits.slice(0, 16).join("   ") + (hits.length > 16 ? "   …" : "") }]);
        }
    }

    if (!open)
        return (
            <button type="button" onClick={() => setOpen(true)} aria-label="Open the site terminal (shortcut: the ` key)" title="Site terminal: press ` on any page" className="fixed bottom-4 right-4 z-40 flex size-11 items-center justify-center rounded-full border-4 border-[#1e293b] bg-[#0b1020] font-mono text-lg font-bold text-[#4ade80] shadow-lg hover:scale-105">
                &gt;_
            </button>
        );

    return (
        <section role="dialog" aria-label="Site terminal" className="fixed inset-x-0 bottom-0 z-[60] flex h-72 max-h-[60vh] flex-col border-t-4 border-[#1e293b] bg-[#0b1020] font-mono text-[13px] leading-relaxed text-[#e2e8f0] shadow-[0_-8px_30px_rgba(0,0,0,0.35)] sm:text-sm">
            <div className="flex items-center gap-2 bg-[#1e293b] px-4 py-1 font-sans text-xs text-[#94a3b8]">
                <span>⌨ Site terminal</span>
                <span className="hidden sm:inline">· type help · Tab completes · Esc closes</span>
                <button type="button" onClick={() => setOpen(false)} aria-label="Close the terminal" className="ml-auto rounded-full border border-[#475569] px-2 hover:bg-[#334155]">
                    ✕
                </button>
            </div>
            <div ref={logRef} role="log" aria-live="polite" onClick={() => !window.getSelection()?.toString() && inputRef.current?.focus()} className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
                {lines.map((l, i) => (
                    <div key={i} className={`whitespace-pre-wrap break-words ${COLOR[l.kind]}`}>
                        {l.text || "\u00a0"}
                    </div>
                ))}
            </div>
            <form onSubmit={(e) => e.preventDefault()} className="flex items-center gap-2 border-t border-[#1e293b] px-4 py-2">
                <label htmlFor="site-terminal-input" className="shrink-0 font-bold text-[#4ade80]">
                    {pathname} $
                </label>
                <input id="site-terminal-input" ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKeyDown} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} placeholder="ls, cd docker, open chess, help" className="min-w-0 flex-1 bg-transparent text-[#f8fafc] caret-[#4ade80] outline-none placeholder:text-[#475569]" />
            </form>
        </section>
    );
}
