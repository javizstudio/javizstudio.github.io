"use client";

import { useState } from "react";
import type { TfHost } from "../../terraform-lab/host";
import { plain } from "../../terraform-lab/eval";
import { renderOutputList } from "../../terraform-lab/render";
import { Workflow } from "./Workflow";

const tagsOf = (a: Record<string, unknown>): [string, string][] => Object.entries((a.tags as Record<string, string> | undefined) ?? {});
const shortAttrs = (a: Record<string, unknown>) => JSON.stringify(plain(a), null, 2);

/** The pretend cloud: every object that really exists. Terraform only looks here during plan and apply. */
export function CloudPanel({ h }: { h: TfHost }) {
    const objs = h.cloud.list();
    return (
        <section aria-label="Cloud" className="flex min-h-80 flex-1 flex-col gap-3 overflow-y-auto rounded-3xl border-4 border-border bg-card p-4">
            <div>
                <h2 className="text-xl font-bold">☁️ The cloud (pretend)</h2>
                <p className="text-sm text-muted-foreground">What really exists. Terraform reads it when you run plan or apply. Nothing here is real.</p>
            </div>
            {objs.length === 0 ? (
                <p className="rounded-xl bg-background p-3 text-sm">Nothing exists yet. Run terraform apply to create something.</p>
            ) : (
                <ul className="space-y-2">
                    {objs.map((o) => (
                        <li key={o.type + o.id} className="rounded-xl border-2 border-border bg-background p-3 text-sm">
                            <p className="font-mono font-bold break-all">{o.type}</p>
                            <p className="font-mono break-all text-muted-foreground">{o.id}</p>
                            {tagsOf(o.attrs).length > 0 && (
                                <p className="mt-1 flex flex-wrap gap-1">
                                    {tagsOf(o.attrs).map(([k, v]) => (
                                        <span key={k} className="rounded-full bg-sunny/40 px-2 py-0.5 font-mono text-xs">
                                            {k}={v}
                                        </span>
                                    ))}
                                </p>
                            )}
                            {typeof o.attrs.instance_type === "string" && <p className="font-mono text-xs">type: {o.attrs.instance_type}</p>}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

/** The state: what Terraform believes it manages, where it is stored and whether it is locked. */
export function StatePanel({ h }: { h: TfHost }) {
    const [open, setOpen] = useState<string | null>(null);
    const st = h.state();
    const names = h.workspaceNames();
    return (
        <section aria-label="State" className="flex min-h-80 flex-1 flex-col gap-3 overflow-y-auto rounded-3xl border-4 border-border bg-card p-4">
            <div>
                <h2 className="text-xl font-bold">🗂 The state</h2>
                <p className="text-sm text-muted-foreground">Terraform&apos;s notes about what it made. Do not edit it by hand. Use terraform state commands.</p>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-xl bg-background p-3 text-sm">
                <dt className="font-bold">Stored in</dt>
                <dd>{h.remoteBackend ? "S3 backend (remote)" : "terraform.tfstate (local file)"}</dd>
                <dt className="font-bold">Workspace</dt>
                <dd className="font-mono">
                    {h.workspace} <span className="text-muted-foreground">of {names.join(", ")}</span>
                </dd>
                <dt className="font-bold">Serial</dt>
                <dd className="font-mono">{st.serial}</dd>
                <dt className="font-bold">Lock</dt>
                <dd>{h.lock ? <span className="font-semibold text-coral">🔒 held by {h.lock.who} (ID {h.lock.id})</span> : h.init?.lock ? "free" : "no locking"}</dd>
            </dl>
            {st.instances.length === 0 ? (
                <p className="rounded-xl bg-background p-3 text-sm">The state is empty.</p>
            ) : (
                <ul className="space-y-1">
                    {st.instances.map((i) => (
                        <li key={i.addr}>
                            <button type="button" onClick={() => setOpen(open === i.addr ? null : i.addr)} aria-expanded={open === i.addr} className="w-full rounded-xl border-2 border-border bg-background px-3 py-2 text-left font-mono text-sm break-all hover:bg-accent">
                                {open === i.addr ? "▾" : "▸"} {i.addr}
                                <span className="ml-2 text-xs text-muted-foreground">id={String(i.attrs.id ?? "")}</span>
                            </button>
                            {open === i.addr && <pre className="mt-1 overflow-x-auto rounded-xl bg-[#0f172a] p-3 font-mono text-[12px] whitespace-pre text-[#e2e8f0]">{shortAttrs(i.attrs)}</pre>}
                        </li>
                    ))}
                </ul>
            )}
            {Object.keys(st.outputs).length > 0 && (
                <div>
                    <p className="mb-1 text-sm font-bold">Outputs</p>
                    <pre className="overflow-x-auto rounded-xl bg-[#0f172a] p-3 font-mono text-[12px] whitespace-pre text-[#e2e8f0]">{renderOutputList(st.outputs).join("\n")}</pre>
                </div>
            )}
            <details className="rounded-xl border-2 border-border bg-background p-3 text-sm">
                <summary className="cursor-pointer font-semibold">How the pieces fit</summary>
                <Workflow />
            </details>
        </section>
    );
}
