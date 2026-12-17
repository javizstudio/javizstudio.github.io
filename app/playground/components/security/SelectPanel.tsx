"use client";

import type { Email } from "../../security-lab/email";
import type { SelGroup, SelectTask } from "../../security-lab/types";

const ROLE_STYLE: Record<string, string> = {
    scheme: "text-[#64748b]",
    userinfo: "text-[#a16207]",
    host: "text-[#0f172a]",
    port: "text-[#64748b]",
    path: "text-[#64748b]",
};

function Chip({ on, onClick, children, className = "" }: { on: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
    return (
        <button type="button" aria-pressed={on} onClick={onClick} className={`rounded-lg border-2 px-2 py-1 text-left transition-colors ${on ? "border-primary bg-primary/20" : "border-transparent bg-background hover:border-border"} ${className}`}>
            {children}
        </button>
    );
}

function UrlView({ group, picked, toggle }: { group: SelGroup; picked: string[]; toggle: (id: string) => void }) {
    return (
        <div className="flex flex-wrap items-start gap-1 rounded-2xl border-2 border-border bg-card p-3 font-mono text-[13px] break-all">
            {group.items.map((it) => (
                <Chip key={it.id} on={picked.includes(it.id)} onClick={() => toggle(it.id)} className="flex flex-col">
                    <span className={`${ROLE_STYLE[it.sub ?? "path"]} font-semibold`}>{it.label}</span>
                    <span className="font-sans text-[10px] font-normal uppercase tracking-wide text-muted-foreground">{it.sub}</span>
                </Chip>
            ))}
        </div>
    );
}

function EmailView({ group, picked, toggle }: { group: SelGroup; picked: string[]; toggle: (id: string) => void }) {
    const e = group.email as Email;
    const on = (suffix: string) => picked.includes(`${e.id}:${suffix}`);
    const t = (suffix: string) => () => toggle(`${e.id}:${suffix}`);
    return (
        <article className="rounded-2xl border-2 border-border bg-card p-3 text-sm">
            <header className="mb-2 space-y-1 border-b-2 border-border pb-2">
                <p className="flex flex-wrap items-center gap-1">
                    <span className="w-16 shrink-0 text-xs font-bold uppercase text-muted-foreground">From</span>
                    <span className="font-semibold">{e.fromName}</span>
                    <Chip on={on("from")} onClick={t("from")} className="font-mono text-xs">
                        &lt;{e.fromAddr}&gt;
                    </Chip>
                </p>
                {e.replyTo && (
                    <p className="flex flex-wrap items-center gap-1">
                        <span className="w-16 shrink-0 text-xs font-bold uppercase text-muted-foreground">Reply-To</span>
                        <Chip on={on("replyto")} onClick={t("replyto")} className="font-mono text-xs">
                            {e.replyTo}
                        </Chip>
                    </p>
                )}
                <p className="flex flex-wrap items-center gap-1">
                    <span className="w-16 shrink-0 text-xs font-bold uppercase text-muted-foreground">Subject</span>
                    <span className="font-semibold">{e.subject}</span>
                </p>
            </header>
            <div className="space-y-1">
                {e.lines.map((l, i) =>
                    "link" in l ? (
                        <div key={i}>
                            <Chip on={on(`l${i}`)} onClick={t(`l${i}`)} className="w-full">
                                <span className="font-semibold text-[#2563eb] underline">{l.link.text}</span>
                                <span className="block break-all font-mono text-[11px] text-muted-foreground">goes to: {l.link.href}</span>
                            </Chip>
                        </div>
                    ) : (
                        <div key={i}>
                            <Chip on={on(`t${i}`)} onClick={t(`t${i}`)} className="w-full">
                                {l.text}
                            </Chip>
                        </div>
                    ),
                )}
                {e.attachment && (
                    <Chip on={on("attach")} onClick={t("attach")}>
                        📎 <span className="font-mono text-xs">{e.attachment}</span>
                    </Chip>
                )}
            </div>
        </article>
    );
}

export function SelectPanel({ task, picked, onChange }: { task: SelectTask; picked: string[]; onChange: (p: string[]) => void }) {
    const toggle = (group: SelGroup) => (id: string) => {
        const has = picked.includes(id);
        const groupIds = group.items.map((i) => i.id);
        if (group.single) onChange(has ? picked.filter((x) => x !== id) : [...picked.filter((x) => !groupIds.includes(x)), id]);
        else onChange(has ? picked.filter((x) => x !== id) : [...picked, id]);
    };
    const hasEmail = task.groups.some((g) => g.view === "email");
    return (
        <div className="flex flex-col gap-3">
            <p className="font-semibold">{task.prompt}</p>
            {task.facts && (
                <div className="rounded-2xl border-2 border-border bg-background p-3 text-sm">
                    <p className="mb-1 font-bold">{hasEmail ? "🏢 Companies you use" : "📌 Good to know"}</p>
                    <ul className="list-disc pl-5">
                        {task.facts.map((f) => (
                            <li key={f}>{f}</li>
                        ))}
                    </ul>
                    {hasEmail && <p className="mt-1 text-xs text-muted-foreground">All names and domains in this game are made up.</p>}
                </div>
            )}
            {task.groups.map((g, gi) => (
                <section key={g.id} aria-label={g.title ?? `Item ${gi + 1}`}>
                    {g.view === "url" && task.groups.length > 1 && <p className="mb-1 text-xs font-bold uppercase text-muted-foreground">Link {gi + 1}</p>}
                    {g.view === "email" && task.groups.length > 1 && <p className="mb-1 text-xs font-bold uppercase text-muted-foreground">Email {gi + 1}</p>}
                    {g.view === "url" && <UrlView group={g} picked={picked} toggle={toggle(g)} />}
                    {g.view === "email" && <EmailView group={g} picked={picked} toggle={toggle(g)} />}
                    {g.view === "list" && (
                        <ul className="grid gap-2">
                            {g.items.map((it) => {
                                const on = picked.includes(it.id);
                                return (
                                    <li key={it.id}>
                                        <label className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 px-3 py-2 text-sm ${on ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}>
                                            <input type="checkbox" checked={on} onChange={() => toggle(g)(it.id)} className="mt-1" />
                                            <span>
                                                <span className="font-semibold">{it.label}</span>
                                                {it.sub && <span className="block text-xs text-muted-foreground">{it.sub}</span>}
                                            </span>
                                        </label>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            ))}
            <p className="text-xs text-muted-foreground">{picked.length} picked.</p>
        </div>
    );
}
