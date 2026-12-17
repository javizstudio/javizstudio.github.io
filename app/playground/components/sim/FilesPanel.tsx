"use client";

import { useState, type ReactNode } from "react";

/** The Files tab: pick a file, edit it, save it, and optionally apply/build it in one click. */
export function FilesPanel({
    files,
    openFile,
    setOpenFile,
    draft,
    setDraft,
    onSave,
    onDelete,
    onCreate,
    applyLabel,
    onApply,
    applyDisabled,
    empty,
    newPlaceholder = "new-file.yaml",
}: {
    files: Record<string, string>;
    openFile: string | null;
    setOpenFile: (f: string | null) => void;
    draft: string;
    setDraft: (t: string) => void;
    onSave: (name: string, text: string) => void;
    onDelete: (name: string) => void;
    onCreate: (name: string) => void;
    /** e.g. "Save & kubectl apply". Leave out to hide the button. */
    applyLabel?: (name: string) => string | null;
    onApply?: (name: string, text: string) => void;
    applyDisabled?: boolean;
    /** Shown when no file is open */
    empty: ReactNode;
    newPlaceholder?: string;
}) {
    const [newName, setNewName] = useState("");
    const open = openFile !== null && files[openFile] !== undefined ? openFile : null;
    const dirty = open !== null && draft !== files[open];
    const label = open && applyLabel ? applyLabel(open) : null;

    return (
        <section aria-label="Files" className="flex min-h-80 flex-1 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0]">
            <div className="flex flex-wrap items-center gap-2 bg-[#1e293b] px-3 py-2">
                {Object.keys(files)
                    .sort()
                    .map((f) => (
                        <button
                            key={f}
                            type="button"
                            onClick={() => {
                                setOpenFile(f);
                                setDraft(files[f]);
                            }}
                            className={`rounded-lg px-2.5 py-1 font-mono text-sm ${open === f ? "bg-[#0f172a] text-[#7dd3fc]" : "hover:bg-[#334155]"}`}
                        >
                            {f}
                        </button>
                    ))}
                <form
                    className="ml-auto flex gap-1"
                    onSubmit={(e) => {
                        e.preventDefault();
                        const name = newName.trim();
                        if (!/^[\w./-]+$/.test(name)) return;
                        onCreate(name);
                        setNewName("");
                    }}
                >
                    <input
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder={newPlaceholder}
                        aria-label="New file name"
                        className="w-36 rounded-lg bg-[#0f172a] px-2 py-1 font-mono text-sm outline-none placeholder:text-[#64748b]"
                    />
                    <button type="submit" className="rounded-lg bg-[#334155] px-2 py-1 text-sm">
                        ＋
                    </button>
                </form>
            </div>
            {open === null ? (
                <div className="p-5 text-sm text-[#94a3b8]">{empty}</div>
            ) : (
                <>
                    <textarea
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Tab") {
                                // YAML and Dockerfiles use spaces: insert two instead of leaving the box
                                e.preventDefault();
                                const t = e.currentTarget;
                                const { selectionStart: a, selectionEnd: b } = t;
                                setDraft(draft.slice(0, a) + "  " + draft.slice(b));
                                requestAnimationFrame(() => t.setSelectionRange(a + 2, a + 2));
                            } else if ((e.ctrlKey || e.metaKey) && e.key === "s") {
                                e.preventDefault();
                                onSave(open, draft);
                            }
                        }}
                        spellCheck={false}
                        aria-label={`Edit ${open}`}
                        className="min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-3 py-2">
                        <span className="font-mono text-sm text-[#94a3b8]">
                            {open}
                            {dirty ? " • unsaved" : ""}
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                onDelete(open);
                                setOpenFile(null);
                            }}
                            className="ml-auto rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]"
                        >
                            🗑 Delete
                        </button>
                        <button type="button" onClick={() => onSave(open, draft)} className="rounded-full border border-[#334155] px-3 py-1 text-sm font-semibold hover:bg-[#1e293b]">
                            💾 Save
                        </button>
                        {label && onApply && (
                            <button type="button" onClick={() => onApply(open, draft)} disabled={applyDisabled} className="rounded-full bg-[#4ade80] px-3 py-1 text-sm font-semibold text-[#0f172a] disabled:opacity-40">
                                {label}
                            </button>
                        )}
                    </div>
                </>
            )}
        </section>
    );
}
