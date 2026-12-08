"use client";

import { GLOSSARY, SIMPLIFIED, cheatGroups, type CheatRow } from "../../emacs-dojo/missions";

function Table({ rows, mono = true }: { rows: CheatRow[]; mono?: boolean }) {
    return (
        <dl className="grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-3 gap-y-1 text-sm">
            {rows.map((r) => (
                <div key={r.keys + r.what} className="contents">
                    <dt className={`font-bold ${mono ? "font-mono text-[13px]" : ""}`}>{r.keys}</dt>
                    <dd className="text-muted-foreground">{r.what}</dd>
                </div>
            ))}
        </dl>
    );
}

export default function CheatSheet() {
    return (
        <div className="space-y-5 overflow-y-auto p-4 text-foreground">
            <p className="text-sm">
                <strong>C-</strong> means hold Ctrl, so <code className="rounded bg-muted px-1">C-f</code> is Ctrl and f. <strong>M-</strong> means Meta: hold Alt (Option on a Mac), or press Esc, let go, and then press the key. Keys written one after the other, like{" "}
                <code className="rounded bg-muted px-1">C-x C-s</code>, are pressed in turn.
            </p>
            <section>
                <h3 className="mb-1 text-base font-bold">Words Emacs uses</h3>
                <Table rows={GLOSSARY} mono={false} />
            </section>
            {cheatGroups().map((g) => (
                <section key={g.group}>
                    <h3 className="mb-1 text-base font-bold">{g.group}</h3>
                    <Table rows={g.rows} />
                </section>
            ))}
            <section>
                <h3 className="mb-1 text-base font-bold">What the dojo simplifies</h3>
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                    {SIMPLIFIED.map((s) => (
                        <li key={s}>{s}</li>
                    ))}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">Checked against the GNU Emacs manual (gnu.org, software/emacs/manual/html_node/emacs). The list of pages is at the top of emacs-dojo/missions.ts.</p>
            </section>
        </div>
    );
}
