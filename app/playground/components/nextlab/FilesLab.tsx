"use client";

import { useMemo, useState } from "react";
import { addFile, addFolder, errorBoundaryFor, listRoutes, PALETTE, removePath, resolveUrl, routeProblems, treeRows, uniqueProblems, type Fs, type Layer } from "../../next-lab/file-router";
import type { FilesLab as FilesLabData } from "../../next-lab/missions";

const ROLE_STYLE: Record<Layer["role"], string> = {
    layout: "border-[#3b82f6] bg-[#dbeafe]/60",
    template: "border-[#8b5cf6] bg-[#ede9fe]/60",
    error: "border-[#ef4444] bg-[#fee2e2]/60",
    loading: "border-[#f59e0b] bg-[#fef3c7]/60",
    "not-found": "border-[#64748b] bg-[#e2e8f0]/60",
    page: "border-[#16a34a] bg-[#dcfce7]",
};
const ROLE_NAME: Record<Layer["role"], string> = { layout: "Layout", template: "Template", error: "Error boundary", loading: "Loading (Suspense)", "not-found": "Not-found boundary", page: "Page" };

/** Nested boxes: the outer box wraps the inner ones, like the real component tree. */
function Nest({ layers, i = 0 }: { layers: Layer[]; i?: number }) {
    const l = layers[i];
    if (!l) return null;
    return (
        <div className={`rounded-xl border-2 p-2 ${ROLE_STYLE[l.role]}`}>
            <p className="text-xs font-bold">
                {ROLE_NAME[l.role]} <span className="font-mono font-normal text-muted-foreground">{l.file}</span>
            </p>
            {l.role !== "page" && (
                <div className="mt-1">
                    <Nest layers={layers} i={i + 1} />
                </div>
            )}
        </div>
    );
}

/** The simulated app folder. Add folders and files, then see the URLs and what wraps each page. */
export default function FilesLab({ lab, onSolved }: { lab: FilesLabData; onSolved: () => void }) {
    const [fs, setFs] = useState<Fs>(lab.start);
    const [dir, setDir] = useState("app");
    const [folder, setFolder] = useState("");
    const [fileName, setFileName] = useState("");
    const [url, setUrl] = useState("/");
    const [error, setError] = useState("");

    const rows = useMemo(() => treeRows(fs), [fs]);
    const routes = useMemo(() => listRoutes(fs), [fs]);
    const problems = useMemo(() => uniqueProblems(routeProblems(fs)), [fs]);
    const resolved = useMemo(() => resolveUrl(fs, url.trim() || "/"), [fs, url]);
    const verdict = useMemo(() => lab.check(fs), [fs, lab]);

    function commit(next: Fs, err?: string) {
        setError(err ?? "");
        if (err) return;
        setFs(next);
        if (lab.check(next).ok) onSolved();
    }
    const tryFolder = () => {
        const r = addFolder(fs, dir, folder.trim());
        commit(r.fs, r.error);
        if (!r.error) {
            setFolder("");
            setDir(`${dir}/${folder.trim()}`);
        }
    };
    const tryFile = (name: string) => {
        const r = addFile(fs, dir, name);
        commit(r.fs, r.error);
        if (!r.error) setFileName("");
    };

    return (
        <div className="grid gap-3 xl:grid-cols-2">
            <div className="flex flex-col gap-3">
                <section aria-label="Files" className="rounded-2xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[#e2e8f0]">
                    <p className="mb-2 flex items-center justify-between text-sm font-bold text-[#93c5fd]">
                        <span>📁 Your project</span>
                        <button type="button" onClick={() => { setFs(lab.start); setDir("app"); setError(""); }} className="rounded-full border border-[#475569] px-2 py-0.5 text-xs text-[#e2e8f0] hover:bg-[#1e293b]">
                            ↺ Reset
                        </button>
                    </p>
                    <ul className="max-h-72 overflow-y-auto font-mono text-[13px]">
                        {rows.map((r) => (
                            <li key={r.path} className="flex items-center gap-1" style={{ paddingLeft: `${r.depth * 14}px` }}>
                                {r.isDir ? (
                                    <button type="button" onClick={() => setDir(r.path)} aria-pressed={dir === r.path} className={`rounded px-1 text-left ${dir === r.path ? "bg-[#334155] text-white" : "hover:bg-[#1e293b]"}`} title={r.note}>
                                        📁 {r.name}
                                    </button>
                                ) : (
                                    <span className="px-1" title={r.note}>
                                        📄 {r.name}
                                    </span>
                                )}
                                <span className="hidden truncate text-[11px] text-[#64748b] sm:inline">{r.note}</span>
                                {r.path !== "app" && (
                                    <button type="button" onClick={() => { setFs(removePath(fs, r.path)); if (dir === r.path || dir.startsWith(`${r.path}/`)) setDir("app"); }} className="ml-auto rounded px-1 text-[#fca5a5] hover:bg-[#7f1d1d]/50" aria-label={`Delete ${r.name}`}>
                                        ✕
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                </section>

                <section aria-label="Add" className="rounded-2xl border-2 border-border bg-card p-3">
                    <p className="mb-2 text-sm font-bold">
                        Add to <code className="rounded bg-muted px-1">{dir}</code>
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {PALETTE.map((p) => (
                            <button key={p.special} type="button" title={p.note} onClick={() => tryFile(p.file)} className="rounded-full border-2 border-border bg-background px-3 py-1 font-mono text-xs font-semibold hover:bg-accent">
                                + {p.file}
                            </button>
                        ))}
                    </div>
                    <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); tryFolder(); }}>
                        <input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="folder name, e.g. [slug]" aria-label="New folder name" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="min-w-0 flex-1 rounded-xl border-2 border-border bg-background px-3 py-1.5 font-mono text-sm" />
                        <button type="submit" className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                            📁 Add folder
                        </button>
                    </form>
                    <form className="mt-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); tryFile(fileName.trim()); }}>
                        <input value={fileName} onChange={(e) => setFileName(e.target.value)} placeholder="other file, e.g. Button.tsx" aria-label="New file name" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="min-w-0 flex-1 rounded-xl border-2 border-border bg-background px-3 py-1.5 font-mono text-sm" />
                        <button type="submit" className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                            📄 Add file
                        </button>
                    </form>
                    <p className="mt-2 text-xs text-muted-foreground">Tap a folder in the tree to choose where things go. Hover a button to see what the file does. Brackets, parentheses and @ are allowed in folder names.</p>
                    {error && (
                        <p role="alert" className="mt-2 text-sm font-semibold text-[#b91c1c]">
                            {error}
                        </p>
                    )}
                </section>
            </div>

            <div className="flex flex-col gap-3">
                <section aria-label="Routes" className="rounded-2xl border-2 border-border bg-card p-3">
                    <p className="mb-1 text-sm font-bold">🌐 URLs this makes</p>
                    {routes.length === 0 ? (
                        <p className="text-sm text-muted-foreground">None yet. A folder is public only when it has a page.</p>
                    ) : (
                        <ul className="space-y-1 text-sm">
                            {routes.map((r) => (
                                <li key={r.url} className="flex flex-wrap items-center gap-2">
                                    <button type="button" onClick={() => setUrl(r.url.replace(/\[\[?\.{0,3}([\w-]+)\]\]?/g, "$1-example"))} className="rounded-full bg-primary/15 px-2 py-0.5 font-mono font-semibold hover:bg-primary/25" title="Try this URL below">
                                        {r.url}
                                    </button>
                                    <span className="text-xs text-muted-foreground">{r.page ? `page: ${r.page}` : r.handler ? `API handler: ${r.handler}` : "slots only"}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                    {problems.map((p, i) => (
                        <p key={i} className={`mt-2 rounded-xl px-3 py-1.5 text-sm font-semibold ${p.level === "error" ? "bg-coral/25" : "bg-sunny/30"}`}>
                            {p.level === "error" ? "⛔ " : "⚠ "}
                            {p.text}
                        </p>
                    ))}
                </section>

                <section aria-label="Try a URL" className="rounded-2xl border-2 border-border bg-card p-3">
                    <label className="block text-sm font-bold">
                        🔎 Visit a URL
                        <input value={url} onChange={(e) => setUrl(e.target.value)} aria-label="URL to visit" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-1.5 font-mono text-sm font-normal" />
                    </label>
                    {resolved.ok ? (
                        <div className="mt-2 space-y-2 text-sm">
                            <p>
                                <strong>{resolved.kind === "handler" ? "API handler" : "Page"}</strong> from <code className="rounded bg-muted px-1">{resolved.file}</code>
                            </p>
                            {Object.keys(resolved.params).length > 0 && (
                                <p>
                                    params: <code className="rounded bg-muted px-1">{JSON.stringify(resolved.params)}</code> (a Promise in Next.js 16: <code>await params</code>)
                                </p>
                            )}
                            {resolved.kind === "page" && <Nest layers={resolved.layers} />}
                            {resolved.kind === "page" && (
                                <ul className="space-y-0.5 text-xs text-muted-foreground">
                                    <li>notFound() would show: {resolved.notFoundFile ?? "the built-in 404 page"}</li>
                                    <li>An error in the page is caught by: {errorBoundaryFor(fs, resolved.url, "page") ?? "nothing (the error reaches the top)"}</li>
                                    {Object.keys(resolved.slots).length > 0 && <li>Slots filled: {Object.entries(resolved.slots).map(([k, v]) => `${k} (${v})`).join(", ")}</li>}
                                </ul>
                            )}
                        </div>
                    ) : (
                        <p className="mt-2 text-sm">❌ {resolved.reason}</p>
                    )}
                </section>

                <p aria-live="polite" className={`rounded-2xl border-2 px-3 py-2 text-sm font-semibold ${verdict.ok ? "border-mint bg-mint/25" : "border-border bg-background"}`}>
                    {verdict.ok ? "✅ " : "🎯 Not yet: "}
                    {verdict.text}
                </p>
            </div>
        </div>
    );
}
