"use client";

import { CHEAT_COMMANDS, CONF_LINES, SIMPLIFIED, cheatGroups, type CheatRow } from "../../tmux-dojo/missions";
import { labelOf } from "../../tmux-dojo/keys";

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

export default function CheatSheet({ prefix }: { prefix: string }) {
    return (
        <div className="space-y-5 overflow-y-auto p-4 text-foreground">
            <p className="text-sm">
                <strong>Prefix</strong> means your prefix key, <code className="rounded bg-muted px-1">{labelOf(prefix)}</code> by default. Press it, let go, then press the next key. Digits 0 to 9 select windows 0 to 9 the same way.
            </p>
            {cheatGroups().map((g) => (
                <section key={g.group}>
                    <h3 className="mb-1 text-base font-bold">{g.group}</h3>
                    <Table rows={g.rows} />
                </section>
            ))}
            <section>
                <h3 className="mb-1 text-base font-bold">Commands (shell or the Prefix : prompt)</h3>
                <Table rows={CHEAT_COMMANDS} />
            </section>
            <section>
                <h3 className="mb-1 text-base font-bold">Lines for ~/.tmux.conf</h3>
                <Table rows={CONF_LINES} />
            </section>
            <section>
                <h3 className="mb-1 text-base font-bold">What the dojo simplifies</h3>
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                    {SIMPLIFIED.map((s) => (
                        <li key={s}>{s}</li>
                    ))}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">Checked against the tmux manual page (man7.org tmux(1)) and the tmux wiki Getting Started page.</p>
            </section>
        </div>
    );
}
