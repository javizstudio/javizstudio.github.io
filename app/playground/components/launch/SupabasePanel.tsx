"use client";

import { useState } from "react";
import { describeExpr } from "../../launch-lab/sql";
import { sbCreateProject, sbRotateSecret, sbSignIn } from "../../launch-lab/supabase";
import { Badge, Btn, Card, Field, Mono, shorten, type PanelProps } from "./ui";

const GREEN = "#3ecf8e";

export function SupabasePanel({ h, act }: PanelProps) {
    const [name, setName] = useState("javiz-games");
    const [email, setEmail] = useState("alice@example.com");
    const [reveal, setReveal] = useState(false);
    const p = h.sb.project;
    if (!p)
        return (
            <Card title="🗄 Supabase" accent={GREEN}>
                <p>No project yet. In the Supabase dashboard you press New project. Here:</p>
                <div className="mt-2 flex flex-wrap items-end gap-2">
                    <Field label="Project name" value={name} onChange={setName} />
                    <Btn tone="go" onClick={() => act((x) => sbCreateProject(x, name).message)}>
                        Create project
                    </Btn>
                </div>
            </Card>
        );
    const tables = Object.values(h.sb.db.tables);
    return (
        <div className="flex flex-col gap-3">
            <Card title={`🗄 ${p.name}`} accent={GREEN} right={<Badge color={h.sb.cli.linkedRef ? "#16a34a" : "#94a3b8"}>{h.sb.cli.linkedRef ? "CLI linked" : "CLI not linked"}</Badge>}>
                <p>
                    URL <Mono>{p.url}</Mono>
                </p>
                <p className="mt-1">
                    Project ref <Mono>{p.ref}</Mono>
                </p>
                <p className="mt-2 text-xs font-bold">Settings &gt; API Keys</p>
                <div className="mt-1 flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-2 py-1">
                        <Badge color="#16a34a">publishable</Badge>
                        <Mono>{p.keys.publishable}</Mono>
                        <span className="text-xs">safe in the browser</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-2 py-1">
                        <Badge color="#dc2626">secret</Badge>
                        <Mono>{reveal ? p.keys.secret : "sb_secret_••••••••••••"}</Mono>
                        <Btn onClick={() => setReveal(!reveal)}>{reveal ? "Hide" : "Reveal"}</Btn>
                        <span className="text-xs">servers only. Bypasses RLS.</span>
                    </div>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Older projects call these anon and service_role. Revoked keys: {p.revoked.length}.</p>
                <div className="mt-2">
                    <Btn tone="warn" onClick={() => act((x) => sbRotateSecret(x).message)} title="Create a new secret key and delete the old one">
                        🔄 Rotate secret key
                    </Btn>
                </div>
            </Card>

            <Card title="👤 Auth" accent={GREEN}>
                <p className="text-xs">This runs your app/lib/auth.ts logic: it only works if signInWithOtp is written correctly.</p>
                <div className="mt-2 flex flex-wrap items-end gap-2">
                    <Field label="Email" value={email} onChange={setEmail} wide />
                    <Btn onClick={() => act((x) => sbSignIn(x, email).message)}>✉ Send magic link</Btn>
                </div>
                <p className="mt-2 text-xs">
                    Signed in as: <strong>{h.sb.session ?? "nobody"}</strong>
                </p>
                <ul className="mt-1 flex flex-col gap-1">
                    {h.sb.users.map((u) => (
                        <li key={u.id} className="rounded-lg bg-muted/60 px-2 py-1 text-xs">
                            <strong>{u.name}</strong> {u.email}
                            <br />
                            id <Mono>{u.id}</Mono> · token for curl <Mono>{u.token}</Mono>
                        </li>
                    ))}
                </ul>
            </Card>

            <Card title={`🧱 Tables (migrations pushed: ${h.sb.applied.length})`} accent={GREEN}>
                {tables.length === 0 && <p className="text-muted-foreground">No tables yet. Write a migration and push it.</p>}
                {tables.map((t) => (
                    <div key={t.name} className="mb-3 rounded-xl border-2 border-border p-2 last:mb-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <strong className="font-mono">{t.name}</strong>
                            <Badge color={t.rls ? "#16a34a" : "#dc2626"}>{t.rls ? "RLS on" : "RLS OFF"}</Badge>
                            <span className="text-xs text-muted-foreground">{t.columns.map((c) => c.name).join(", ")}</span>
                        </div>
                        {t.policies.map((pol) => (
                            <p key={pol.name} className="mt-1 text-xs">
                                🛡 <strong>{pol.name}</strong>: for {pol.command} to {pol.roles.join(", ")}. {pol.using ? `USING ${describeExpr(pol.using)}. ` : ""}
                                {pol.check ? `WITH CHECK ${describeExpr(pol.check)}.` : ""}
                            </p>
                        ))}
                        {t.rls && t.policies.length === 0 && <p className="mt-1 text-xs text-[#b45309]">RLS is on and there are no policies: the publishable key sees nothing.</p>}
                        {!t.rls && <p className="mt-1 text-xs text-[#b91c1c]">Anyone with the publishable key can read and write this table.</p>}
                        <ul className="mt-1 flex flex-col gap-0.5">
                            {t.rows.slice(0, 8).map((r, i) => (
                                <li key={i} className="flex items-center gap-2 font-mono text-[11px]">
                                    <span className="min-w-0 flex-1 truncate">{shorten(JSON.stringify(r), 120)}</span>
                                    <button
                                        type="button"
                                        className="rounded px-1 hover:bg-muted"
                                        title="Delete this row (the Table Editor in the dashboard can do this)"
                                        onClick={() =>
                                            act((x) => {
                                                x.sb.db.tables[t.name].rows = x.sb.db.tables[t.name].rows.filter((_, k) => k !== i);
                                            })
                                        }
                                    >
                                        🗑
                                    </button>
                                </li>
                            ))}
                            {t.rows.length === 0 && <li className="text-xs text-muted-foreground">no rows</li>}
                        </ul>
                    </div>
                ))}
            </Card>
        </div>
    );
}
